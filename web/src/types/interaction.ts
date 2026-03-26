/** 可交互物件类型；后续可扩展 npc、item、furniture 等 */
export type RoomEntityKind = 'dummy'

export type RoomEntity = {
  id: string
  /** 界面与叙述用短名 */
  name: string
  kind: RoomEntityKind
  /** 察看时的描述 */
  look: string
  /** 指令匹配（小写）；缺省可用 id、name */
  aliases?: string[]
}

export type EntityVerb = 'look' | 'hit'
