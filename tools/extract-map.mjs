#!/usr/bin/env node
/**
 * Walks original/d/ (all .c files recursively) and extracts room graph data for static map / React use.
 * Resolves __DIR__ relative to each file's virtual path (/d/area/room).
 *
 * Usage: node tools/extract-map.mjs [outputDir]
 * Default: map/ — writes rooms.json、npc.json、npc-archetypes.json、objects.json（按路径 /npc/obj/、/npc/ 分流）。
 * 房间 set("objects") 会解析为 spawnNpcs / spawnItems / spawnMisc，并在 npc、物件条目中写反向 rooms[]。
 * NPC 另含 lpc：由 extract-npc-lpc.mjs 从 set_name / set_skill / map_skill 等抽取。
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parseNpcLpc } from "./extract-npc-lpc.mjs";
import {
  loadAllNpcArchetypes,
  resolveSmartdFromLpc,
  serializeNpcArchetypes,
} from "./extract-npc-archetypes.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const MUDLIB_ROOT = path.join(REPO_ROOT, "original");
const D_DIR = path.join(MUDLIB_ROOT, "d");

function walkCFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walkCFiles(full, out);
    else if (name.endsWith(".c")) out.push(full);
  }
  return out;
}

/** /abs/path/mud/d/fy/room.c -> /d/fy/room */
function fileToVirtualId(absFile) {
  const rel = path.relative(MUDLIB_ROOT, absFile).replace(/\\/g, "/");
  if (!rel.startsWith("d/") || !rel.endsWith(".c")) return null;
  return "/" + rel.slice(0, -2);
}

/** /d/fy/room -> /d/fy/ */
function virtualDirPrefix(virtualId) {
  const d = path.posix.dirname(virtualId);
  return d + "/";
}

/**
 * set("short", "plain") 或 set("short", HIW"白云城"NOR) 等。
 * 返回纯文本 + 可选 LPC 颜色宏（HI* / RED…），与 #include <ansi.h> 一致。
 */
function extractShortFields(content) {
  const re =
    /set\s*\(\s*"short"\s*,\s*(?:([A-Z]{2,4})\s*)?"((?:[^"\\]|\\.)*)"\s*(?:NOR\s*)?\s*\)/;
  const m = content.match(re);
  if (!m) return { text: null, shortColor: null };
  const text = unescapeLPCString(m[2]);
  const macro = m[1];
  const shortColor =
    macro && macro !== "NOR" && macro !== "LONG" ? macro : null;
  return { text, shortColor };
}

function unescapeLPCString(s) {
  return s.replace(/\\(.)/g, "$1");
}

