/**
 * 对应 original/adm/daemons/combatd.c 中 damage_msg、status_msg、eff_status_msg、report_status。
 * status_msg / eff_status_msg 使用与 ansi.h 一致的 ANSI（见 mudAnsi），由 OutputLog + ansiRender 显示。
 */

import type { PlayerMudStats } from '@/types/player'
import { HIG, HIR, HIY, NOR, RED } from '@/lib/mudAnsi'

export type CombatStatusSnapshot = {
  kee: number
  max_kee: number
  eff_kee: number
  sen: number
  max_sen: number
  eff_sen: number
  gin: number
  max_gin: number
  eff_gin: number
}

export type DamageMsgCtx = {
  attackerName: string
  victimName: string
  limb: string
  weapon: string
  /** 受害者人称：其 / 你 / 他 */
  victimPossessive: string
}

function substituteDamagePlaceholders(
  s: string,
  ctx: DamageMsgCtx,
): string {
  return s
    .replaceAll('$N', ctx.attackerName)
    .replaceAll('$n', ctx.victimName)
    .replaceAll('$l', ctx.limb)
    .replaceAll('$w', ctx.weapon)
    .replaceAll('$p', ctx.victimPossessive)
}

/** combatd.c damage_msg（节选常见类型；其余走 default） */
export function damageMsg(
  damage: number,
  damageType: string,
  ctx: DamageMsgCtx,
): string {
  if (damage <= 0) {
    return '结果没有造成任何伤害。'
  }

  let raw: string
  switch (damageType) {
    case '刺伤':
      if (damage < 100) raw = '结果只是轻轻地刺破$n的皮肉。'
      else if (damage < 200) raw = '结果在$n$l刺出一个创口。'
      else if (damage < 400) raw = '结果「噗」地一声刺入了$n$l寸许！'
      else if (damage < 800)
        raw = '结果「噗」地一声刺进$n的$l，使$p不由自主地退了几步！'
      else if (damage < 1000)
        raw = '结果「噗嗤」地一声，$w已在$n$l刺出一个血肉模糊的血窟窿！'
      else
        raw =
          '结果只听见$n一声惨嚎，$w已在$n的$l对穿而出，鲜血溅得满地！！'
      break
    case '瘀伤':
    case '挫伤':
      if (damage < 50) raw = '结果只是轻轻地碰到，比拍苍蝇稍微重了点。'
      else if (damage < 100) raw = '结果在$n的$l造成一处瘀青。'
      else if (damage < 200) raw = '结果一击命中，$n的$l登时肿了一块老高！'
      else if (damage < 400) raw = '结果一击命中，$n闷哼了一声显然吃了不小的亏！'
      else if (damage < 600) raw = '结果「砰」地一声，$n退了两步！'
      else if (damage < 800)
        raw = '结果这一下「砰」地一声打得$n连退了好几步，差一点摔倒！'
      else if (damage < 1000)
        raw = '结果重重地击中，$n「哇」地一声吐出一口鲜血！'
      else raw = '结果只听见「砰」地一声巨响，$n像一捆稻草般飞了出去！！'
      break
    case '踢伤':
      if (damage < 50) raw = '结果只是轻轻地踢到，比拍苍蝇稍微重了点。'
      else if (damage < 100) raw = '结果在$n的$l造成一处瘀青。'
      else if (damage < 200) raw = '结果一踢命中，$n的$l登时肿了一块老高！'
      else if (damage < 400) raw = '结果一踢命中，$n闷哼了一声显然吃了不小的亏！'
      else if (damage < 600) raw = '结果「砰」地一声，$n退了两步！'
      else if (damage < 800)
        raw = '结果这一下「砰」地一声踢得$n连退了好几步，差一点摔倒！'
      else if (damage < 1000)
        raw = '结果重重地踢中，$n「哇」地一声吐出一口鲜血！'
      else raw = '结果只听见「砰」地一声巨响，$n像一捆稻草般飞了出去！！'
      break
    default: {
      const t = damageType || '伤害'
      if (damage < 50) raw = '结果只是勉强造成一处轻微'
      else if (damage < 100) raw = '结果造成轻微的'
      else if (damage < 200) raw = '结果造成一处'
      else if (damage < 400) raw = '结果造成一处严重'
      else if (damage < 500) raw = '结果造成颇为严重的'
      else if (damage < 600) raw = '结果造成相当严重的'
      else if (damage < 800) raw = '结果造成十分严重的'
      else if (damage < 1000) raw = '结果造成极其严重的'
      else raw = '结果造成非常可怕的严重'
      return raw + t + '！'
    }
  }
  return substituteDamagePlaceholders(raw, ctx)
}

