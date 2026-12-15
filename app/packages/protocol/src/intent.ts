/** 语音意图协议（02 文档 §6）。语音只是输入法，必须经与 UI 相同的服务端校验。 */
export type VoiceIntent =
  | { type: 'PLAY_CARDS'; cards: number[] }
  | { type: 'PASS' }
  | { type: 'HINT' }
  | { type: 'SORT'; by: 'rank' | 'count' }
  | { type: 'READY' }
  | { type: 'START' }
  | { type: 'SIT'; seatNo: number }
  | { type: 'CHANGE_BGM'; presetId?: string }
  | { type: 'CHAT'; text: string }
  | { type: 'UNKNOWN'; text: string };

/** 需要二次确认的意图：影响牌局且识别可能出错。 */
export function requiresConfirm(intent: VoiceIntent, confidence: number): boolean {
  if (intent.type === 'PLAY_CARDS') return true;
  if (intent.type === 'SIT' || intent.type === 'START') return confidence < 0.85;
  return confidence < 0.6;
}
