#!/usr/bin/env node
/**
 * Extracts skill definitions from original/daemon/skill/*.c (SKILL_D / /std/skill model).
 *
 * Usage: node tools/extract-skills.mjs [output.json]
 * Default output: map/skills.json
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const MUDLIB_ROOT = path.join(REPO_ROOT, "original");
const SKILL_DIR = path.join(MUDLIB_ROOT, "daemon", "skill");
const ENABLE_C = path.join(MUDLIB_ROOT, "cmds", "skill", "enable.c");
const STD_SKILL_C = path.join(MUDLIB_ROOT, "std", "skill.c");

function unescapeLPCString(s) {
  return s.replace(/\\(.)/g, (_, ch) => {
    switch (ch) {
      case "n":
        return "\n";
      case "t":
        return "\t";
      case "r":
        return "\r";
      case '"':
        return '"';
      case "\\":
        return "\\";
      default:
        return ch;
    }
  });
}

function parseLPCString(content, quoteStart) {
  let i = quoteStart + 1;
  let out = "";
  while (i < content.length) {
    const c = content[i];
    if (c === "\\") {
      i++;
      if (i < content.length) {
        out += "\\" + content[i];
        i++;
      }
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

/** Closing `)` for `set(...)` / `(...)` starting at openParen. String-aware. */
function findMatchingParenClose(content, openParen) {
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

function splitTopLevelComma(s) {
  const parts = [];
  let depth = 0;
  let inString = false;
  let escape = false;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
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
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    if (depth === 0 && c === ",") {
      parts.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = s.slice(start).trim();
  if (last) parts.push(last);
  return parts;
}

function interpretLPCValue(raw) {
  raw = raw.trim();
  if (!raw) return null;
  if (raw[0] === '"') {
    const s = parseLPCString(raw, 0);
    return s ? s.text : { raw };
  }
  if (/^-?\d+$/.test(raw)) return parseInt(raw, 10);
  if (/^-?\d+\.\d+$/.test(raw)) return parseFloat(raw);
  if (raw.startsWith("({")) return parseLPCArray(raw);
  if (raw.startsWith("([")) return parseLPCMapping(raw);
  const macroStr = /^[A-Z_][A-Z0-9_]*\s*"((?:[^"\\]|\\.)*)"/.exec(raw);
  if (macroStr) return unescapeLPCString(macroStr[1]);
  return { lpc: raw };
}

function parseLPCArray(raw) {
  raw = raw.trim();
  if (!raw.startsWith("({")) return { lpc: raw };
  const closeParen = findMatchingParenClose(raw, 0);
  if (closeParen === -1) return { lpc: raw };
  let inner = raw.slice(1, closeParen).trim();
  if (inner.startsWith("{") && inner.endsWith("}")) {
    inner = inner.slice(1, -1);
  }
  if (!inner) return [];
  return splitTopLevelComma(inner).map((e) => interpretLPCValue(e));
}

function parseLPCMapping(raw) {
  raw = raw.trim();
  if (!raw.startsWith("([")) return { lpc: raw };
  const closeParen = findMatchingParenClose(raw, 0);
  if (closeParen === -1) return { lpc: raw };
  let inner = raw.slice(1, closeParen).trim();
  if (inner.startsWith("[") && inner.endsWith("]")) {
    inner = inner.slice(1, -1);
  }
  const obj = {};
  for (const seg of splitTopLevelComma(inner)) {
    const m = seg.match(/^\s*"((?:[^"\\]|\\.)*)"\s*:\s*(.+)$/s);
    if (m) {
      const k = unescapeLPCString(m[1]);
      obj[k] = interpretLPCValue(m[2].trim());
    }
  }
  return obj;
}

