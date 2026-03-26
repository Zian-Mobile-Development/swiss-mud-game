/** Display labels for exit directions (English keys used in mudlib). */
export const DIRECTION_LABEL: Record<string, string> = {
  north: '北',
  south: '南',
  east: '东',
  west: '西',
  northeast: '东北',
  northwest: '西北',
  southeast: '东南',
  southwest: '西南',
  up: '上',
  down: '下',
  northup: '北上',
  northdown: '北下',
  southup: '南上',
  southdown: '南下',
  eastup: '东上',
  eastdown: '东下',
  westup: '西上',
  westdown: '西下',
  enter: '进入',
  out: '离开',
}

export function labelDirection(dir: string): string {
  return DIRECTION_LABEL[dir] ?? dir
}
