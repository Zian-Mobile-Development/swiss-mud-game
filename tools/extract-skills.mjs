#!/usr/bin/env node
/**
 * Extracts skill definitions from original/daemon/skill/*.c (SKILL_D / /std/skill model).
 *
 * LPC `HIR"…"NOR` / `"…"HIG"…"` string concatenation is expanded to real ANSI
 * (original/include/ansi.h), stored in JSON as \u001b[…m for web ansiRender.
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

/** Closing `}` matching `{` at openBrace (string-aware). */
function findMatchingBraceClose(content, openBrace) {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = openBrace; i < content.length; i++) {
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
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** First argument of `foo(..., ...)` — openParen points at `(` after `foo`. */
function extractFirstCommaArgFromParen(content, openParen) {
  let depth = 1;
  let inString = false;
  let escape = false;
  for (let i = openParen + 1; i < content.length; i++) {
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
      if (depth === 0) return null;
    } else if (c === "," && depth === 1) {
      return content.slice(openParen + 1, i);
    }
  }
  return null;
}

function findFunctionBody(content, fnName) {
  const re = new RegExp(
    `\\b(?:mixed|int|void|object|string|varargs)\\s+${fnName}\\s*\\([^)]*\\)\\s*\\{`,
    "m",
  );
  const m = re.exec(content);
  if (!m) return null;
  const openBrace = m.index + m[0].length - 1;
  const closeBrace = findMatchingBraceClose(content, openBrace);
  if (closeBrace === -1) return null;
  return content.slice(openBrace + 1, closeBrace);
}

function normalizeRuntimeVisionExpr(expr) {
  let e = expr.trim();
  e = e.replace(/\+\s*weapon->name\(\)\s*\+/g, `+"$w"+`);
  e = e.replace(/\+\s*weapon->name\(\)\s*$/g, `+"$w"`);
  e = e.replace(/^\s*weapon->name\(\)\s*\+/g, `"$w"+`);
  return e;
}

function expandRuntimeTemplate(expr) {
  const n = normalizeRuntimeVisionExpr(expr);
  const ex = expandLpcColorConcat(n);
  if (typeof ex === "string") return ex;
  return { rawLpc: expr };
}