function findAllSetCalls(content) {
  const out = [];
  let pos = 0;
  while (pos < content.length) {
    const idx = content.indexOf('set("', pos);
    if (idx === -1) break;
    if (idx > 0 && /[a-zA-Z0-9_]/.test(content[idx - 1])) {
      pos = idx + 1;
      continue;
    }
    const openParen = content.indexOf("(", idx);
    if (openParen === -1) break;
    const closeParen = findMatchingParenClose(content, openParen);
    if (closeParen === -1) {
      pos = idx + 1;
      continue;
    }
    const inner = content.slice(openParen + 1, closeParen);
    const keyMatch = inner.match(/^\s*"((?:[^"\\]|\\.)*)"\s*,\s*/);
    if (!keyMatch) {
      pos = closeParen + 1;
      continue;
    }
    const key = unescapeLPCString(keyMatch[1]);
    const raw = inner.slice(keyMatch[0].length).trim();
    out.push({ key, raw, value: interpretLPCValue(raw) });
    pos = closeParen + 1;
  }
  return out;
}

/** `action = ({ ... });` — combat move table on SKILL objects. */
function extractActionAssignment(content) {
  const m = content.match(/\baction\s*=\s*\(\{/);
  if (!m) return null;
  const start = m.index + m[0].length - 2;
  const openParen = start;
  const closeParen = findMatchingParenClose(content, openParen);
  if (closeParen === -1) return null;
  const raw = content.slice(openParen, closeParen + 1);
  const parsed = parseLPCArray(raw);
  return { raw, value: parsed };
}

function parseEnableTypes(enableContent) {
  const block = enableContent.match(
    /mapping\s+valid_types\s*=\s*\(\s*\[([\s\S]*?)\]\s*\)\s*;/,
  );
  if (!block) return {};
  const out = {};
  for (const line of block[1].split("\n")) {
    const t = line.trim();
    if (t.startsWith("//")) continue;
    const mm = line.match(/"([^"]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (mm) out[mm[1]] = unescapeLPCString(mm[2]);
  }
  return out;
}

/** Rough parse of default skill_attr mapping in std/skill.c (documentation / fallbacks). */
function parseStdSkillDefaults(stdContent) {
  const m = stdContent.match(
    /mapping\s+skill_attr\s*=\s*\(\s*\[([\s\S]*?)\]\s*\)\s*;/,
  );
  if (!m) return {};
  const body = m[1];
  const out = {};
  const pairRe =
    /"((?:[^"\\]|\\.)*)"\s*:\s*("(?:[^"\\]|\\.)*"|-?\d+|0)\s*,/g;
  let pm;
  while ((pm = pairRe.exec(body)) !== null) {
    const k = unescapeLPCString(pm[1]);
    const v = pm[2].trim();
    if (v.startsWith('"')) {
      const s = parseLPCString(v, 0);
      out[k] = s ? s.text : v;
    } else {
      out[k] = /^-?\d+$/.test(v) ? parseInt(v, 10) : v;
    }
  }
  return out;
}

function mergeSetCalls(calls) {
  const attrs = {};
  for (const { key, value } of calls) {
    attrs[key] = value;
  }
  return attrs;
}

function listSkillFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith(".c"))
    .map((n) => path.join(dir, n))
    .sort();
}

/** 与 /std/skill.c perform_action：CLASS_D(skill_class)/<skillId>/<招式>.c */
const CLASS_DIR = path.join(MUDLIB_ROOT, "daemon", "class");

/**
 * 从单个 perform 特技文件里粗提「招式名」与等级门槛（启发式，供 POC 展示）。
 */
function parsePerformMeta(content) {
  const nameM = content.match(/『([^』]{1,20})』/);
  const name = nameM ? nameM[1].trim() : null;

  let minSkillLevel = null;
  const levelChecks = [
    /\(int\)\s*me->query_skill\([^)]+\)\s*<\s*(\d+)/,
    /query_skill\s*\(\s*"[^"]+"\s*,\s*\d+\s*\)\s*<\s*(\d+)/,
    /if\s*\(\s*extra\s*<\s*(\d+)\s*\)/,
    /需要(\d+)级的太极剑法/,
    /需要(\d+)级/,
  ];
  for (const re of levelChecks) {
    const mm = content.match(re);
    if (mm) {
      minSkillLevel = parseInt(mm[1], 10);
      break;
    }
  }

  return { name, minSkillLevel };
}

