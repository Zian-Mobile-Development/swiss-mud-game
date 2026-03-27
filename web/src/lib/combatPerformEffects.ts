export function performDamageMultiplier(performId: string): number {
  switch (performId) {
    case 'sharenruma':
      return 1.6
    case 'chuozijue':
    case 'tianxiawugou':
    case 'banzijue':
    case 'tiaozijue':
    case 'yinzijue':
      return 1.48
    default:
      return 1.42
  }
}
