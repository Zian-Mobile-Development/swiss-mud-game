/**
 * 从 inherit NPC 的 .c 正文抽取与战斗/养成相关的静态 set（POC 级正则，非完整 LPC 语义）。
 * 用于 map/npc.json 的扩展字段，供前端「NPC 部件」与以后 AI/战斗对齐。
 */

export function parseNpcLpc(content) {
  /** @type {any} */
  const out = {
    skills: {},
    mapSkill: {},
    flags: {},
  };

  const nameM = content.match(
    /set_name\s*\(\s*(?:[A-Z]{2,4}\s*)?"([^"]+)"\s*(?:NOR\s*)?,\s*\(\s*\{\s*([^}]*)\}\s*\)/s,
  );
  if (nameM) {
    out.displayName = nameM[1].trim();
    const raw = nameM[2];
    const ids = [];
    const idRe = /"([^"]+)"/g;
    let im;
    while ((im = idRe.exec(raw)) !== null) ids.push(im[1]);
    if (ids.length) out.ids = ids;
  }

  const classM = content.match(/set\s*\(\s*"class"\s*,\s*"([^"]+)"\s*\)/);
  if (classM) out.class = classM[1];

  /** smartd.c auto_npc_setup(name, basic, special, auto_weapon, weapon_dir, char_type, my_char, level) */
  const autoRe =
    /auto_npc_setup\s*\(\s*"[^"]*"\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*"[^"]*"\s*,\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*(\d+)\s*\)/g;
  const autoSetups = [];
  let am;
  while ((am = autoRe.exec(content)) !== null) {
    autoSetups.push({
      char_type: am[1],
      my_char: am[2],
      level: parseInt(am[3], 10),
    });
  }
  if (autoSetups.length === 1) out.autoNpcSetup = autoSetups[0];
  else if (autoSetups.length > 1) {
    out.autoNpcSetups = autoSetups;
    out.autoNpcSetup = autoSetups[0];
  }

  const attM = content.match(/set\s*\(\s*"attitude"\s*,\s*"([^"]+)"\s*\)/);
  if (attM) out.attitude = attM[1];

  const ce = content.match(/set\s*\(\s*"combat_exp"\s*,\s*(\d+)\s*\)/);
  if (ce) out.combat_exp = parseInt(ce[1], 10);

  for (const key of ["max_kee", "max_gin", "max_sen", "eff_kee", "eff_gin", "eff_sen"]) {
    const m = content.match(
      new RegExp(`set\\s*\\(\\s*"${key}"\\s*,\\s*(\\d+)\\s*\\)`),
    );
    if (m) out[key] = parseInt(m[1], 10);
  }

  const skRe = /set_skill\s*\(\s*"([^"]+)"\s*,\s*(\d+)\s*\)/g;
  let sm;
  while ((sm = skRe.exec(content)) !== null) {
    out.skills[sm[1]] = parseInt(sm[2], 10);
  }

  const mapRe = /map_skill\s*\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\)/g;
  let mm;
  while ((mm = mapRe.exec(content)) !== null) {
    out.mapSkill[mm[1]] = mm[2];
  }

  for (const key of ["no_arrest", "no_fly", "no_curse"]) {
    if (new RegExp(`set\\s*\\(\\s*"${key}"\\s*,\\s*1\\s*\\)`).test(content)) {
      out.flags[key] = true;
    }
  }

  const equip = [];
  const eqRe = /carry_object\s*\(\s*__DIR__\s*"\s*([^"]+)\s*"\s*\)/g;
  let em;
  while ((em = eqRe.exec(content)) !== null) {
    equip.push(em[1]);
  }
  if (equip.length) out.equipment = equip;

  if (Object.keys(out.skills).length === 0) delete out.skills;
  if (Object.keys(out.mapSkill).length === 0) delete out.mapSkill;
  if (Object.keys(out.flags).length === 0) delete out.flags;

  return out;
}