function escapeRegexKey(key) {
  return key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseLPCString(content, quoteStart) {
  let i = quoteStart + 1;
  let out = "";
  while (i < content.length) {
    const c = content[i];
    if (c === "\\") {
      i++;
      if (i < content.length) out += content[i++];
      continue;
    }
    if (c === '"') {
      return { text: unescapeLPCString(out), end: i + 1 };
    }
    out += c;
    i++;
  }
  return null;
}

/** Closing `)` for the `set(...)` call that starts at `openParen`. String-aware. */
function findSetCallParenClose(content, openParen) {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = openParen; i < content.length; i++) {
    const c = content[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === "\\") {
        escape = true;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Concatenated / adjacent LPC strings and HIR"..." style fragments (color macros stripped).
 */
function evaluateLongExpr(expr) {
  const parts = [];
  let i = 0;
  const len = expr.length;
  while (i < len) {
    while (i < len && /\s/.test(expr[i])) i++;
    if (i < len && expr[i] === "+") {
      i++;
      continue;
    }
    while (i < len && /\s/.test(expr[i])) i++;
    if (i >= len) break;
    if (expr[i] === '"') {
      const s = parseLPCString(expr, i);
      if (s) {
        parts.push(s.text);
        i = s.end;
        continue;
      }
      break;
    }
    if (/[A-Z_]/.test(expr[i])) {
      let j = i;
      while (j < len && /[A-Z0-9_]/.test(expr[j])) j++;
      while (j < len && /\s/.test(expr[j])) j++;
      if (j < len && expr[j] === '"') {
        const s = parseLPCString(expr, j);
        if (s) {
          parts.push(s.text);
          i = s.end;
          continue;
        }
      }
      i = j;
      continue;
    }
    break;
  }
  return parts.length ? parts.join("") : null;
}

function extractLongHeredoc(content, key) {
  const esc = escapeRegexKey(key);
  // Ends with newline after marker, or "LONG);" / "LONG           );" on one line (common in this mudlib).
  const re = new RegExp(
    `set\\s*\\(\\s*"${esc}"\\s*,\\s*(?:[A-Z_]{2,4}\\s+)*@(\\w+)\\s*\\n([\\s\\S]*?)(?:\\n\\1\\s*\\n|\\n\\1\\s*\\)\\s*;)`,
  );
  const m = content.match(re);
  if (!m) return null;
  return m[2].replace(/\r\n/g, "\n");
}

function extractLongExprFromSet(content, key) {
  const esc = escapeRegexKey(key);
  const re = new RegExp(`set\\s*\\(\\s*"${esc}"\\s*,\\s*`);
  const m = re.exec(content);
  if (!m) return null;
  const i0 = m.index + m[0].length;
  const setOpen = content.indexOf("(", m.index);
  if (setOpen === -1) return null;
  const closeParen = findSetCallParenClose(content, setOpen);
  if (closeParen === -1) return null;
  const expr = content.slice(i0, closeParen);
  return evaluateLongExpr(expr);
}

/** 与静态 JSON 一致：long 存成单行，便于展示与 diff。 */
function stripLongNewlines(s) {
  if (s == null || typeof s !== "string") return s;
  return s.replace(/\n/g, "").replace(/\\n/g, "");
}

/** Primary long text plus optional day/night variants used by F_NAME / rooms. */
function extractLongFields(content) {
  const long = extractLongHeredoc(content, "long") ?? extractLongExprFromSet(content, "long");
  const longNight =
    extractLongHeredoc(content, "long_night") ??
    extractLongExprFromSet(content, "long_night");
  const longDay =
    extractLongHeredoc(content, "long_day") ??
    extractLongExprFromSet(content, "long_day");
  return {
    long: long != null ? stripLongNewlines(long) : null,
    longNight: longNight != null ? stripLongNewlines(longNight) : null,
    longDay: longDay != null ? stripLongNewlines(longDay) : null,
  };
}

function extractExitsBlock(content) {
  const m = content.match(
    /set\s*\(\s*"exits"\s*,\s*\(\s*\[([\s\S]*?)\]\s*\)\s*\)/,
  );
  return m ? m[1] : null;
}

/** Resolve one exit target string to virtual path id. */
function resolveExitTarget(target, dirPrefix) {
  const t = target.trim();
  if (t.startsWith("/")) return normalizeVirtualPath(t);
  return normalizeVirtualPath(dirPrefix + t);
}

function normalizeVirtualPath(p) {
  let s = p.replace(/\\/g, "/");
  if (!s.startsWith("/")) s = "/" + s;
  const parts = s.split("/").filter(Boolean);
  const stack = [];
  for (const part of parts) {
    if (part === "..") stack.pop();
    else if (part !== ".") stack.push(part);
  }
  return "/" + stack.join("/");
}

/**
 * Parse exit lines inside mapping ([ ... ]).
 * Handles: "dir" : __DIR__"room"  and  "dir" : "/d/..."
 */
function parseExitsFromBlock(block, dirPrefix) {
  const exits = {};
  if (!block) return exits;

  const lineRegex =
    /"([^"]+)"\s*:\s*(?:__DIR__\s*"\s*([^"]+)\s*"|"(\/[^"]+)")/g;
  let mm;
  while ((mm = lineRegex.exec(block)) !== null) {
    const dir = mm[1];
    const rel = mm[2];
    const abs = mm[3];
    if (rel != null && rel !== "") {
      exits[dir] = resolveExitTarget(rel, dirPrefix);
    } else if (abs) {
      exits[dir] = normalizeVirtualPath(abs);
    }
  }
  return exits;
}

function extractCoor(content) {
  const x = content.match(/set\s*\(\s*"coor\/x"\s*,\s*(-?\d+)\s*\)/);
  const y = content.match(/set\s*\(\s*"coor\/y"\s*,\s*(-?\d+)\s*\)/);
  const z = content.match(/set\s*\(\s*"coor\/z"\s*,\s*(-?\d+)\s*\)/);
  if (!x && !y && !z) return null;
  return {
    x: x ? parseInt(x[1], 10) : null,
    y: y ? parseInt(y[1], 10) : null,
    z: z ? parseInt(z[1], 10) : null,
  };
}

function extractMap(content) {
  const m = content.match(/set\s*\(\s*"map"\s*,\s*"([^"]+)"\s*\)/);
  return m ? m[1] : null;
}

/**
 * set("objects", ([ ... ]) ) 中 mapping 的内层（不含括号）。
 * LPC 为 ([ key : val, ... ])，内层从第一个 [ 后到配对的 ]。
 */
function extractObjectsInnerBlock(content) {
  const re = /set\s*\(\s*"objects"\s*,/;
  const m = re.exec(content);
  if (!m) return null;
  let i = m.index + m[0].length;
  while (i < content.length && /\s/.test(content[i])) i++;
  if (content[i] !== "(") return null;
  i++;
  while (i < content.length && /\s/.test(content[i])) i++;
  if (content[i] !== "[") return null;
  i++;
  const bodyStart = i;
  let depth = 1;
  let inString = false;
  let escape = false;
  for (; i < content.length; i++) {
    const c = content[i];
    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === "\\") {
        escape = true;
        continue;
      }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) {
        return content.slice(bodyStart, i);
      }
    }
  }
  return null;
}

