import { useEffect } from 'react';
import { showToast, useUiStore } from '../../shared/store/ui-store';
import { getRealtimeClient } from '../../shared/ws/realtime-client';
import { bgmEngine, isBgmTrackId, type BgmTrackId } from './audio-engine';

/** 把偏好与引擎同步，并跟随房主切歌（bgm.changed） */
export function useBgm(): void {
  const prefs = useUiStore((state) => state.prefs);

  useEffect(() => {
    bgmEngine.setVolume(prefs.bgmVolume);
  }, [prefs.bgmVolume]);

  useEffect(() => {
    const track: BgmTrackId = isBgmTrackId(prefs.bgmTrackId) ? prefs.bgmTrackId : 'yehang';
    const shouldPlay = prefs.bgmOn && track !== 'mute';
    bgmEngine.setEnabled(shouldPlay);
    bgmEngine.play(shouldPlay ? track : 'mute');
  }, [prefs.bgmOn, prefs.bgmTrackId]);

  useEffect(() => {
    const client = getRealtimeClient();
    return client.onEvent(({ t, d }) => {
      if (t !== 'bgm.changed') return;
      const current = useUiStore.getState().prefs;
      if (!current.bgmFollowOwner) return;
      const payload = d as { presetId?: string } | null;
      const presetId = payload?.presetId;
      if (!presetId || !isBgmTrackId(presetId)) return;
      useUiStore.getState().setPrefs({ bgmTrackId: presetId, bgmOn: presetId !== 'mute' });
      showToast(`已跟随房主切换：${presetId === 'mute' ? '静音' : presetId}`);
    });
  }, []);
}
