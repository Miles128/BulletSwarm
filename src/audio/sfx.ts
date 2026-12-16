/**
 * 程序化音效：用 WebAudio 振荡器合成短音，不引入任何音频文件。
 * 必须由用户手势（点击开始按钮 / 触摸画布）触发 unlock()，满足浏览器自动播放策略。
 */

export type SfxName =
  | 'shoot'
  | 'hit'
  | 'crit'
  | 'kill'
  | 'coin'
  | 'xp'
  | 'levelup'
  | 'hurt'
  | 'dash'
  | 'explode'
  | 'fireBoom'
  | 'mineBoom'
  | 'zapBurst'
  | 'elite'
  | 'event'
  | 'warning'
  | 'heartbeat'
  | 'victory'
  | 'defeat'
  | 'click'
  | 'evolve'
  | 'cast'
  | 'bossCharge'
  | 'bossLunge'
  | 'bossRing'
  | 'bossFan'
  | 'bossRift'
  | 'bossRage'
  | 'bossRelease'
  | 'affixSpawn'
  | 'affixBlast'
  | 'affixSplit'
  | 'affixSwift'
  | 'bossMeteor'
  | 'bossMeteorHit'
  | 'bossSweep'
  | 'sweepHit'
  | 'chestRoll'
  | 'chestTick'
  | 'chestStop'
  | 'chestWin'
  | 'chestRare'
  | 'chestFail';

/** 高频音效节流（毫秒），避免多武器同帧叠加爆音 */
const THROTTLE: Partial<Record<SfxName, number>> = {
  shoot: 45,
  hit: 35,
  crit: 60,
  kill: 55,
  coin: 50,
  xp: 45,
  click: 80,
  cast: 90,
  affixSpawn: 120,
  bossMeteorHit: 100,
  sweepHit: 220,
};

