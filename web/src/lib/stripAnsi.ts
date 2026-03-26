/** Remove common MUD / LPC color escape sequences from text shown in the web UI. */
const ESC = String.fromCharCode(27)
const ANSI_SEQ = new RegExp(`${ESC}\\[[0-9;]*m`, 'g')

export function stripAnsi(s: string): string {
  return s.replace(ANSI_SEQ, '')
}
