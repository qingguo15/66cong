/**
 * WebAudio 程序化 BGM 引擎：不依赖任何音频文件。
 * 用正弦/三角/锯齿振荡器 + 简单包络合成 4 首循环曲，500ms 交叉淡入淡出，
 * 语音/结算时 duck 到 25%。首次需用户手势调用 unlock()（AudioContext.resume）。
 */

export type BgmTrackId = 'yehang' | 'zhuying' | 'juli' | 'mute';

export type BgmTrackMeta = {
  id: BgmTrackId;
  title: string;
  tag: string;
  desc: string;
  c1: string;
  c2: string;
};

export const BGM_TRACKS: BgmTrackMeta[] = [
  { id: 'yehang', title: '夜航', tag: '轻松 · 氛围', desc: '慢速三和弦，适合开局闲聊', c1: 'var(--bgm-1-a)', c2: 'var(--bgm-1-b)' },
  { id: 'zhuying', title: '竹影', tag: '国风 · 安静', desc: '五声音阶拨弦，安静陪打', c1: 'var(--bgm-2-a)', c2: 'var(--bgm-2-b)' },
  { id: 'juli', title: '局里', tag: '紧张 · 残局', desc: '快节奏低音推进，残局专用', c1: 'var(--bgm-3-a)', c2: 'var(--bgm-3-b)' },
  { id: 'mute', title: '静音', tag: '关闭背景音乐', desc: '不播放任何声音', c1: 'var(--bgm-4-a)', c2: 'var(--bgm-4-b)' },
];

export function isBgmTrackId(value: string): value is BgmTrackId {
  return BGM_TRACKS.some((track) => track.id === value);
}

type Pattern = {
  bpm: number;
  /** 每个和弦持续多少拍 */
  beatsPerChord: number;
  /** MIDI 音高（根音在 45-60 区间，展示更柔和） */
  chords: number[][];
  padWave: OscillatorType;
  arpWave: OscillatorType;
  bassWave: OscillatorType;
  /** 每几个八分音符一个琶音 */
  arpEvery: number;
  arpOctave: number;
  padGain: number;
  arpGain: number;
  bassGain: number;
  padAttack: number;
};

const PATTERNS: Record<Exclude<BgmTrackId, 'mute'>, Pattern> = {
  // Am - F - C - G，慢速铺底 + 八分琶音
  yehang: {
    bpm: 72,
    beatsPerChord: 4,
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [55, 59, 62],
    ],
    padWave: 'sine',
    arpWave: 'triangle',
    bassWave: 'sine',
    arpEvery: 2,
    arpOctave: 12,
    padGain: 0.05,
    arpGain: 0.08,
    bassGain: 0.07,
    padAttack: 0.8,
  },
  // 五声音阶（G 宫），拨弦式短音
  zhuying: {
    bpm: 64,
    beatsPerChord: 4,
    chords: [
      [55, 59, 62],
      [57, 60, 64],
      [53, 57, 60],
      [55, 60, 62],
    ],
    padWave: 'triangle',
    arpWave: 'sine',
    bassWave: 'triangle',
    arpEvery: 1,
    arpOctave: 12,
    padGain: 0.04,
    arpGain: 0.1,
    bassGain: 0.05,
    padAttack: 0.5,
  },
  // 小二度摩擦 + 十六分推进，营造紧张
  juli: {
    bpm: 108,
    beatsPerChord: 2,
    chords: [
      [57, 60, 63],
      [56, 59, 62],
      [58, 61, 64],
      [55, 58, 61],
    ],
    padWave: 'sawtooth',
    arpWave: 'square',
    bassWave: 'sawtooth',
    arpEvery: 1,
    arpOctave: 12,
    padGain: 0.035,
    arpGain: 0.055,
    bassGain: 0.06,
    padAttack: 0.25,
  },
};

type Slot = {
  gain: GainNode;
  timer: number | null;
  nextTime: number;
  step: number;
  trackId: Exclude<BgmTrackId, 'mute'> | null;
};