/** combatd.c status_msg（dam_type: kee=1 sen=2 gin=3） */
export function statusMsg(ratio: number, damType: 1 | 2 | 3): string {
  if (ratio === 100) return `${HIG}精力充沛，神完气足，${NOR}`
  if (ratio > 95) return `${HIG}似乎有些疲惫，但是仍然十分有活力，${NOR}`
  if (ratio > 90) return `${HIY}看起来可能有些不济，${NOR}`
  if (ratio > 80) {
    if (damType === 3) return `${HIY}精力有点不足，但仍攻守从容，${NOR}`
    if (damType === 2) return `${HIY}神情有些恍惚，但仍应付自如，${NOR}`
    return `${HIY}动作有点不太灵光，但仍有条不紊，${NOR}`
  }
  if (ratio > 60) {
    if (damType === 3) return `${HIY}行动虽然无碍，精力明显跟不上了，${NOR}`
    if (damType === 2) return `${HIY}反应开始迟缓，双目无神，${NOR}`
    return `${HIY}气喘嘘嘘，脸色惨白，${NOR}`
  }
  if (ratio > 40) {
    if (damType === 3) return `${HIR}精力涣散，似乎对痛痒都失去知觉，${NOR}`
    if (damType === 2) return `${HIR}眼光迷离，六神无主，${NOR}`
    return `${HIR}似乎十分疲惫，看来需要好好休息了，${NOR}`
  }
  if (ratio > 30) return `${HIR}头重脚轻，正在勉力支撑著不倒下去，${NOR}`
  if (ratio > 20) {
    if (damType === 3) return `${HIR}看来已经麻木不仁了，${NOR}`
    if (damType === 2) return `${HIR}看起来已经魂不守舍了，${NOR}`
    return `${HIR}看起来已经力不从心了，${NOR}`
  }
  if (ratio > 10) return `${RED}摇头晃脑、歪歪斜斜，濒于晕倒，${NOR}`
  return `${RED}已经陷入半昏迷状态，神智全失，${NOR}`
}

/** combatd.c eff_status_msg */
export function effStatusMsg(ratio: number, damType: 1 | 2 | 3): string {
  if (ratio === 100) return `${HIG}看来身上并无丝毫伤痕。${NOR}`
  if (ratio > 95) return `${HIG}似乎只受了点轻伤，但无伤大体。${NOR}`
  if (ratio > 90) {
    if (damType === 3) return `${HIY}看来有些萎靡，好像精力受损。${NOR}`
    if (damType === 2) return `${HIY}精神似乎受了些损伤，表情有点僵硬。${NOR}`
    return `${HIY}可能受了几处皮肉伤。${NOR}`
  }
  if (ratio > 80) return `${HIY}受了几处创伤，似乎并不碍事。${NOR}`
  if (ratio > 60) {
    if (damType === 3) return `${HIY}骨软筋麻，涕泪交流。${NOR}`
    if (damType === 2) return `${HIY}神情惨然，耳鼻中竟然有鲜血渗出。${NOR}`
    return `${HIY}身上受伤不轻，正在流着血。${NOR}`
  }
  if (ratio > 40) {
    if (damType === 3) return `${HIY}面部抽搐不止，已经不能自己。${NOR}`
    return `${HIR}流血不止，动作散乱，已经在走下坡路了。${NOR}`
  }
  if (ratio > 30) return `${HIR}伤痕累累，正在勉力支撑著不倒下去。${NOR}`
  if (ratio > 20) return `${HIR}遍体鳞伤，只剩下最后一口气了。${NOR}`
  if (ratio > 10) return `${RED}浑身浴血，就要倒在地上。${NOR}`
  if (ratio > 5) return `${RED}瞳孔放大，已经奄奄一息，命在旦夕了。${NOR}`
  return `${RED}如风中残烛，随时都可能断气。${NOR}`
}

