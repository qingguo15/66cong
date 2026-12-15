import type { CSSProperties } from 'react';
import Icon from '../../shared/ui/Icon';
import Sheet from '../../shared/ui/Sheet';
import { useAuthStore } from '../../shared/store/auth-store';
import { useRoomStore } from '../../shared/store/room-store';
import { showToast, useUiStore } from '../../shared/store/ui-store';
import { getRealtimeClient } from '../../shared/ws/realtime-client';
import { BGM_TRACKS, bgmEngine, isBgmTrackId, type BgmTrackId } from './audio-engine';

type BgmSheetProps = { open: boolean; onClose: () => void };

type Vars = CSSProperties & Record<string, string | number>;

export default function BgmSheet({ open, onClose }: BgmSheetProps) {
  const prefs = useUiStore((state) => state.prefs);
  const setPrefs = useUiStore((state) => state.setPrefs);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const ownerId = useRoomStore((state) => state.room?.ownerId ?? state.snapshot?.room.ownerId ?? null);
  const isOwner = Boolean(userId && ownerId && userId === ownerId);

  const selectTrack = (trackId: BgmTrackId): void => {
    const nextOn = trackId !== 'mute';
    setPrefs({ bgmTrackId: trackId, bgmOn: nextOn });
    if (nextOn) void bgmEngine.unlock();
    if (isOwner && prefs.bgmFollowOwner) {
      const sent = getRealtimeClient().emit('room.settings.update', { bgmPresetId: trackId });
      if (sent) showToast('已为全房切换背景音乐');
    }
    showToast(trackId === 'mute' ? '已关闭背景音乐' : '背景音乐已切换');
  };

  return (
    <Sheet open={open} onClose={onClose}>
      <div className="bgm-head">
        <h3>背景音乐</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
          <Icon name="close" />
        </button>
      </div>

      <div className="bgm-list">
        {BGM_TRACKS.map((track) => {
          const active = prefs.bgmOn && prefs.bgmTrackId === track.id;
          const style: Vars = { '--c1': track.c1, '--c2': track.c2 };
          return (
            <button
              key={track.id}
              type="button"
              className={`bgm-item${active ? ' on' : ''}`}
              onClick={() => selectTrack(track.id)}
            >
              <span className="bgm-cover" style={style}>
                {track.id === 'mute' ? '—' : '♫'}
              </span>
              <span className="bgm-info">
                <b>{track.title}</b>
                <span>{track.tag}</span>
              </span>
              <span className="bgm-state">播放中</span>
            </button>
          );
        })}
      </div>

      <div className="bgm-volume">
        <Icon name="speaker" />
        <input
          type="range"
          min={0}
          max={100}
          value={prefs.bgmVolume}
          style={{ '--p': `${prefs.bgmVolume}%` } as Vars}
          onChange={(event) => setPrefs({ bgmVolume: Number(event.target.value) })}
          aria-label="背景音乐音量"
        />
        <span>{prefs.bgmVolume}</span>
      </div>

      <div className="bgm-sync row-field">
        <div>
          <div className="field-label">跟随房主</div>
          <div className="field-desc">房主切歌时全房同步，你也可以单独覆盖</div>
        </div>
        <button
          type="button"
          className={`switch${prefs.bgmFollowOwner ? ' on' : ''}`}
          aria-pressed={prefs.bgmFollowOwner}
          onClick={() => {
            setPrefs({ bgmFollowOwner: !prefs.bgmFollowOwner });
            showToast(prefs.bgmFollowOwner ? '已改为个人独立播放' : '已跟随房主切歌');
          }}
        >
          <i />
        </button>
      </div>

      <p className="fine-print">
        曲目由浏览器实时合成，无音频文件；标签来自服务端曲单约定
        {isBgmTrackId(prefs.bgmTrackId) ? '' : '（当前曲目已回退为夜航）'}
      </p>
    </Sheet>
  );
}
