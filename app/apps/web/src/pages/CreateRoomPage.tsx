import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, apiErrorMessage } from '../shared/api/client';
import { useAuthStore } from '../shared/store/auth-store';
import { showToast, useUiStore } from '../shared/store/ui-store';
import Icon from '../shared/ui/Icon';
import Segment from '../shared/ui/Segment';
import Switch from '../shared/ui/Switch';

type AiLevel = 'novice' | 'skilled' | 'master';

const PLAYER_COUNT = 6;

const ROUND_OPTIONS = [
  { value: 4, label: '4 局' },
  { value: 8, label: '8 局' },
  { value: 16, label: '16 局' },
];

const BASE_OPTIONS = [
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 5, label: '5' },
];

const AI_OPTIONS: Array<{ value: AiLevel; label: string }> = [
  { value: 'novice', label: '入门' },
  { value: 'skilled', label: '标准' },
  { value: 'master', label: '高手' },
];

export default function CreateRoomPage() {
  const navigate = useNavigate();
  const prefs = useUiStore((state) => state.prefs);
  const setPrefs = useUiStore((state) => state.setPrefs);
  const [plannedRounds, setPlannedRounds] = useState(8);
  const [baseScore, setBaseScore] = useState(2);
  const [aiFill, setAiFill] = useState(true);
  const [aiLevel, setAiLevel] = useState<AiLevel>('skilled');
  const [allowVoice, setAllowVoice] = useState(true);
  const [bgmOn, setBgmOn] = useState(prefs.bgmOn);
  const [creating, setCreating] = useState(false);

  const create = async (): Promise<void> => {
    if (creating) return;
    setCreating(true);
    try {
      const me = await useAuthStore.getState().ensureUser();
      if (!me) throw new Error('游客身份创建失败');
      let room = await api.createRoom({
        mode: 'multi',
        playerCount: PLAYER_COUNT,
        plannedRounds,
        baseScore,
        aiFill,
        allowVoice,
        aiLevel,
        bgmPresetId: bgmOn ? prefs.bgmTrackId : 'mute',
      });

      if (!room.seats.some((seat) => seat.userId === me.id)) {
        const target = room.seats.find(
          (seat) => seat.occupantType === 'empty' && seat.seatNo < room.playerCount,
        );
        if (target) room = await api.sit(room.code, target.seatNo);
      }

      showToast(`房间已创建：${room.code}`);
      navigate(`/room/${room.code}`);
    } catch (error) {
      showToast(apiErrorMessage(error), 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <section className="page page-create">
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={() => navigate('/')} aria-label="返回">
          <Icon name="back" />
        </button>
        <div className="topbar-title">创建好友房</div>
        <span className="topbar-right" />
      </div>

      <div className="scroll create-scroll">
        <div className="field">
          <div className="field-label">
            对局人数 <em>固定 6 座</em>
          </div>
          <div className="fixed-note">
            6 人局：1 真人 + 5 AI 或多名真人混排，6 个座位全部参与对局；空位需由 AI 补位后才能开局。
          </div>
        </div>

        <div className="field">
          <div className="field-label">
            局数 <em>多轮累计记分</em>
          </div>
          <Segment options={ROUND_OPTIONS} value={plannedRounds} onChange={setPlannedRounds} ariaLabel="局数" />
        </div>

        <div className="field">
          <div className="field-label">
            底分 <em>仅娱乐积分，不涉及真金</em>
          </div>
          <Segment options={BASE_OPTIONS} value={baseScore} onChange={setBaseScore} ariaLabel="底分" />
        </div>

        <div className="field row-field">
          <div>
            <div className="field-label">AI 补位</div>
            <div className="field-desc">空位由 AI 顶上，房主可随时替换</div>
          </div>
          <Switch checked={aiFill} onChange={setAiFill} label="AI 补位" />
        </div>

        <div className="field">
          <div className="field-label">AI 难度</div>
          <Segment options={AI_OPTIONS} value={aiLevel} onChange={setAiLevel} ariaLabel="AI 难度" />
        </div>

        <div className="field row-field">
          <div>
            <div className="field-label">随时语音</div>
            <div className="field-desc">语音转文字 + 快捷短语，默认不直接出牌</div>
          </div>
          <Switch checked={allowVoice} onChange={setAllowVoice} label="随时语音" />
        </div>

        <div className="field row-field">
          <div>
            <div className="field-label">背景音乐</div>
            <div className="field-desc">当前曲目：{prefs.bgmTrackId}（浏览器实时合成）</div>
          </div>
          <Switch
            checked={bgmOn}
            onChange={(checked) => {
              setBgmOn(checked);
              setPrefs({ bgmOn: checked });
            }}
            label="背景音乐"
          />
        </div>

        <div className="rule-note">
          <b>本房规则 · 规则占位，待确认</b>
          <span>
            {PLAYER_COUNT} 人局 · {plannedRounds} 局 · 底分 {baseScore} · 出牌倒计时以服务端 deadlineAt
            为准 · 计分口径：道表（已确认） · 零和结算 · 无充值无兑换
          </span>
          <span>
            牌型、压制关系、活牌有效点数、胜负与分数全部由服务端规则包裁决；前端只展示服务端下发的组合（N
            张 X）、道值与队伍分。
          </span>
          <span>首局亮牌：当前默认「亮 3 首出」（待确认）。</span>
        </div>

        <button
          type="button"
          className="btn-primary btn-block"
          disabled={creating}
          onClick={() => void create()}
        >
          {creating ? '创建中…' : '创建房间（免费）'}
        </button>
        <p className="fine-print">创建后可分享链接，好友点开直达本房</p>
      </div>
    </section>
  );
}