const FADE_SECONDS = 0.5;
const SCHEDULE_AHEAD = 0.45;
const SCHEDULER_MS = 120;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getAudioContextCtor(): typeof AudioContext | null {
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

class BgmEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private slots: [Slot, Slot] | null = null;
  private active = 0;
  private volume = 40;
  private enabled = true;
  private ducked = false;
  private unlocked = false;
  private currentTrack: BgmTrackId = 'mute';
  private playingTrack: BgmTrackId | null = null;

  get unlockedState(): boolean {
    return this.unlocked;
  }

  /** 必须在用户手势内调用（AudioContext.resume） */
  async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    this.unlocked = ctx.state === 'running';
    if (this.unlocked && this.needsStart()) this.applyCurrent();
    return this.unlocked;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(100, Math.round(volume)));
    this.applyMasterGain();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!this.unlocked) return;
    if (enabled) {
      if (this.needsStart()) this.applyCurrent();
    } else {
      this.fadeOutAll();
    }
    this.applyMasterGain();
  }

  /** 语音输入 / 单轮结算时压低到 25% */
  setDuck(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    this.applyMasterGain();
  }

  play(trackId: BgmTrackId): void {
    const next = trackId === 'mute' ? 'mute' : trackId;
    if (this.currentTrack === next && this.playingTrack === (next === 'mute' ? null : next)) {
      return;
    }
    this.currentTrack = next;
    if (!this.unlocked) return;
    this.applyCurrent();
  }

  stop(): void {
    this.currentTrack = 'mute';
    this.fadeOutAll();
  }

  /** 场景音效（发牌/出牌/胜利/失败），与 BGM 独立通道 */
  playSfx(kind: 'deal' | 'play' | 'pass' | 'turn' | 'win' | 'lose'): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.unlocked) return;
    const now = ctx.currentTime + 0.01;
    switch (kind) {
      case 'deal':
        this.blip(ctx, master, 660, now, 0.09, 'triangle', 0.07);
        this.blip(ctx, master, 880, now + 0.06, 0.08, 'triangle', 0.05);
        break;
      case 'play':
        this.blip(ctx, master, 520, now, 0.08, 'square', 0.05);
        break;
      case 'pass':
        this.blip(ctx, master, 320, now, 0.1, 'sine', 0.06);
        break;
      case 'turn':
        this.blip(ctx, master, 880, now, 0.12, 'sine', 0.06);
        this.blip(ctx, master, 1174, now + 0.09, 0.12, 'sine', 0.04);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((freq, index) => {
          this.blip(ctx, master, freq, now + index * 0.12, 0.22, 'triangle', 0.08);
        });
        break;
      case 'lose':
        this.blip(ctx, master, 392, now, 0.2, 'sine', 0.07);
        this.blip(ctx, master, 294, now + 0.16, 0.28, 'sine', 0.06);
        break;
      default:
        break;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = this.targetGain();
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    this.slots = [this.createSlot(ctx, master), this.createSlot(ctx, master)];
    return ctx;
  }

  private createSlot(ctx: AudioContext, master: GainNode): Slot {
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(master);
    return { gain, timer: null, nextTime: 0, step: 0, trackId: null };
  }

  private targetGain(): number {
    const base = Math.pow(this.volume / 100, 1.6) * 0.9;
    return Math.max(0.0001, base * (this.ducked ? 0.25 : 1));
  }

  /** 当前应播放的曲目是否还没真正开始（避免每次手势都重启曲子） */
  private needsStart(): boolean {
    if (!this.enabled) return false;
    const want = this.currentTrack === 'mute' ? null : this.currentTrack;
    return this.playingTrack !== want;
  }

  private applyMasterGain(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const target = this.targetGain();
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.linearRampToValueAtTime(target, now + 0.3);
  }

  private applyCurrent(): void {
    if (!this.enabled || this.currentTrack === 'mute') {
      this.fadeOutAll();
      return;
    }
    this.crossfade(this.currentTrack);
  }

  private crossfade(trackId: Exclude<BgmTrackId, 'mute'>): void {
    const ctx = this.ctx;
    const slots = this.slots;
    if (!ctx || !slots) return;
    const now = ctx.currentTime;
    const from = slots[this.active];
    const toIndex = this.active === 0 ? 1 : 0;
    const to = slots[toIndex];

    from.gain.gain.cancelScheduledValues(now);
    from.gain.gain.setValueAtTime(Math.max(0.0001, from.gain.gain.value), now);
    from.gain.gain.linearRampToValueAtTime(0.0001, now + FADE_SECONDS);
    this.stopSlotTimer(from);
    from.trackId = null;

    to.gain.gain.cancelScheduledValues(now);
    to.gain.gain.setValueAtTime(0.0001, now);
    to.gain.gain.linearRampToValueAtTime(1, now + FADE_SECONDS);
    this.startSlot(to, trackId, now + 0.05);
    this.active = toIndex;
    this.playingTrack = trackId;
  }

  private fadeOutAll(): void {
    const ctx = this.ctx;
    const slots = this.slots;
    this.playingTrack = null;
    if (!ctx || !slots) return;
    const now = ctx.currentTime;
    for (const slot of slots) {
      slot.gain.gain.cancelScheduledValues(now);
      slot.gain.gain.setValueAtTime(Math.max(0.0001, slot.gain.gain.value), now);
      slot.gain.gain.linearRampToValueAtTime(0.0001, now + FADE_SECONDS);
      this.stopSlotTimer(slot);
      slot.trackId = null;
    }
  }

  private startSlot(slot: Slot, trackId: Exclude<BgmTrackId, 'mute'>, startAt: number): void {
    this.stopSlotTimer(slot);
    slot.trackId = trackId;
    slot.step = 0;
    slot.nextTime = startAt;
    this.scheduleSlot(slot);
    slot.timer = window.setInterval(() => this.scheduleSlot(slot), SCHEDULER_MS);
  }

  private stopSlotTimer(slot: Slot): void {
    if (slot.timer !== null) {
      window.clearInterval(slot.timer);
      slot.timer = null;
    }
  }

  private scheduleSlot(slot: Slot): void {
    const ctx = this.ctx;
    const trackId = slot.trackId;
    if (!ctx || !trackId) return;
    const pattern = PATTERNS[trackId];
    if (!pattern) return;

    const beat = 60 / pattern.bpm;
    const stepDuration = beat / 2;
    const stepsPerChord = Math.max(1, Math.round(pattern.beatsPerChord * 2));
    const horizon = ctx.currentTime + SCHEDULE_AHEAD;

    while (slot.nextTime < horizon) {
      const step = slot.step;
      const chordIndex = Math.floor(step / stepsPerChord) % pattern.chords.length;
      const chord = pattern.chords[chordIndex] ?? pattern.chords[0];
      const at = slot.nextTime;

      if (step % stepsPerChord === 0) {
        for (const note of chord) {
          this.pad(ctx, slot.gain, midiToFreq(note + 12), at, beat * pattern.beatsPerChord, pattern);
        }
      }

      if (step % 4 === 0) {
        this.blip(
          ctx,
          slot.gain,
          midiToFreq((chord[0] ?? 48) - 12),
          at,
          stepDuration * 3.4,
          pattern.bassWave,
          pattern.bassGain,
        );
      }

      if (pattern.arpEvery > 0 && step % pattern.arpEvery === 0) {
        const arpIndex = Math.floor(step / pattern.arpEvery) % chord.length;
        const note = (chord[arpIndex] ?? chord[0]) + pattern.arpOctave;
        this.blip(
          ctx,
          slot.gain,
          midiToFreq(note),
          at,
          Math.min(0.24, stepDuration * 1.6),
          pattern.arpWave,
          pattern.arpGain,
        );
      }

      slot.step += 1;
      slot.nextTime += stepDuration;
    }
  }

  private pad(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    start: number,
    duration: number,
    pattern: Pattern,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = pattern.padWave;
    osc.frequency.setValueAtTime(freq, start);

    const peak = Math.max(0.0002, pattern.padGain);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + pattern.padAttack);
    env.gain.linearRampToValueAtTime(0.0001, start + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  private blip(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    start: number,
    duration: number,
    type: OscillatorType,
    gain: number,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(dest);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }
}

export const bgmEngine = new BgmEngine();
