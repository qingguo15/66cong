/** 错误码 → 中文文案（02 文档 §5.6）。未知码回退服务端 message。 */

const MESSAGES: Record<string, string> = {
  UNAUTHORIZED: '登录已过期，请重新进入',
  WS_TICKET_INVALID: '连接票据已失效，正在重连',
  PROTOCOL_VERSION_UNSUPPORTED: '客户端版本过旧，请刷新页面',
  ROOM_NOT_FOUND: '房间不存在或已解散',
  ROOM_FULL: '房间已满，无法入座',
  ROOM_STARTED: '对局已开始，无法执行该操作',
  ROOM_CLOSED: '房间已关闭',
  SEAT_OCCUPIED: '该座位已被占用',
  SEAT_EMPTY: '该座位是空的',
  SEAT_NOT_OWNED: '这不是你的座位',
  ALREADY_IN_ROOM: '你已在其他房间，请先离开',
  ALREADY_SEATED: '你已在座位上，无需重复操作',
  NOT_ROOM_OWNER: '只有房主可以操作',
  NOT_ENOUGH_PLAYERS: '人数不足，可邀请好友或用 AI 补位',
  NOT_ALL_READY: '还有玩家未准备',
  NOT_YOUR_TURN: '还没轮到你出牌',
  ILLEGAL_MOVE: '这手牌不符合出牌要求',
  CARDS_NOT_OWNED: '手牌中不含所选牌，正在同步',
  CANNOT_PASS: '本轮由你领出，不能不要',
  ROUND_NOT_PLAYING: '当前轮次不在对局中',
  STALE_SEQ: '状态已更新，正在同步',
  RULE_VERSION_MISMATCH: '规则版本不一致，请刷新',
  RATE_LIMITED: '操作太频繁，请稍后再试',
  VOICE_QUOTA_EXCEEDED: '语音额度已用完，可改用文字',
  VOICE_UNAVAILABLE: '语音识别暂不可用，可输入文字',
  VALIDATION_FAILED: '参数不合法',
  IDEMPOTENT_REPLAY: '该操作已生效',
  INTERNAL: '服务异常，请稍后重试',
  NETWORK: '网络异常，请确认后端已启动',
};

export function describeError(code: string | null | undefined, fallback?: string): string {
  if (code && MESSAGES[code]) return MESSAGES[code];
  if (fallback && fallback.trim().length > 0) return fallback;
  return '操作失败，请重试';
}

export function isRoomGone(code: string | null | undefined): boolean {
  return code === 'ROOM_NOT_FOUND' || code === 'ROOM_CLOSED';
}