const MUTE_KEY = 'bulletswarm.sfx.muted';
const VOLUME_KEY = 'bulletswarm.sfx.volume';
/** 主输出基准增益：音量滑块 100% 时对应 0.5，避免叠音爆电平 */
const MASTER_BASE = 0.5;

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private vol = 1;
  private last = new Map<SfxName, number>();

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
      const raw = Number(localStorage.getItem(VOLUME_KEY));
      if (Number.isFinite(raw) && raw >= 0 && raw <= 1) this.vol = raw;
    } catch {
      this.muted = false;
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** 主音量 0 ~ 1 */
  get volume(): number {
    return this.vol;
  }

  setVolume(v: number): void {
    this.vol = Math.min(1, Math.max(0, v));
    try {
      localStorage.setItem(VOLUME_KEY, String(this.vol));
    } catch {
      // 隐私模式下静默降级
    }
    if (this.master) this.master.gain.value = MASTER_BASE * this.vol;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // 隐私模式下静默降级
    }
  }

  toggle(): void {
    this.setMuted(!this.muted);
    if (!this.muted) this.play('click');
  }

  unlock(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = MASTER_BASE * this.vol;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  play(name: SfxName): void {
    if (this.muted) return;
    const ctx = this.ctx;
    if (!ctx || !this.master || ctx.state !== 'running') return;

    const throttle = THROTTLE[name] ?? 0;
    if (throttle > 0) {
      const now = performance.now();
      const last = this.last.get(name) ?? 0;
      if (now - last < throttle) return;
      this.last.set(name, now);
    }

    switch (name) {
      case 'shoot':
        this.tone({ f: 640, to: 430, d: 0.055, type: 'square', v: 0.022 });
        break;
      case 'hit':
        this.tone({ f: 220, to: 120, d: 0.05, type: 'triangle', v: 0.045 });
        break;
      case 'crit':
        this.tone({ f: 880, to: 1240, d: 0.07, type: 'square', v: 0.045 });
        this.tone({ f: 1320, to: 900, d: 0.09, type: 'triangle', v: 0.035, delay: 0.04 });
        break;
      case 'kill':
        this.tone({ f: 340, to: 80, d: 0.11, type: 'sawtooth', v: 0.035 });
        break;
      case 'coin':
        this.tone({ f: 1040, to: 1520, d: 0.06, type: 'sine', v: 0.04 });
        this.tone({ f: 1560, to: 1960, d: 0.07, type: 'sine', v: 0.03, delay: 0.05 });
        break;
      case 'xp':
        this.tone({ f: 700, to: 1120, d: 0.055, type: 'sine', v: 0.025 });
        break;
      case 'levelup':
        [523, 659, 784, 1047].forEach((f, i) => {
          this.tone({ f, d: 0.16, type: 'triangle', v: 0.05, delay: i * 0.08 });
        });
        break;
      case 'hurt':
        this.tone({ f: 180, to: 60, d: 0.22, type: 'sawtooth', v: 0.08 });
        break;
      case 'dash':
        this.tone({ f: 300, to: 920, d: 0.12, type: 'sine', v: 0.035 });
        break;
      case 'explode':
        this.noise(0.26, 0.08);
        this.tone({ f: 96, to: 38, d: 0.3, type: 'sine', v: 0.07 });
        break;
      case 'fireBoom':
        // 火球：低频轰鸣 + 长噪声，听感是「轰」而不是「叮」
        this.noise(0.34, 0.075);
        this.tone({ f: 78, to: 32, d: 0.36, type: 'sine', v: 0.08 });
        this.tone({ f: 210, to: 90, d: 0.24, type: 'sawtooth', v: 0.03, delay: 0.02 });
        break;
      case 'mineBoom':
        // 地雷：金属起爆「咔哒」+ 短爆，和火球的低频轰鸣区分
        this.tone({ f: 720, to: 180, d: 0.07, type: 'square', v: 0.045 });
        this.noise(0.14, 0.06);
        this.tone({ f: 170, to: 46, d: 0.2, type: 'square', v: 0.05, delay: 0.03 });
        break;
      case 'zapBurst':
        // 闪电末端：高频电流 + 短噪声，没有低频尾音
        this.tone({ f: 1680, to: 520, d: 0.09, type: 'square', v: 0.04 });
        this.tone({ f: 940, to: 260, d: 0.12, type: 'sawtooth', v: 0.026, delay: 0.03 });
        this.noise(0.08, 0.04);
        break;
      case 'elite':
        this.tone({ f: 120, to: 70, d: 0.5, type: 'sawtooth', v: 0.045 });
        this.tone({ f: 180, to: 108, d: 0.5, type: 'triangle', v: 0.035, delay: 0.08 });
        break;
      case 'event':
        this.tone({ f: 440, to: 660, d: 0.16, type: 'square', v: 0.035 });
        this.tone({ f: 660, to: 880, d: 0.18, type: 'square', v: 0.03, delay: 0.16 });
        break;
      case 'warning':
        // 低频下沉 + 回响，作为事件 / Boss 前摇的「预警」音
        this.tone({ f: 220, to: 96, d: 0.5, type: 'sawtooth', v: 0.05 });
        this.tone({ f: 440, to: 200, d: 0.42, type: 'square', v: 0.026, delay: 0.12 });
        break;
      case 'heartbeat':
        this.tone({ f: 74, to: 46, d: 0.12, type: 'sine', v: 0.11 });
        this.tone({ f: 62, to: 40, d: 0.14, type: 'sine', v: 0.09, delay: 0.18 });
        break;
      case 'chestRoll':
        // 鉴宝开始：三连木质咔哒 + 一点气流，像把手摇起来
        [360, 470, 590].forEach((f, i) => {
          this.tone({ f, to: f * 1.1, d: 0.05, type: 'square', v: 0.03, delay: i * 0.13 });
        });
        this.noise(0.18, 0.02);
        break;
      case 'chestTick':
        // 转盘的滑动 tick：极短木质声，由界面每 90ms 触发一次
        this.tone({ f: 900, to: 720, d: 0.025, type: 'square', v: 0.013 });
        break;
      case 'chestStop':
        // 单张卡定格：短促下坠 + 一点金属亮
        this.tone({ f: 520, to: 300, d: 0.06, type: 'square', v: 0.034 });
        this.tone({ f: 1180, to: 980, d: 0.05, type: 'triangle', v: 0.02, delay: 0.02 });
        break;
      case 'chestWin':
        // 鉴得一张卡：三音上滑，和升级音区分开
        [784, 988, 1319].forEach((f, i) => {
          this.tone({ f, d: 0.12, type: 'triangle', v: 0.045, delay: i * 0.06 });
        });
        break;
      case 'chestRare':
        // 属性卡 / 多张卡：四音琶音 + 高音泛音 + 轻噪声
        [659, 880, 1109, 1319].forEach((f, i) => {
          this.tone({ f, d: 0.14, type: 'triangle', v: 0.05, delay: i * 0.07 });
        });
        this.tone({ f: 1760, d: 0.3, type: 'sine', v: 0.032, delay: 0.28 });
        this.noise(0.2, 0.03);
        break;
      case 'chestFail':
        // 空箱：两连下沉，明确告诉玩家这次什么都没有
        this.tone({ f: 300, to: 180, d: 0.12, type: 'sine', v: 0.04 });
        this.tone({ f: 180, to: 120, d: 0.16, type: 'sine', v: 0.034, delay: 0.1 });
        break;
      case 'victory':
        [523, 659, 784, 1047, 1319].forEach((f, i) => {
          this.tone({ f, d: 0.3, type: 'triangle', v: 0.06, delay: i * 0.12 });
        });
        break;
      case 'defeat':
        this.tone({ f: 400, to: 90, d: 0.6, type: 'triangle', v: 0.06 });
        break;
      case 'click':
        this.tone({ f: 620, to: 820, d: 0.04, type: 'square', v: 0.025 });
        break;
      case 'evolve':
        this.tone({ f: 620, to: 1240, d: 0.2, type: 'triangle', v: 0.05 });
        this.tone({ f: 940, to: 1680, d: 0.24, type: 'sine', v: 0.04, delay: 0.1 });
        break;
      case 'cast':
        this.tone({ f: 320, to: 170, d: 0.2, type: 'sine', v: 0.035 });
        this.tone({ f: 160, to: 96, d: 0.24, type: 'triangle', v: 0.025, delay: 0.04 });
        break;
      case 'bossCharge':
        // 冲锋预警：低频战鼓 + 上滑警报，前摇 0.85 秒内持续压迫
        this.tone({ f: 110, to: 55, d: 0.8, type: 'sawtooth', v: 0.06 });
        this.tone({ f: 220, to: 460, d: 0.82, type: 'square', v: 0.03 });
        this.noise(0.45, 0.035);
        break;
      case 'bossLunge':
        // 冲锋释放：短促爆音 + 下沉，和玩家的冲刺音区分开
        this.noise(0.3, 0.09);
        this.tone({ f: 150, to: 55, d: 0.28, type: 'sawtooth', v: 0.07 });
        break;
      case 'bossRing':
        // 环爆蓄力：三连上行音阶 + 低频底噪
        [330, 440, 554].forEach((f, i) => {
          this.tone({ f, to: f * 1.5, d: 0.3, type: 'sine', v: 0.032, delay: i * 0.12 });
        });
        this.tone({ f: 150, to: 320, d: 0.72, type: 'triangle', v: 0.03 });
        break;
      case 'bossFan':
        // 扇形瞄准：两声高频「锁定」提示
        this.tone({ f: 900, to: 300, d: 0.22, type: 'square', v: 0.04 });
        this.tone({ f: 1200, to: 480, d: 0.18, type: 'sawtooth', v: 0.026, delay: 0.08 });
        break;
      case 'bossRift':
        // 裂隙预警：地鸣低频 + 碎石噪声
        this.tone({ f: 82, to: 44, d: 0.8, type: 'sine', v: 0.08 });
        this.tone({ f: 200, to: 118, d: 0.62, type: 'sawtooth', v: 0.03, delay: 0.1 });
        this.noise(0.5, 0.04);
        break;
      case 'bossRage':
        // 狂怒：三层下坠号角 + 长噪声，作为整场最重的提示音
        this.tone({ f: 70, to: 44, d: 1.15, type: 'sawtooth', v: 0.085 });
        this.tone({ f: 140, to: 90, d: 1, type: 'square', v: 0.04, delay: 0.05 });
        this.tone({ f: 280, to: 176, d: 0.9, type: 'triangle', v: 0.035, delay: 0.12 });
        this.noise(0.8, 0.05);
        break;
      case 'bossRelease':
        // 大招释放：短促低频冲击，让「前摇结束」有明确听觉节点
        this.noise(0.22, 0.07);
        this.tone({ f: 260, to: 70, d: 0.3, type: 'sawtooth', v: 0.05 });
        break;
      case 'affixSpawn':
        // 词缀登场：金属泛音上滑，叠在精英低鸣上标记「特殊个体」
        this.tone({ f: 1046, to: 1568, d: 0.16, type: 'triangle', v: 0.03 });
        this.tone({ f: 1568, to: 2093, d: 0.2, type: 'sine', v: 0.022, delay: 0.06 });
        break;
      case 'affixBlast':
        // 爆裂：引信嘶声 + 下坠低音，为延迟爆炸倒计时提供听觉锚点
        this.noise(0.16, 0.035);
        this.tone({ f: 420, to: 120, d: 0.34, type: 'square', v: 0.035 });
        break;
      case 'affixSplit':
        // 分裂：短促「噗」+ 两声裂开的余音
        this.tone({ f: 260, to: 90, d: 0.12, type: 'triangle', v: 0.045 });
        this.tone({ f: 380, to: 300, d: 0.1, type: 'sine', v: 0.03, delay: 0.08 });
        this.tone({ f: 320, to: 250, d: 0.1, type: 'sine', v: 0.026, delay: 0.16 });
        break;
      case 'affixSwift':
        // 迅捷冲刺：高频滑哨 + 风噪，与玩家冲刺（低频上滑）明确区分
        this.tone({ f: 900, to: 1600, d: 0.1, type: 'sawtooth', v: 0.03 });
        this.noise(0.12, 0.05);
        break;
      case 'bossMeteor':
        // 陨石雨前摇：地鸣滚动 + 由远及近的呼啸
        this.tone({ f: 60, to: 40, d: 0.95, type: 'sine', v: 0.08 });
        this.tone({ f: 320, to: 1400, d: 0.9, type: 'sawtooth', v: 0.028 });
        this.noise(0.7, 0.05);
        break;
      case 'bossMeteorHit':
        // 单颗陨石落地：短爆 + 碎屑噪声，连续 12 颗连成「雨」
        this.noise(0.16, 0.07);
        this.tone({ f: 150, to: 48, d: 0.18, type: 'square', v: 0.055 });
        break;
      case 'bossSweep':
        // 旋光扫射前摇：金属充能缓慢上行 + 低频底衬
        this.tone({ f: 180, to: 720, d: 0.92, type: 'sawtooth', v: 0.04 });
        this.tone({ f: 540, to: 1200, d: 0.9, type: 'sine', v: 0.026, delay: 0.06 });
        this.tone({ f: 90, to: 180, d: 0.95, type: 'triangle', v: 0.035 });
        break;
      case 'sweepHit':
        // 光束切割命中：短促电流，提示是被扫射切到
        this.tone({ f: 1400, to: 420, d: 0.1, type: 'square', v: 0.045 });
        this.noise(0.09, 0.05);
        break;
      default:
        break;
    }
  }

  private tone(o: {
    f: number;
    to?: number;
    d: number;
    type?: OscillatorType;
    v?: number;
    delay?: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + o.d);
    const v = o.v ?? 0.05;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.d);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + o.d + 0.03);
  }

  private noise(d: number, v: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const len = Math.floor(ctx.sampleRate * d);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    gain.gain.value = v;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
  }
}

export const sfx = new Sfx();
