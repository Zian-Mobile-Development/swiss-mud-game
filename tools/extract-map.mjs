#!/usr/bin/env node
/**
 * Walks original/d/**/*.c recursively and extracts room graph data for static map / React use.
 * Resolves __DIR__ relative to each file's virtual path (/d/area/room).
 *
 * Usage: node tools/extract-map.mjs [output.json]
 * Default output: map/rooms.json
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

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

function extractShort(content) {
  const plain = content.match(
    /set\s*\(\s*"short"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\)/,
  );
  if (plain) return unescapeLPCString(plain[1]);
  // Common in d/fy: set("short", HIR"…"NOR);
  const hir = content.match(
    /set\s*\(\s*"short"\s*,\s*HIR"((?:[^"\\]|\\.)*)"\s*NOR\s*\)/,
  );
  if (hir) return unescapeLPCString(hir[1]);
  return null;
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
    long: long ?? null,
    longNight: longNight ?? null,
    longDay: longDay ?? null,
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

function main() {
  const outArg = process.argv[2];
  const outPath = path.resolve(REPO_ROOT, outArg || "map/rooms.json");

  const files = walkCFiles(D_DIR);
  const rooms = {};
  let withExits = 0;
  let withCoor = 0;
  let withLong = 0;
  let withLongNight = 0;
  let withLongDay = 0;

  for (const file of files) {
    const id = fileToVirtualId(file);
    if (!id) continue;

    const content = fs.readFileSync(file, "utf8");
    const dirPrefix = virtualDirPrefix(id);
    const block = extractExitsBlock(content);
    const exits = parseExitsFromBlock(block, dirPrefix);
    if (Object.keys(exits).length > 0) withExits++;

    const coor = extractCoor(content);
    if (coor && (coor.x != null || coor.y != null || coor.z != null)) {
      withCoor++;
    }

    const relFile = path.relative(MUDLIB_ROOT, file).replace(/\\/g, "/");

    const longFields = extractLongFields(content);
    if (longFields.long) withLong++;
    if (longFields.longNight) withLongNight++;
    if (longFields.longDay) withLongDay++;

    rooms[id] = {
      file: relFile,
      short: extractShort(content),
      long: longFields.long,
      longNight: longFields.longNight,
      longDay: longFields.longDay,
      exits,
      coor,
      map: extractMap(content),
    };
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    mudlibRoot: path.basename(MUDLIB_ROOT),
    sourceGlob: "original/d/**/*.c",
    stats: {
      filesScanned: files.length,
      roomsParsed: Object.keys(rooms).length,
      roomsWithExits: withExits,
      roomsWithCoor: withCoor,
      roomsWithLong: withLong,
      roomsWithLongNight: withLongNight,
      roomsWithLongDay: withLongDay,
    },
    rooms,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(
    `Wrote ${payload.stats.roomsParsed} rooms (${withExits} with exits, ${withCoor} with coor, ${withLong} with long) -> ${outPath}`,
  );
}

main();