function uniqueExpandedTemplates(exprs) {
  const seen = new Set();
  const out = [];
  for (const expr of exprs) {
    const r = expandRuntimeTemplate(expr);
    const key = typeof r === "string" ? r : JSON.stringify(r);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

function extractMessageVisionExprs(bodyText) {
  const out = [];
  const needle = "message_vision(";
  let pos = 0;
  while (pos < bodyText.length) {
    const idx = bodyText.indexOf(needle, pos);
    if (idx === -1) break;
    const openParen = idx + needle.length - 1;
    const arg = extractFirstCommaArgFromParen(bodyText, openParen);
    if (arg) out.push(arg.trim());
    pos = idx + needle.length;
  }
  return out;
}

function extractMsgAssignments(bodyText) {
  const out = [];
  /** 仅独立语句 `msg = …`，避免匹配 `buff_msg":msg` 等 */
  const re = /(?:^|\n)\s*msg\s*=\s*([^;]+);/gm;
  let m;
  while ((m = re.exec(bodyText)) !== null) {
    out.push(m[1].trim());
  }
  return out;
}

function extractSetTempSecondArg(bodyText, key) {
  const needle = `set_temp("${key}",`;
  const idx = bodyText.indexOf(needle);
  if (idx === -1) return null;
  const openParen = bodyText.indexOf("(", idx);
  if (openParen === -1) return null;
  const close = findMatchingParenClose(bodyText, openParen);
  if (close === -1) return null;
  const inner = bodyText.slice(openParen + 1, close);
  const parts = splitTopLevelComma(inner);
  if (parts.length < 2) return null;
  return parts[1].trim();
}

/**
 * hit_ob / parry_ob 等：message_vision、msg=…、set_temp("counter_msg",…)
 * 非 setup()，驱动在运行时调用；展开为 ANSI 供 web 使用。
 */
function extractRuntimeVision(content) {
  const hitBody = findFunctionBody(content, "hit_ob");
  const parryBody = findFunctionBody(content, "parry_ob");

  const hitOb = hitBody ? uniqueExpandedTemplates(extractMessageVisionExprs(hitBody)) : [];

  const parryRaw = [];
  if (parryBody) {
    parryRaw.push(...extractMessageVisionExprs(parryBody));
    parryRaw.push(...extractMsgAssignments(parryBody));
    const counter = extractSetTempSecondArg(parryBody, "counter_msg");
    if (counter) parryRaw.push(counter);
  }
  const parryOb = uniqueExpandedTemplates(parryRaw);

  if (!hitOb.length && !parryOb.length) return null;
  const out = {};
  if (hitOb.length) out.hit_ob = hitOb;
  if (parryOb.length) out.parry_ob = parryOb;
  return out;
}

/** Mirrors original/include/ansi.h — embedded in JSON as real ESC bytes (\u001b in output). */
const LPC_ANSI = {
  BLK: "\x1b[30m",
  RED: "\x1b[31m",
  GRN: "\x1b[32m",
  YEL: "\x1b[33m",
  BLU: "\x1b[34m",
  MAG: "\x1b[35m",
  CYN: "\x1b[36m",
  WHT: "\x1b[37m",
  HIK: "\x1b[1;30m",
  HIR: "\x1b[1;31m",
  HIG: "\x1b[1;32m",
  HIY: "\x1b[1;33m",
  HIB: "\x1b[1;34m",
  HIM: "\x1b[1;35m",
  HIC: "\x1b[1;36m",
  HIW: "\x1b[1;37m",
  NOR: "\x1b[2;37;0m",
  BOLD: "\x1b[1m",
};

function needsColorExpand(raw) {
  if (/[A-Z][A-Z0-9_]*\s*"/.test(raw)) return true;
  if (/"\s*[A-Z][A-Z0-9_]/.test(raw)) return true;
  if (/\bNOR\b/.test(raw)) return true;
  return false;
}

/**
 * LPC string concatenation: "a"HIG"b"NOR"c" → text + ansi + text + …
 */
function expandLpcColorConcat(raw) {
  raw = raw.trim();
  let out = "";
  let i = 0;
  let guard = 0;
  while (i < raw.length) {
    if (++guard > raw.length * 3) return { lpc: raw };
    while (i < raw.length && /\s/.test(raw[i])) i++;
    if (i < raw.length && raw[i] === "+") {
      i++;
      while (i < raw.length && /\s/.test(raw[i])) i++;
    }
    if (i >= raw.length) break;

    if (raw[i] === '"') {
      const ps = parseLPCString(raw, i);
      if (!ps) return { lpc: raw };
      out += ps.text;
      i = ps.end;
      continue;
    }

    const macroMatch = /^([A-Z][A-Z0-9_]*)/.exec(raw.slice(i));
    if (macroMatch) {
      const name = macroMatch[1];
      i += macroMatch[0].length;
      const seq = LPC_ANSI[name];
      if (seq !== undefined) out += seq;
      continue;
    }

    return { lpc: raw };
  }
  return out;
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
  if (/^-?\d+$/.test(raw)) return parseInt(raw, 10);
  if (/^-?\d+\.\d+$/.test(raw)) return parseFloat(raw);
  if (raw.startsWith("({")) return parseLPCArray(raw);
  if (raw.startsWith("([")) return parseLPCMapping(raw);
  if (needsColorExpand(raw)) {
    const ex = expandLpcColorConcat(raw);
    if (typeof ex === "string") return ex;
  }
  if (raw[0] === '"') {
    const s = parseLPCString(raw, 0);
    return s ? s.text : { raw };
  }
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
function parsePerformMeta(content, performId) {
  let nameM = content.match(/『([^』]{1,20})』/);
  let name = nameM ? nameM[1].trim() : null;

  /** 无 『…』 标题时：静行 concentrate.c / heal.c 等 */
  if (!name && performId === "concentrate" && content.includes("聚神诀")) {
    name = "聚神诀";
  }
  if (!name && performId === "heal" && content.includes("运功疗伤")) {
    name = "运功疗伤";
  }

  let minSkillLevel = null;
  const levelChecks = [
    /\(int\)\s*me->query_skill\([^)]+\)\s*<\s*(\d+)/,
    /query_skill\s*\(\s*"[^"]+"\s*,\s*\d+\s*\)\s*<\s*(\d+)/,
    /if\s*\(\s*lvl\s*<\s*(\d+)\s*\)/,
    /if\s*\(\s*skill\s*<\s*(\d+)\s*\)/,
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
    const meta = parsePerformMeta(raw, id);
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
  let skillsWithRuntimeVision = 0;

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

    const runtimeVision = extractRuntimeVision(content);
    if (runtimeVision) skillsWithRuntimeVision++;

    skills[base] = {
      id: base,
      file: rel,
      virtualPath,
      skillD: `SKILL_D("${base}") → "${virtualPath}"`,
      attributes: attrs,
      usage,
      action: action ? action.value : null,
      perform: perform ?? null,
      ...(runtimeVision ? { runtimeVision } : {}),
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
        "Each skill is a clone of /std/skill; metadata lives in skill_attr via set() in setup(). enable types name the weapon/slot channel for the enable command. String fields that use ansi.h color concatenation are emitted with embedded ANSI escapes.",
      perform:
        "perform 特技源文件在 daemon/class/<skill_class>/<skill_id>/<招式id>.c；由 /std/skill.c perform_action 按招式名 call_other。extract 仅扫描该目录下的 .c 并粗提 『名称』与等级门槛。",
      runtimeVision:
        "Optional: hit_ob / parry_ob 的 message_vision(…) 首参、msg=…、set_temp(\"counter_msg\",…)，展开为 ANSI；与 setup() 无关。",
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
      skillsWithRuntimeVision,
    },
    skills,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(
    `Wrote ${payload.stats.skillFiles} skills (${withAction} with action table, ${skillsWithPerform} with perform, ${performMoves} perform moves, ${skillsWithRuntimeVision} with runtimeVision) -> ${outPath}`,
  );
}

main();
