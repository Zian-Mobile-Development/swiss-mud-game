#!/usr/bin/env node
/**
 * 将合并版 map/rooms.json 拆成：
 * - map/rooms.json — 仅房间（路径不含 /npc/，或理解为非 npc/obj）
 * - map/npc.json — 路径含 /npc/ 且不含 /npc/obj/
 * - map/objects.json — 路径含 /npc/obj/
 *
 * 重新全量扫描请用 `node tools/extract-map.mjs`（已输出三文件，并含房间↔NPC/物件关联）。
 * 本脚本不解析 set("objects")，仅按路径拆文件。
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function classifyEntityId(id) {
  const parts = id.split("/").filter(Boolean);
  const ni = parts.indexOf("npc");
  if (ni === -1) return "room";
  if (parts[ni + 1] === "obj") return "object";
  return "npc";
}

function computeStats(map) {
  let withExits = 0;
  let withCoor = 0;
  let withLong = 0;
  let withLongNight = 0;
  let withLongDay = 0;
  let withShortColor = 0;
  for (const r of Object.values(map)) {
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

const inputPath = path.join(REPO_ROOT, "map/rooms.json");
const data = JSON.parse(fs.readFileSync(inputPath, "utf8"));
const roomsMap = data.rooms;
const rooms = {};
const npcs = {};
const objects = {};

for (const [k, v] of Object.entries(roomsMap)) {
  const kind = classifyEntityId(k);
  if (kind === "object") objects[k] = v;
  else if (kind === "npc") npcs[k] = v;
  else rooms[k] = v;
}

const filesScanned = data.stats?.filesScanned ?? Object.keys(roomsMap).length;
const baseMeta = {
  generatedAt: data.generatedAt,
  mudlibRoot: data.mudlibRoot,
  sourceGlob: data.sourceGlob,
};

const rs = computeStats(rooms);
const ns = computeStats(npcs);
const os = computeStats(objects);

const roomsPayload = {
  ...baseMeta,
  stats: {
    filesScanned,
    roomsParsed: Object.keys(rooms).length,
    ...rs,
  },
  rooms,
};

const npcPayload = {
  ...baseMeta,
  stats: {
    filesScanned,
    npcsParsed: Object.keys(npcs).length,
    ...ns,
  },
  npcs,
};

const objPayload = {
  ...baseMeta,
  stats: {
    filesScanned,
    objectsParsed: Object.keys(objects).length,
    ...os,
  },
  objects,
};

const mapDir = path.join(REPO_ROOT, "map");
fs.mkdirSync(mapDir, { recursive: true });
fs.writeFileSync(
  path.join(mapDir, "rooms.json"),
  JSON.stringify(roomsPayload, null, 2),
  "utf8",
);
fs.writeFileSync(
  path.join(mapDir, "npc.json"),
  JSON.stringify(npcPayload, null, 2),
  "utf8",
);
fs.writeFileSync(
  path.join(mapDir, "objects.json"),
  JSON.stringify(objPayload, null, 2),
  "utf8",
);

console.log(
  `Split -> rooms: ${roomsPayload.stats.roomsParsed}, npcs: ${npcPayload.stats.npcsParsed}, objects: ${objPayload.stats.objectsParsed}`,
);
