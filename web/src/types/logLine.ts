/** 战报行分类（用于 OutputLog 着色） */
/** status：report_status 括号内状态（status_msg + eff_status_msg） */
export type LogKind = 'default' | 'perform' | 'command' | 'meta' | 'status'

export type LogLine = { text: string; kind: LogKind }
