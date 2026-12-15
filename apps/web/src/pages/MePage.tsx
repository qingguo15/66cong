import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../shared/store/auth-store';
import { showToast, useUiStore } from '../shared/store/ui-store';
import Avatar from '../shared/ui/Avatar';
import Icon from '../shared/ui/Icon';
import Switch from '../shared/ui/Switch';

const VERSION = 'v0.1.0 · H5 prototype';

export default function MePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const prefs = useUiStore((state) => state.prefs);
  const setPrefs = useUiStore((state) => state.setPrefs);

  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState(user?.nickname ?? '');
  const [saving, setSaving] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  const save = async (): Promise<void> => {
    const value = nickname.trim();
    if (value.length < 1) {
      showToast('昵称不能为空');
      return;
    }
    if (value.length > 16) {
      showToast('昵称最多 16 个字');
      return;
    }
    setSaving(true);
    const ok = await updateProfile({ nickname: value });
    setSaving(false);
    if (ok) {
      setEditing(false);
      showToast('昵称已更新');
    } else {
      showToast('昵称更新失败，请稍后再试', 'error');
    }
  };

  return (
    <section className="page page-me">
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={() => navigate('/')} aria-label="返回">
          <Icon name="back" />
        </button>
        <div className="topbar-title">我的</div>
        <span className="topbar-right" />
      </div>

      <div className="scroll me-scroll">
        <div className="me-head">
          <Avatar name={user?.nickname ?? '玩家'} me size={62} className="me-ava" />
          <div className="me-head-main">
            {editing ? (
              <div className="nickname-editor">
                <input
                  value={nickname}
                  maxLength={16}
                  onChange={(event) => setNickname(event.target.value)}
                  placeholder="输入昵称"
                />
                <button type="button" className="btn-mini" disabled={saving} onClick={() => void save()}>
                  {saving ? '保存中' : '保存'}
                </button>
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setEditing(false);
                    setNickname(user?.nickname ?? '');
                  }}
                >
                  取消
                </button>
              </div>
            ) : (
              <>
                <h3>{user?.nickname ?? '游客玩家'}</h3>
                <p>{user?.isGuest ? '游客身份 · 本地设备已绑定' : '已登录账号'}</p>
                <button type="button" className="link" onClick={() => setEditing(true)}>
                  修改昵称
                </button>
              </>
            )}
          </div>
        </div>

        <div className="me-group">
          <div className="me-row range-row">
            <span>默认背景音乐音量</span>
            <span className="range-wrap">
              <input
                type="range"
                min={0}
                max={100}
                value={prefs.bgmVolume}
                onChange={(event) => setPrefs({ bgmVolume: Number(event.target.value) })}
                aria-label="默认背景音乐音量"
              />
              <b>{prefs.bgmVolume}</b>
            </span>
          </div>
          <div className="me-row">
            <span>背景音乐</span>
            <Switch
              checked={prefs.bgmOn}
              onChange={(checked) => setPrefs({ bgmOn: checked })}
              label="背景音乐"
            />
          </div>
          <div className="me-row">
            <span>场景音效</span>
            <Switch
              checked={prefs.sfxOn}
              onChange={(checked) => setPrefs({ sfxOn: checked })}
              label="场景音效"
            />
          </div>
          <div className="me-row">
            <span>语音指令出牌（实验，默认关闭）</span>
            <Switch
              checked={prefs.voiceCmdOn}
              onChange={(checked) => {
                setPrefs({ voiceCmdOn: checked });
                showToast(checked ? '语音指令已开启，识别「过 / 提示」会直接执行' : '语音指令已关闭，语音只作为聊天消息');
              }}
              label="语音指令出牌"
            />
          </div>
          <button type="button" className="me-row as-button" onClick={() => setShowRules((value) => !value)}>
            <span>规则说明</span>
            <b>{showRules ? '收起' : '查看'}</b>
          </button>
          <button type="button" className="me-row as-button" onClick={() => setShowPrivacy((value) => !value)}>
            <span>隐私与麦克风用途</span>
            <b>{showPrivacy ? '收起' : '查看'}</b>
          </button>
        </div>

        {showRules ? (
          <div className="rule-note">
            <b>规则占位，待确认</b>
            <span>
              牌型、压制关系、活牌有效点数与道表计分（已确认）全部由服务端规则包 version
              控制；前端只展示服务端下发的组合（N 张 X）、道值与队伍分。
            </span>
            <span>首局亮牌：当前默认「亮 3 首出」（待确认），最终以规则包为准。</span>
            <span>零和校验口径：每轮 A 队 + B 队 = 0；队伍分为队内三座同值，禁止按座位求和。</span>
          </div>
        ) : null}

        {showPrivacy ? (
          <div className="rule-note">
            <b>麦克风与隐私</b>
            <span>
              麦克风仅在你长按「语音」按钮时启用，用于把语音转成文字消息；不录制、不上传原始音频，转写文本最多保留
              7 天用于纠错。
            </span>
            <span>
              语音指令默认关闭；开启后「过 / 提示」等确定性指令会转成与服务端相同的命令，仍由服务端完整校验。
            </span>
          </div>
        ) : null}

        <p className="fine-print">{VERSION} · 无充值 · 无兑换 · 积分仅用于排名</p>
      </div>
    </section>
  );
}
