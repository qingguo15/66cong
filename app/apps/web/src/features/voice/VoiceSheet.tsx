import { formatClock } from '../../shared/ui/format';
import type { VoiceController } from './use-voice';

type VoiceSheetProps = { controller: VoiceController };

const QUICK_PHRASES = ['要不起', '快点吧', '好牌', '再来一局', '稳住', '等一下'];

export default function VoiceSheet({ controller }: VoiceSheetProps) {
  const { open, phase, elapsedMs, draft, partial, supported, notice } = controller;
  const recording = phase === 'recording';
  const editable = !supported || phase === 'ready';

  const recText = recording
    ? supported
      ? '正在录音'
      : '当前浏览器不支持语音识别'
    : phase === 'recognizing'
      ? '识别中…'
      : phase === 'ready'
        ? '识别完成，可编辑后发送'
        : '按住麦克风说话';

  return (
    <>
      <div
        className={`voice-mask${open ? ' show' : ''}`}
        onClick={() => {
          if (phase === 'ready') controller.close();
        }}
      />
      <div className={`voice-sheet${open ? ' show' : ''}`}>
        <div className="vs-head">
          <span className={`vs-rec${phase === 'ready' ? ' done' : ''}`}>
            <i className="red-dot" />
            <em>{recText}</em>
          </span>
          <span className="vs-time">{formatClock(elapsedMs)}</span>
        </div>

        <div className={`wave${recording ? '' : ' idle'}`} aria-hidden="true">
          {Array.from({ length: 26 }, (_, index) => (
            <i key={index} style={{ animationDelay: `${(index % 9) * 0.09}s` }} />
          ))}
        </div>

        {editable ? (
          <textarea
            className="vs-text"
            value={draft}
            rows={2}
            placeholder="识别结果（可编辑）"
            onChange={(event) => controller.setDraft(event.target.value)}
            autoFocus
          />
        ) : (
          <div className={`vs-text${partial ? '' : ' placeholder'}`}>
            {phase === 'recognizing' ? '识别中…' : partial || '松开发送，上滑取消'}
          </div>
        )}

        {notice ? <div className="vs-notice">{notice}</div> : null}

        <div className="vs-quick">
          {QUICK_PHRASES.map((text) => (
            <button key={text} type="button" onClick={() => controller.sendQuick(text)}>
              {text}
            </button>
          ))}
        </div>

        <div className="vs-foot">
          <button type="button" className="btn-ghost" onClick={controller.cancel}>
            取消
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={controller.send}
            disabled={phase === 'recognizing'}
          >
            发送
          </button>
        </div>
      </div>
    </>
  );
}
