import type { ChatMessage } from '../../shared/store/game-store';

type MessageStripProps = { messages: ChatMessage[] };

export default function MessageStrip({ messages }: MessageStripProps) {
  const recent = messages.slice(-2);
  if (recent.length === 0) return null;

  return (
    <div className="g-msg" aria-live="polite">
      {recent.map((message) => (
        <div key={message.id} className={`bubble${message.kind === 'ai' ? ' ai' : ''}`}>
          <b>{message.nickname}</b>
          {message.kind === 'voice' || message.kind === 'ai' ? (
            <span className="wave-mini">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          ) : null}
          <span>{message.text}</span>
        </div>
      ))}
    </div>
  );
}
