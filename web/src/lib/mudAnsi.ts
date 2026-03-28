/**
 * Mirrors original/include/ansi.h — LPC color macros as embedded ANSI strings.
 * Use with ansiRender for web; data may also store raw \u001b sequences per mud-ansi-colors rule.
 */
export const ESC = '\u001b'

export const RED = ESC + '[31m'
export const HIR = ESC + '[1;31m'
export const HIG = ESC + '[1;32m'
export const HIY = ESC + '[1;33m'
export const HIW = ESC + '[1;37m'
export const HIC = ESC + '[1;36m'
export const HIB = ESC + '[1;34m'
export const HIM = ESC + '[1;35m'
export const BLU = ESC + '[34m'
export const YEL = ESC + '[33m'
export const CYN = ESC + '[36m'
export const WHT = ESC + '[37m'
export const MAG = ESC + '[35m'
/** Restores default (same sequence as ansi.h NOR) */
export const NOR = ESC + '[2;37;0m'
