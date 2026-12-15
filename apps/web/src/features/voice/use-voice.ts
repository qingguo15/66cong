import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createVoiceRecorder, type VoiceRecorder } from './voice-recorder';

export type VoicePhase = 'idle' | 'recording' | 'recognizing' | 'ready';

type UseVoiceOptions = {
  onSendText: (text: string) => void;
  onIntent: (type: string, payload: Record<string, unknown>, text: string) => void;
  intentEnabled: boolean;
};

export type VoiceController = {
  open: boolean;
  phase: VoicePhase;
  elapsedMs: number;
  draft: string;
  partial: string;
  supported: boolean;
  notice: string | null;
  handlePressStart: (event: ReactPointerEvent<HTMLElement>) => void;
  handlePressEnd: () => void;
  setDraft: (text: string) => void;
  send: () => void;
  sendQuick: (text: string) => void;
  close: () => void;
  cancel: () => void;
};

const QUICK_PHRASES_LIMIT = 60_000;

/** 「过 / 提示 / 出对 K」这类确定性指令，可选开启 */
export function matchVoiceIntent(
  text: string,
): { type: string; payload: Record<string, unknown> } | null {
  const compact = text.replace(/[\s，。！？、,.!?]/g, '');
  if (/^(过|不要|要不起|不出|过牌)$/.test(compact)) return { type: 'PASS', payload: {} };
  if (/提示|给我提示|帮我看看/.test(compact)) return { type: 'HINT', payload: {} };

  const matched = compact.match(/^(?:出|打)(对|三张|四张|单张|单|一张|一个)?(大王|小王|10|[4-9JQKA23])$/);
  if (matched) {
    const unit = matched[1] ?? '单';
    const count = unit === '对' ? 2 : unit === '三张' ? 3 : unit === '四张' ? 4 : 1;
    const rank = matched[2] === '大王' ? 'BJ' : matched[2] === '小王' ? 'SJ' : matched[2];
    return { type: 'PLAY_CARDS', payload: { rank, count } };
  }
  return null;
}

export function useVoice(options: UseVoiceOptions): VoiceController {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [draft, setDraftState] = useState('');
  const [partial, setPartial] = useState('');
  const [supported, setSupported] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const startedRef = useRef(false);
  const cancelRef = useRef(false);
  const startedAtRef = useRef(0);
  const pressTimerRef = useRef<number | null>(null);
  const tickRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const openRef = useRef(false);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const clearTick = useCallback(() => {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearTick();
    setOpen(false);
    setPhase('idle');
    setElapsedMs(0);
    setPartial('');
    setDraftState('');
    setNotice(null);
  }, [clearTick]);

  const begin = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    cancelRef.current = false;
    const recorder = createVoiceRecorder({
      onPartial: (text) => setPartial(text),
    });
    recorderRef.current = recorder;
    setSupported(recorder.supported);
    setNotice(
      recorder.supported ? null : '当前浏览器不支持语音识别，可输入文字或使用快捷短语',
    );
    setOpen(true);
    setPhase('recording');
    setPartial('');
    setDraftState('');
    setElapsedMs(0);
    startedAtRef.current = Date.now();
    recorder.start();
    tickRef.current = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAtRef.current);
    }, 200);
  }, []);

  const cancel = useCallback(() => {
    startedRef.current = false;
    cancelRef.current = false;
    recorderRef.current?.cancel();
    recorderRef.current = null;
    reset();
  }, [reset]);

  const end = useCallback(() => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    if (!startedRef.current) return;
    startedRef.current = false;

    if (cancelRef.current) {
      cancel();
      return;
    }

    clearTick();
    setElapsedMs(Date.now() - startedAtRef.current);
    setPhase('recognizing');
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (!recorder) {
      setPhase('idle');
      return;
    }

    void recorder.stop().then((result) => {
      setSupported(result.supported);
      setDraftState(result.text);
      if (result.error) setNotice(result.error);
      else if (!result.supported) {
        setNotice('当前浏览器不支持语音识别，可输入文字或使用快捷短语');
      } else if (!result.text) {
        setNotice('没有识别到内容，可输入文字或使用快捷短语');
      } else {
        setNotice(null);
      }
      setPhase('ready');
    });
  }, [cancel, clearTick]);

  const close = useCallback(() => {
    if (startedRef.current) {
      recorderRef.current?.cancel();
      recorderRef.current = null;
      startedRef.current = false;
    }
    reset();
  }, [reset]);

  const send = useCallback(() => {
    const text = draft.trim();
    if (!text) {
      setNotice('还没有内容，可以说一句、输入文字或点快捷短语');
      return;
    }
    if (text.length > 120) {
      setNotice('文字太长了，请精简后再发');
      return;
    }
    if (options.intentEnabled) {
      const intent = matchVoiceIntent(text);
      if (intent) {
        options.onIntent(intent.type, intent.payload, text);
        close();
        return;
      }
    }
    options.onSendText(text);
    close();
  }, [close, draft, options]);

  const sendQuick = useCallback(
    (text: string) => {
      options.onSendText(text);
      close();
    },
    [close, options],
  );

  const handlePressStart = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (openRef.current) return;
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* 部分浏览器不支持指针捕获，靠 pointerup 兜底 */
      }
      startYRef.current = event.clientY;
      cancelRef.current = false;
      if (pressTimerRef.current !== null) window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = window.setTimeout(() => {
        pressTimerRef.current = null;
        begin();
      }, 180);
    },
    [begin],
  );

  const handlePressEnd = useCallback(() => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    end();
  }, [end]);

  useEffect(() => {
    if (!open) return;
    const onMove = (event: PointerEvent): void => {
      if (!startedRef.current) return;
      if (startYRef.current - event.clientY > 60) cancelRef.current = true;
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [open]);

  useEffect(() => {
    if (elapsedMs > QUICK_PHRASES_LIMIT && startedRef.current) end();
  }, [elapsedMs, end]);

  useEffect(
    () => () => {
      if (pressTimerRef.current !== null) window.clearTimeout(pressTimerRef.current);
      clearTick();
      recorderRef.current?.cancel();
    },
    [clearTick],
  );

  return {
    open,
    phase,
    elapsedMs,
    draft,
    partial,
    supported,
    notice,
    handlePressStart,
    handlePressEnd,
    setDraft: setDraftState,
    send,
    sendQuick,
    close,
    cancel,
  };
}
