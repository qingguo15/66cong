import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, apiErrorMessage } from '../shared/api/client';
import { useAuthStore } from '../shared/store/auth-store';
import { showToast } from '../shared/store/ui-store';
import Icon from '../shared/ui/Icon';

export default function JoinPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState(() => {
    const fromLink = new URLSearchParams(window.location.search).get('room') ?? '';
    return fromLink.trim().toUpperCase();
  });
  const [busy, setBusy] = useState(false);

  const join = async (): Promise<void> => {
    const target = code.trim().toUpperCase();
    if (target.length !== 6) {
      showToast('请输入 6 位房号');
      return;
    }
    setBusy(true);
    try {
      await useAuthStore.getState().ensureUser();
      const room = await api.getRoomByCode(target);
      await api.joinRoom(room.code);
      navigate(`/room/${room.code}`);
    } catch (error) {
      showToast(apiErrorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page page-create">
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={() => navigate('/')} aria-label="返回">
          <Icon name="back" />
        </button>
        <div className="topbar-title">加入好友房</div>
        <span className="topbar-right" />
      </div>

      <div className="scroll create-scroll">
        <div className="join-hero">
          <div className="join-icon">
            <Icon name="users" />
          </div>
          <h2>输入 6 位房号</h2>
          <p>好友分享的链接会自动带上房号，也可以手动输入</p>
        </div>

        <input
          className="code-input"
          value={code}
          maxLength={6}
          placeholder="例如 K7M2QX"
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void join();
          }}
        />

        <button
          type="button"
          className="btn-primary btn-block"
          disabled={busy}
          onClick={() => void join()}
        >
          {busy ? '加入中…' : '加入房间'}
        </button>

        <div className="rule-note" style={{ marginTop: 18 }}>
          <b>关于房号</b>
          <span>房号由服务端生成，避开 0/O/1/I 等易混字符；加入后未开局前可自由换座。</span>
        </div>
      </div>
    </section>
  );
}
