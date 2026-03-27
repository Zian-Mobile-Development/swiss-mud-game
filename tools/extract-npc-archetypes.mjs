/**
 * 从 original/std/char/npc_*.c 的 mapping *npctype 抽取 smartd / auto_npc_setup 使用的档案行。
 * 数据与 adm/daemons/smartd.c 中 NPC_BAS / NPC_MID / … 的 query_npc(char_type, my_char) 对齐。
 *
 * Usage:
 *   node tools/extract-npc-archetypes.mjs [outputJson]
 * Default: map/npc-archetypes.json
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const MUDLIB_ROOT = path.join(REPO_ROOT, "original");

/** smartd.c auto_npc_setup(..., level) → 选用哪张 npclist */
export const TIER_BY_LEVEL = {
  1: "bas",
  2: "mid",
  3: "adv",
  4: "npc041",
  5: "ann",
};

export const NPCTYPE_SOURCES = [
  { tier: "bas", file: "std/char/npc_bas.c", level: 1 },
  { tier: "mid", file: "std/char/npc_mid.c", level: 2 },
  { tier: "adv", file: "std/char/npc_adv.c", level: 3 },
  { tier: "npc041", file: "std/char/npc_041.c", level: 4 },
  { tier: "ann", file: "std/char/npc_ann.c", level: 5 },
];

/**
 * @param {string} content full .c file
 * @returns {string | null} body inside mapping *npctype = ({ ... });
 */
function extractNpctypeArrayBody(content) {
  const marker = "mapping *npctype = ({";
  const i = content.indexOf(marker);
  if (i === -1) return null;
  // marker 以 `({` 结尾，已吃掉数组起始 `{`，从其后内容扫到与之匹配的 `}`
  let pos = i + marker.length;
  let depth = 1;
  const start = pos;
  while (pos < content.length && depth > 0) {
    const c = content[pos];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    pos++;
  }
  return content.slice(start, pos - 1);
}

/**
 * @param {string} arrayBody
 * @returns {string[]} raw inner text of each ([ ... ]) block (without ([ and ])
 */
function splitMappingEntries(arrayBody) {
  const entries = [];
  let idx = 0;
  const len = arrayBody.length;
  while (idx < len) {
    const open = arrayBody.indexOf("([", idx);
    if (open === -1) break;
    let close = arrayBody.indexOf("]),", open);
    let endLen = 3;
    if (close === -1) {
      close = arrayBody.indexOf("])", open);
      endLen = 2;
      if (close === -1) break;
    }
    const inner = arrayBody.slice(open + 2, close).trim();
    entries.push(inner);
    idx = close + endLen;
  }
  return entries;
}

/**
 * @param {string} inner
 * @returns {Record<string, string>}
 */
function parseMappingBlock(inner) {
  const obj = /** @type {Record<string, string>} */ ({});
  const withoutLineComments = inner.replace(/\/\/[^\n\r]*/g, "");
  const strRe = /"([a-zA-Z0-9_-]+)"\s*:\s*"([^"]*)"/g;
  let m;
  while ((m = strRe.exec(withoutLineComments)) !== null) {
    obj[m[1]] = m[2];
  }
  return obj;
}

/**
 * @param {string} filePath absolute or under mudlib
 * @returns {{ tier: string, level: number, entries: Record<string, Record<string, string>> }}
 */
export function parseNpctypeFile(filePath) {
  const abs = path.isAbsolute(filePath)
    ? filePath
    : path.join(MUDLIB_ROOT, filePath);
  const meta = NPCTYPE_SOURCES.find(
    (s) => s.file === path.relative(MUDLIB_ROOT, abs).replace(/\\/g, "/"),
  );
  if (!meta) {
    throw new Error(`Unknown npctype file: ${filePath}`);
  }
  const content = fs.readFileSync(abs, "utf8");
  const body = extractNpctypeArrayBody(content);
  if (!body) {
    throw new Error(`No mapping *npctype in ${abs}`);
  }
  const rawEntries = splitMappingEntries(body);
  /** @type {Record<string, Record<string, string>>} */
  const entries = {};
  for (const raw of rawEntries) {
    const row = parseMappingBlock(raw);
    const id = row.npc;
    if (!id) continue;
    entries[id] = row;
  }
  return { tier: meta.tier, level: meta.level, entries };
}

/**
 * 解析全部五张 npclist，按 tier 与按 id（跨 tier 会覆盖，仅用于快速查；战斗请用 tier+id）。
 */
export function loadAllNpcArchetypes() {
  /** @type {Record<string, Record<string, Record<string, string>>>} */
  const byTier = {};
  /** @type {Record<string, { tier: string; level: number; row: Record<string, string> }>} */
  const byNpcIdLastWins = {};
  for (const src of NPCTYPE_SOURCES) {
    const { tier, level, entries } = parseNpctypeFile(
      path.join(MUDLIB_ROOT, src.file),
    );
    byTier[tier] = entries;
    for (const [npcId, row] of Object.entries(entries)) {
      byNpcIdLastWins[npcId] = { tier, level, row };
    }
  }
  return { byTier, byNpcIdLastWins };
}

/**
 * @param {string} tier
 * @param {string} npcId
 * @param {{ byTier: Record<string, Record<string, Record<string, string>>> }} store
 */
export function getArchetypeRow(store, tier, npcId) {
  const t = store.byTier[tier];
  if (!t) return null;
  return t[npcId] ?? null;
}

/**
 * 将 parseNpcLpc 得到的 autoNpcSetup 接到 npclist 行（与 smartd auto_npc_setup 一致）。
 * @param {null | { autoNpcSetup?: { char_type: string; my_char: string; level: number } }} lpc
 * @param {{ byTier: Record<string, Record<string, Record<string, string>>> }} store
 */
export function resolveSmartdFromLpc(lpc, store) {
  const setup = lpc?.autoNpcSetup;
  if (!setup) return null;
  const tier = TIER_BY_LEVEL[setup.level] ?? "adv";
  const row = getArchetypeRow(store, tier, setup.my_char);
  return {
    tier,
    level: setup.level,
    char_type: setup.char_type,
    my_char: setup.my_char,
    npclist: row,
    ...(row ? {} : { missingNpclist: true }),
  };
}

/**
 * @param {{ byTier: Record<string, unknown>; byNpcIdLastWins: Record<string, unknown> }} store
 */
export function serializeNpcArchetypes(store) {
  return {
    generatedAt: new Date().toISOString(),
    mudlibRoot: path.basename(MUDLIB_ROOT),
    sources: NPCTYPE_SOURCES,
    tierBySmartdLevel: TIER_BY_LEVEL,
    /** 按 tier → npc id → npclist 行（含 perform_*，供 universal_pfm 风格） */
    tiers: store.byTier,
    /** 仅便于检索：同名 npc id 在多层表重复时，后者覆盖（ann > … > bas） */
    byNpcIdLastWins: store.byNpcIdLastWins,
  };
}

function main() {
  const outPath = path.resolve(
    REPO_ROOT,
    process.argv[2] || "map/npc-archetypes.json",
  );
  const store = loadAllNpcArchetypes();
  const payload = serializeNpcArchetypes(store);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  const n = Object.keys(store.byTier).reduce(
    (a, k) => a + Object.keys(store.byTier[k]).length,
    0,
  );
  console.log(`Wrote ${outPath} (${n} archetype rows across tiers)`);
}

const isMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) main();
