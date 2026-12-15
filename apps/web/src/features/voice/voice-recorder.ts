/**
 * 语音录制适配层：优先浏览器语音识别（webkitSpeechRecognition, zh-CN），
 * 不支持时降级为「占位文本 + 可编辑输入」，并提示用户手动输入或使用快捷短语。
 * 发送仍然走 chat.text / voice.intent，由服务端校验，前端不做任何裁决。
 */

type SpeechAlternative = { transcript: string; confidence: number };

type SpeechResult = {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechAlternative;
};

type SpeechResultList = {
  readonly length: number;
  readonly [index: number]: SpeechResult;
};

type SpeechResultEvent = {
  readonly resultIndex: number;
  readonly results: SpeechResultList;
};

type SpeechErrorEvent = { readonly error: string; readonly message?: string };

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type VoiceRecorderState = 'idle' | 'recording' | 'processing' | 'done' | 'error';

export type VoiceDraft = {
  text: string;
  confidence: number;
  supported: boolean;
  durationMs: number;
  error: string | null;
};

export interface VoiceRecorder {
  readonly supported: boolean;
  start: () => void;
  stop: () => Promise<VoiceDraft>;
  cancel: () => void;
}

export type VoiceRecorderHandlers = {
  onPartial?: (text: string) => void;
  onStateChange?: (state: VoiceRecorderState) => void;
};

const ERROR_TEXT: Record<string, string> = {
  'not-allowed': '麦克风权限被拒绝，可在浏览器设置中开启，或直接输入文字',
  'service-not-allowed': '当前环境不允许使用麦克风，请改用输入文字',
  'no-speech': '没有听到语音，请再说一次或输入文字',
  network: '语音识别网络异常，可输入文字后发送',
  aborted: '录音已取消',
};

export function createVoiceRecorder(handlers: VoiceRecorderHandlers = {}): VoiceRecorder {
  const Ctor = getRecognitionCtor();
  const supported = Boolean(Ctor);
  let recognition: SpeechRecognitionLike | null = null;
  let finalText = '';
  let interimText = '';
  let confidence = 0;
  let startedAt = 0;
  let settle: ((draft: VoiceDraft) => void) | null = null;
  let settled = false;
  let lastError: string | null = null;

  const notify = (state: VoiceRecorderState): void => {
    handlers.onStateChange?.(state);
  };

  const finish = (): void => {
    if (settled) return;
    settled = true;
    const draft: VoiceDraft = {
      text: (finalText || interimText).trim(),
      confidence,
      supported,
      durationMs: startedAt ? Date.now() - startedAt : 0,
      error: lastError,
    };
    notify(lastError ? 'error' : 'done');
    const resolve = settle;
    settle = null;
    resolve?.(draft);
  };

  const buildRecognition = (): SpeechRecognitionLike | null => {
    if (!Ctor) return null;
    const instance = new Ctor();
    instance.lang = 'zh-CN';
    instance.continuous = true;
    instance.interimResults = true;
    instance.maxAlternatives = 1;

    instance.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const alternative = result?.[0];
        if (!alternative) continue;
        if (result.isFinal) {
          finalText += alternative.transcript;
          confidence = Math.max(confidence, alternative.confidence || 0);
        } else {
          interim += alternative.transcript;
        }
      }
      interimText = interim;
      handlers.onPartial?.((finalText + interim).trim());
    };

    instance.onerror = (event) => {
      lastError = ERROR_TEXT[event.error] ?? '语音识别失败，可输入文字后发送';
    };

    instance.onend = () => {
      finish();
    };

    return instance;
  };

  return {
    supported,

    start(): void {
      finalText = '';
      interimText = '';
      confidence = 0;
      lastError = null;
      settled = false;
      startedAt = Date.now();
      notify('recording');

      if (!supported) return;
      try {
        recognition = buildRecognition();
        recognition?.start();
      } catch {
        lastError = '语音识别启动失败，可输入文字后发送';
        recognition = null;
      }
    },

    stop(): Promise<VoiceDraft> {
      const promise = new Promise<VoiceDraft>((resolve) => {
        settle = resolve;
      });
      settled = false;
      notify('processing');

      if (supported && recognition) {
        try {
          recognition.stop();
        } catch {
          finish();
        }
        // 某些浏览器不触发 onend，兜底 1.6s
        window.setTimeout(finish, 1600);
      } else {
        window.setTimeout(finish, 260);
      }
      return promise;
    },

    cancel(): void {
      settled = true;
      lastError = null;
      if (recognition) {
        try {
          recognition.abort();
        } catch {
          /* ignore */
        }
      }
      recognition = null;
      settle = null;
      notify('idle');
    },
  };
}
