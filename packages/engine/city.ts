import type { Player, Room } from './index.ts'

export const cityRoute = [
  'fqkhotel',
  'huanyun4',
  'huanyun5',
  'huanyun7',
  'huanyun6',
  'swind3',
  'swind2',
  'yundoor',
  'fysquare',
  'didoor',
  'ecloud1',
  'ecloud2',
  'ecloud3',
  'ecloud31',
  'ecloud4',
  'yulong3',
  'yulong31',
  'stone1',
  'stone2',
].map((id) => '/d/fy/' + id)
// Each branch starts at a guide-route junction and points back toward it.
export const returnTo = new Map<string, string>()
for (const path of [
  ['huanyun4', 'huanyun8', 'jijian'],
  ['huanyun5', 'mianhua'],
  ['swind3', 'swind31', 'qcyzdian'],
  [
    'swind3',
    'huanyun1',
    'huanyun12',
    'huanyun2',
    'jlong',
    'jlonglang1',
    'jlonglang2',
    'jlonglang3',
  ],
  ['swind2', 'yuljade'],
  ['ecloud2', 'manhome'],
  ['ecloud3', 'stopwin'],
  ['yulong31', 'futhur'],
  ['yulong31', 'lssquare3', 'lssquare2', 'lssquare1', 'seven'],
  ['stone2', 'ansheng'],
]) {
  for (let i = 1; i < path.length; i++)
    returnTo.set('/d/fy/' + path[i], '/d/fy/' + path[i - 1])
}

export const alley = '/d/fy/stone2'
export const outside = '/d/fycycle/road6'
export const passage = new Map([
  [alley, outside],
  [outside, alley],
])
export const inn = cityRoute[0]
const innMenu = [
  { command: 'buy dumpling from waiter', label: '包子', price: 15 },
  { command: 'buy chicken from waiter', label: '烤鸡腿', price: 30 },
]

export const menus = new Map([
  [inn, innMenu],
  [
    '/d/fy/seven',
    [
      {
        command: 'buy pork noodles from carotic wrinkly',
        label: '猪脚面',
        price: 15,
      },
      {
        command: 'buy stewed pork from carotic wrinkly',
        label: '红烧猪脚',
        price: 30,
      },
      {
        command: 'buy beef noodles from silent wrinkly',
        label: '牛肉面',
        price: 15,
      },
      {
        command: 'buy spiced beef from silent wrinkly',
        label: '卤牛肉',
        price: 30,
      },
    ],
  ],
])

const directions = new Map([
  [
    '/d/fy/futhur',
    {
      command: 'ask teller about coffin',
      label: '向乙成仙打听棺材店',
      text: '乙成仙指了指门外：往西回鱼龙小巷，向北走到石巷尽头，再向东就是安生棺材店。',
    },
  ],
  [
    '/d/fy/ansheng',
    {
      command: 'ask hu about teller',
      label: '向胡英打听乙成仙',
      text: '胡英说：出门往西，沿石巷向南走两段，再往东进红屋就能找到乙成仙。',
    },
  ],
])

const conversations: Record<
  string,
  { command: string; label: string; text: string }
> = {
  [inn]: {
    command: 'ask waiter about alley',
    label: '向店小二打听石巷',
    text: '店小二压低声音：听说城东石巷尽头有条出城的暗道。出门向北，沿环云道往西北走，过云坛再往东。',
  },
  '/d/fy/yundoor': {
    command: 'ask mei about alley',
    label: '向寒梅先生问路',
    text: '寒梅先生指向北方：到了风云天下，往东过地坛，顺东地巷走到鱼龙小巷，再折向北。',
  },
  '/d/fy/ecloud4': {
    command: 'ask drugseller about alley',
    label: '向卖药的问路',
    text: '卖药的掩住鼻子：往北走，沿着水沟就能找到那堵墙。留意墙角！',
  },
}
export function cityView(p: Player, room: Room) {
  const index = cityRoute.indexOf(p.room)
  const junction = returnTo.get(p.room)
  if (index < 0 && !junction && p.room !== outside) return null
  const dialogue = directions.get(p.room) ?? conversations[p.room]
  const actions: { command: string; label: string }[] = []
  if (dialogue)
    actions.push({ command: dialogue.command, label: dialogue.label })
  if (p.room === alley)
    actions.push({ command: 'look 狗洞', label: '察看墙角的狗洞' })
  if (passage.has(p.room))
    actions.push({
      command: 'enter',
      label: p.room === outside ? '钻回石巷' : '钻过狗洞',
    })
  const menu = menus.get(p.room)
  if (menu) {
    actions.push(
      { command: 'list', label: '查看酒菜' },
      ...menu.map((food) => ({
        command: food.command,
        label: '吃' + food.label + ' · ' + food.price + '文',
      })),
    )
  }
  if (p.room === inn) {
    if (p.combat_exp > (p.skills.unarmed ?? 0) + (p.skills.sword ?? 0)) {
      actions.push(
        { command: 'practice unarmed', label: '练习拳脚' },
        { command: 'practice sword', label: '练习剑法' },
      )
    }
  }
  const heading =
    p.dog_stage === 3
      ? '狗洞大侠 · 已完成'
      : p.dog_stage === 2
        ? '穿过墙角的狗洞'
        : p.dog_stage === 1
          ? '沿城东石巷寻找暗道'
          : '城东传闻'
  const destination =
    junction ??
    (index >= 0 ? cityRoute[index + (p.dog_stage === 3 ? -1 : 1)] : undefined)
  const guide =
    destination && p.dog_stage
      ? [...room.exits].find(([, id]) => id === destination)?.[0]
      : undefined
  return {
    heading,
    actions,
    guide: guide ?? null,
    score: p.score,
    coins: p.coins,
    sword: p.skills.sword ?? 0,
    unarmed: p.skills.unarmed ?? 0,
  }
}
export function cityAction(p: Player, cmd: string) {
  const tip = directions.get(p.room)
  if (tip && cmd === tip.command) return { message: tip.text }
  const talk = conversations[p.room]
  if (talk && cmd === talk.command)
    return {
      message: talk.text,
      patch: { dog_stage: Math.max(1, p.dog_stage) },
    }
  if (p.room === alley && ['look 狗洞', 'look hole', 'l 狗洞'].includes(cmd))
    return {
      message: '一个废弃已久的狗洞，早已经失去了钻(enter)狗的用途变作阴沟。',
      patch: { dog_stage: Math.max(2, p.dog_stage) },
    }
  if (p.room === inn && ['practice sword', 'practice unarmed'].includes(cmd)) {
    const skill = cmd.slice(9)
    if ((p.skills.sword ?? 0) + (p.skills.unarmed ?? 0) >= p.combat_exp)
      return { message: '请先与店小二切磋，积累实战经验。' }
    return {
      message: (skill === 'sword' ? '基本剑法' : '基本拳脚') + '提高了一级。',
      patch: { skills: { ...p.skills, [skill]: (p.skills[skill] ?? 0) + 1 } },
    }
  }
}
