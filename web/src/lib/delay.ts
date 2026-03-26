/** Promise-based delay for staged combat / UI pacing */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/** 可被 AbortSignal 打断（用于战斗中插入 perform） */
export async function sleepAbortable(
  ms: number,
  signal: AbortSignal,
): Promise<void> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (signal.aborted) return
    await sleep(Math.min(50, Math.max(0, end - Date.now())))
  }
}