/** 从 objects mapping 内层解析 __DIR__"rel" 与 "/d/..." 等路径，去重保序 */
function parseSpawnPathsFromObjectsBlock(block, dirPrefix) {
  if (!block || !block.trim()) return [];
  const seen = new Set();
  const out = [];

  const push = (virtualId) => {
    const id = normalizeVirtualPath(virtualId);
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };

  const dirRe = /__DIR__\s*"\s*([^"]+)\s*"/g;
  let mm;
  while ((mm = dirRe.exec(block)) !== null) {
    push(resolveExitTarget(mm[1], dirPrefix));
  }

  const absRe = /"(\/d\/[^"]+)"\s*:/g;
  while ((mm = absRe.exec(block)) !== null) {
    push(mm[1]);
  }

  return out;
}

/** 第二遍：房间 → spawn 列表；NPC/物件 → 出现于哪些房间 */
function linkSpawns(rooms, npcs, objects) {
  for (const npc of Object.values(npcs)) {
    npc.rooms = [];
  }
  for (const obj of Object.values(objects)) {
    obj.rooms = [];
  }

  for (const [roomId, room] of Object.entries(rooms)) {
    const relPath = room.file;
    const absFile = path.join(MUDLIB_ROOT, relPath);
    if (!fs.existsSync(absFile)) continue;
    const content = fs.readFileSync(absFile, "utf8");
    const dirPrefix = virtualDirPrefix(roomId);
    const block = extractObjectsInnerBlock(content);
    const paths = parseSpawnPathsFromObjectsBlock(block, dirPrefix);

    const spawnNpcs = [];
    const spawnItems = [];
    const spawnMisc = [];

    for (const p of paths) {
      if (npcs[p]) {
        spawnNpcs.push(p);
        npcs[p].rooms.push(roomId);
      } else if (objects[p]) {
        spawnItems.push(p);
        objects[p].rooms.push(roomId);
      } else {
        spawnMisc.push(p);
      }
    }

    if (spawnNpcs.length) room.spawnNpcs = spawnNpcs;
    if (spawnItems.length) room.spawnItems = spawnItems;
    if (spawnMisc.length) room.spawnMisc = spawnMisc;
  }

  for (const n of Object.values(npcs)) {
    if (n.rooms.length) {
      n.rooms = [...new Set(n.rooms)].sort();
    } else {
      delete n.rooms;
    }
  }
  for (const o of Object.values(objects)) {
    if (o.rooms.length) {
      o.rooms = [...new Set(o.rooms)].sort();
    } else {
      delete o.rooms;
    }
  }
}

/** /d/.../npc/obj/x → object；/d/.../npc/x（且非 obj）→ npc；其余 → room */
/**
 * 仅当路径段中存在目录名为 npc 且下一层不是 obj 时为 NPC；
 * 避免 /d/foo/npc2 这类误命中，且支持 /d/area/npc/subdir/file。
 */
function classifyEntityId(id) {
  const parts = id.split("/").filter(Boolean);
  const ni = parts.indexOf("npc");
  if (ni === -1) return "room";
  if (parts[ni + 1] === "obj") return "object";
  return "npc";
}

