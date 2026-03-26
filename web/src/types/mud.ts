export type RoomCoor = {
  x: number | null
  y: number | null
  z: number | null
}

export type Room = {
  file: string
  short: string | null
  long: string | null
  longNight: string | null
  longDay: string | null
  exits: Record<string, string>
  coor: RoomCoor | null
  map: string | null
}

export type RoomsPayload = {
  generatedAt: string
  mudlibRoot: string
  sourceGlob: string
  stats: Record<string, number>
  rooms: Record<string, Room>
}

export type SkillsPayload = {
  generatedAt: string
  design: {
    inherit: string
    macro: string
    description: string
    perform?: string
  }
  enableTypes: Record<string, string>
  stats: {
    skillFiles: number
    skillsWithCombatAction?: number
    [k: string]: number | undefined
  }
  skills: Record<string, unknown>
}

export type GameData = {
  rooms: RoomsPayload
  skills: SkillsPayload
}