function extractPerformForSkill(skillBase, skillClass) {
  if (!skillClass || typeof skillClass !== "string") return null;
  const dir = path.join(CLASS_DIR, skillClass, skillBase);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".c"))
    .sort();
  if (!files.length) return null;
  const out = [];
  for (const fn of files) {
    const fp = path.join(dir, fn);
    const id = fn.slice(0, -2);
    const rel = path.relative(MUDLIB_ROOT, fp).replace(/\\/g, "/");
    const raw = fs.readFileSync(fp, "utf8");
    const meta = parsePerformMeta(raw);
    out.push({
      id,
      file: rel,
      name: meta.name,
      minSkillLevel: meta.minSkillLevel,
    });
  }
  return out.length ? out : null;
}

function main() {
  const outArg = process.argv[2];
  const outPath = path.resolve(REPO_ROOT, outArg || "map/skills.json");

  const enableTypes = fs.existsSync(ENABLE_C)
    ? parseEnableTypes(fs.readFileSync(ENABLE_C, "utf8"))
    : {};
  const stdSkillDefaults = fs.existsSync(STD_SKILL_C)
    ? parseStdSkillDefaults(fs.readFileSync(STD_SKILL_C, "utf8"))
    : {};

  const files = listSkillFiles(SKILL_DIR);
  const skills = {};
  let withAction = 0;
  let skillsWithPerform = 0;
  let performMoves = 0;

  for (const file of files) {
    const base = path.basename(file, ".c");
    const rel = path.relative(MUDLIB_ROOT, file).replace(/\\/g, "/");
    const virtualPath = "/daemon/skill/" + base;
    const content = fs.readFileSync(file, "utf8");

    const setCalls = findAllSetCalls(content);
    const attrs = mergeSetCalls(setCalls);
    const action = extractActionAssignment(content);
    if (action && Array.isArray(action.value)) withAction++;

    const usage = {};
    for (const k of Object.keys(attrs)) {
      if (k.startsWith("usage/")) {
        const u = k.slice("usage/".length);
        usage[u] = attrs[k];
      }
    }

    const perform = extractPerformForSkill(base, attrs.skill_class);
    if (perform) {
      skillsWithPerform++;
      performMoves += perform.length;
    }

    skills[base] = {
      id: base,
      file: rel,
      virtualPath,
      skillD: `SKILL_D("${base}") → "${virtualPath}"`,
      attributes: attrs,
      usage,
      action: action ? action.value : null,
      perform: perform ?? null,
    };

    if (action && action.raw && action.raw.length > 200_000) {
      skills[base].actionRawTruncated = true;
    }
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    mudlibRoot: path.basename(MUDLIB_ROOT),
    design: {
      inherit: "/std/skill",
      macro: 'SKILL_D(x) → "/daemon/skill/" + x',
      description:
        "Each skill is a clone of /std/skill; metadata lives in skill_attr via set() in setup(). enable types name the weapon/slot channel for the enable command.",
      perform:
        "perform 特技源文件在 daemon/class/<skill_class>/<skill_id>/<招式id>.c；由 /std/skill.c perform_action 按招式名 call_other。extract 仅扫描该目录下的 .c 并粗提 『名称』与等级门槛。",
    },
    enableTypes,
    stdSkillDefaults,
    skillAttrKeysDocumented: [
      "name",
      "type",
      "usage/<channel>",
      "effective_level",
      "eff_learn_level",
      "eff_parry_level",
      "skill_class",
      "difficulty",
      "difficulty_r",
      "damage_level",
      "accuracy_level",
      "practice_damage",
      "practice_force",
      "practice_limit",
      "bounce_ratio",
      "ic_effect",
      "no_refund",
      "parry_msg",
      "unarmed_parry_msg",
      "dodge_msg",
      "absorb_msg",
    ],
    stats: {
      skillFiles: files.length,
      skillsWithCombatAction: withAction,
      skillsWithPerform,
      performMoves,
    },
    skills,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(
    `Wrote ${payload.stats.skillFiles} skills (${withAction} with action table, ${skillsWithPerform} with perform, ${performMoves} perform moves) -> ${outPath}`,
  );
}

main();