/** 与 combatd report_status 中 ratio / d_type 计算一致（顺序 min） */
export function sequentialMinRatios(
  k: number,
  s: number,
  g: number,
): { ratio: number; dType: 1 | 2 | 3 } {
  let ratio = 100
  let dType: 1 | 2 | 3 = 1
  if (ratio > k) ratio = k
  if (ratio > s) {
    ratio = s
    dType = 2
  }
  if (ratio > g) {
    ratio = g
    dType = 3
  }
  return { ratio, dType }
}

export function snapshotFromPlayer(p: PlayerMudStats): CombatStatusSnapshot {
  return {
    kee: p.kee,
    max_kee: p.max_kee,
    eff_kee: p.eff_kee,
    sen: p.sen,
    max_sen: p.max_sen,
    eff_sen: p.eff_sen,
    gin: p.gin,
    max_gin: p.max_gin,
    eff_gin: p.eff_gin,
  }
}

/** 木人桩仅有气血概念，神、精按满值计 */
export function snapshotFromDummyHp(
  hp: number,
  maxHp: number,
): CombatStatusSnapshot {
  return {
    kee: hp,
    max_kee: maxHp,
    eff_kee: hp,
    sen: maxHp,
    max_sen: maxHp,
    eff_sen: maxHp,
    gin: maxHp,
    max_gin: maxHp,
    eff_gin: maxHp,
  }
}

/**
 * 对应 message_vision("( $N" + status_msg + eff_status_msg + " )\n", ob)
 * @param subjectName — 显示名（木人桩 / 你 等，括号内不再加前缀）
 */
export function reportStatusLine(
  subjectName: string,
  snap: CombatStatusSnapshot,
): string {
  const k = Math.floor((snap.kee * 100) / Math.max(1, snap.max_kee))
  const s = Math.floor((snap.sen * 100) / Math.max(1, snap.max_sen))
  const g = Math.floor((snap.gin * 100) / Math.max(1, snap.max_gin))
  const cur = sequentialMinRatios(k, s, g)

  const ek = Math.floor((snap.eff_kee * 100) / Math.max(1, snap.max_kee))
  const es = Math.floor((snap.eff_sen * 100) / Math.max(1, snap.max_sen))
  const eg = Math.floor((snap.eff_gin * 100) / Math.max(1, snap.max_gin))
  const eff = sequentialMinRatios(ek, es, eg)

  const inner = `${statusMsg(cur.ratio, cur.dType)}${effStatusMsg(eff.ratio, eff.dType)}`
  return `（${subjectName}${inner}）`
}

/** 玩家攻击当前对手（显示名来自 combat.opponentName） */
export function damageCtxPlayerAttacksOpponent(
  limb: string,
  opponentDisplayName: string,
): DamageMsgCtx {
  return {
    attackerName: '你',
    victimName: opponentDisplayName,
    limb,
    weapon: '长剑',
    victimPossessive: '其',
  }
}

/** 对手反击玩家；木人桩用木臂叙述，人类/NPC 用拳脚 */
export function damageCtxOpponentAttacksPlayer(
  limb: string,
  opponentDisplayName: string,
  dummyStyle: boolean,
): DamageMsgCtx {
  if (dummyStyle) {
    return {
      attackerName: '木人桩',
      victimName: '你',
      limb,
      weapon: '木臂',
      victimPossessive: '你',
    }
  }
  return {
    attackerName: opponentDisplayName,
    victimName: '你',
    limb,
    weapon: '拳脚',
    victimPossessive: '你',
  }
}