function computeRoomLikeStats(recordMap) {
  let withExits = 0;
  let withCoor = 0;
  let withLong = 0;
  let withLongNight = 0;
  let withLongDay = 0;
  let withShortColor = 0;
  for (const r of Object.values(recordMap)) {
    if (Object.keys(r.exits).length > 0) withExits++;
    if (
      r.coor &&
      (r.coor.x != null || r.coor.y != null || r.coor.z != null)
    ) {
      withCoor++;
    }
    if (r.long) withLong++;
    if (r.longNight) withLongNight++;
    if (r.longDay) withLongDay++;
    if (r.shortColor) withShortColor++;
  }
  return {
    withExits,
    withCoor,
    withLong,
    withLongNight,
    withLongDay,
    withShortColor,
  };
}

function main() {
  const outDir = path.resolve(REPO_ROOT, process.argv[2] || "map");

  const files = walkCFiles(D_DIR);
  const rooms = {};
  const npcs = {};
  const objects = {};
  const archetypeStore = loadAllNpcArchetypes();

  for (const file of files) {
    const id = fileToVirtualId(file);
    if (!id) continue;

    const content = fs.readFileSync(file, "utf8");
    const dirPrefix = virtualDirPrefix(id);
    const block = extractExitsBlock(content);
    const exits = parseExitsFromBlock(block, dirPrefix);

    const coor = extractCoor(content);

    const relFile = path.relative(MUDLIB_ROOT, file).replace(/\\/g, "/");

    const longFields = extractLongFields(content);

    const shortFields = extractShortFields(content);

    const entry = {
      file: relFile,
      short: shortFields.text,
      ...(shortFields.shortColor
        ? { shortColor: shortFields.shortColor }
        : {}),
      long: longFields.long,
      longNight: longFields.longNight,
      longDay: longFields.longDay,
      exits,
      coor,
      map: extractMap(content),
    };

    const kind = classifyEntityId(id);
    if (kind === "object") objects[id] = entry;
    else if (kind === "npc") {
      const lpc = parseNpcLpc(content);
      const base = { id, ...entry };
      const smartd = resolveSmartdFromLpc(lpc, archetypeStore);
      const hasLpc = lpc && Object.keys(lpc).length > 0;
      npcs[id] =
        hasLpc && smartd
          ? { ...base, lpc, smartd }
          : hasLpc
            ? { ...base, lpc }
            : smartd
              ? { ...base, smartd }
              : base;
    } else rooms[id] = entry;
  }

  linkSpawns(rooms, npcs, objects);

  let roomsWithSpawnNpcs = 0;
  let roomsWithSpawnItems = 0;
  for (const r of Object.values(rooms)) {
    if (r.spawnNpcs?.length) roomsWithSpawnNpcs++;
    if (r.spawnItems?.length) roomsWithSpawnItems++;
  }
  const npcsWithRooms = Object.values(npcs).filter((n) => n.rooms?.length)
    .length;
  const objectsWithRooms = Object.values(objects).filter((o) => o.rooms?.length)
    .length;

  const generatedAt = new Date().toISOString();
  const baseMeta = {
    generatedAt,
    mudlibRoot: path.basename(MUDLIB_ROOT),
    sourceGlob: "original/d/**/*.c",
  };

  const filesScanned = files.length;
  const rs = computeRoomLikeStats(rooms);
  const ns = computeRoomLikeStats(npcs);
  const os = computeRoomLikeStats(objects);

  const roomsPayload = {
    ...baseMeta,
    stats: {
      filesScanned,
      roomsParsed: Object.keys(rooms).length,
      roomsWithSpawnNpcs,
      roomsWithSpawnItems,
      ...rs,
    },
    rooms,
  };

  const npcPayload = {
    ...baseMeta,
    stats: {
      filesScanned,
      npcsParsed: Object.keys(npcs).length,
      npcsWithRooms,
      ...ns,
    },
    npcs,
  };

  const objectsPayload = {
    ...baseMeta,
    stats: {
      filesScanned,
      objectsParsed: Object.keys(objects).length,
      objectsWithRooms,
      ...os,
    },
    objects,
  };

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "rooms.json"),
    JSON.stringify(roomsPayload, null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(outDir, "npc.json"),
    JSON.stringify(npcPayload, null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(outDir, "npc-archetypes.json"),
    JSON.stringify(serializeNpcArchetypes(archetypeStore), null, 2),
    "utf8",
  );
  fs.writeFileSync(
    path.join(outDir, "objects.json"),
    JSON.stringify(objectsPayload, null, 2),
    "utf8",
  );

  console.log(
    `Wrote map: ${roomsPayload.stats.roomsParsed} rooms, ${npcPayload.stats.npcsParsed} npcs, ${objectsPayload.stats.objectsParsed} objects -> ${outDir}/`,
  );
}

main();
