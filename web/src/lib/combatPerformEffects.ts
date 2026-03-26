export function performDamageMultiplier(performId: string): number {
  switch (performId) {
    case 'sharenruma':
      return 1.6
    default:
      return 1.42
  }
}
