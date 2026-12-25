import type Phaser from 'phaser';
import type { ThemeDef } from './theme';

/**
 * 背景浮尘（纯表现层）：用已有柔光圆点 / 四角星贴图在画布上慢慢飘的微光，
 * 给静态抽象画底添一层会呼吸的空气感。全部预分配、每帧只改位置 / 透明度，不新建对象。
 */
export interface MoteDef {
  /** 归一化初始位置（0~1，按当前可见视野铺开） */
  x: number;
  y: number;
  /** 漂移幅度（占可见视野比例） */
  ax: number;
  ay: number;
  /** 漂移角速度（rad/s） */
  wx: number;
  wy: number;
  /** 呼吸 / 闪烁角速度（rad/s） */
  tw: number;
  phase: number;
  /** 显示尺寸（逻辑像素） */
  size: number;
  /** 基础透明度 */
  alpha: number;
  /** 呼吸幅度 0~1：1 表示最暗时完全隐去 */
  breathe: number;
  color: number;
  /** 像素主题星点用四角星 spark 贴图并缓慢自转，其余用柔光圆点 dot */
  star: boolean;
  /** 自转角速度（rad/s），0 表示不转 */
  spin: number;
}

/** 单个浮尘在 t 秒时的归一化位置、透明度与转角 */
export function moteState(def: MoteDef, t: number): { x: number; y: number; alpha: number; rotation: number } {
  const wrap = (v: number): number => v - Math.floor(v);
  const x = wrap(
    def.x + Math.sin(t * def.wx + def.phase) * def.ax + Math.sin(t * def.wx * 0.37 + def.phase * 2.1) * def.ax * 0.6
  );
  const y = wrap(
    def.y + Math.cos(t * def.wy + def.phase * 1.3) * def.ay + Math.sin(t * def.wy * 0.41 + def.phase) * def.ay * 0.5
  );
  const pulse = 1 - def.breathe + def.breathe * (0.5 + 0.5 * Math.sin(t * def.tw + def.phase * 1.7));
  return { x, y, alpha: def.alpha * pulse, rotation: def.spin * t + def.phase };
}

function hash(n: number, seed: number): number {
  let h = (Math.imul(n + 1, 374761393) + Math.imul(seed + 17, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function themeSeed(theme: ThemeDef): number {
  let s = 0;
  for (let i = 0; i < theme.id.length; i++) s = (Math.imul(s, 31) + theme.id.charCodeAt(i)) | 0;
  return s;
}

const MOTE_COUNT = 12;

/** 按主题生成浮尘：颜色取主题彩纸色，绘画主题是大小不一的柔光尘，像素主题是缓慢闪烁的像素星 */
export function buildMotes(theme: ThemeDef): MoteDef[] {
  const seed = themeSeed(theme);
  const sparks = theme.sparks;
  const out: MoteDef[] = [];
  for (let i = 0; i < MOTE_COUNT; i++) {
    const r = (k: number): number => hash(i * 23 + k, seed);
    const color = sparks[i % sparks.length] ?? 0xffffff;
    const base = {
      x: r(1),
      y: r(2),
      phase: r(3) * Math.PI * 2,
      color,
    };
    if (theme.pixel) {
      out.push({
        ...base,
        ax: 0.008 + r(4) * 0.02,
        ay: 0.012 + r(5) * 0.022,
        wx: 0.04 + r(6) * 0.08,
        wy: 0.05 + r(7) * 0.08,
        tw: 0.7 + r(8) * 0.9,
        size: 12 + r(9) * 10,
        alpha: 0.16 + r(10) * 0.14,
        breathe: 0.5 + r(11) * 0.3,
        star: true,
        spin: (r(12) - 0.5) * 0.9,
      });
      continue;
    }
    const big = i < 4;
    const small = i >= MOTE_COUNT - 2;
    out.push({
      ...base,
      ax: big ? 0.022 + r(4) * 0.024 : 0.012 + r(4) * 0.022,
      ay: big ? 0.018 + r(5) * 0.02 : 0.014 + r(5) * 0.026,
      wx: big ? 0.05 + r(6) * 0.06 : 0.08 + r(6) * 0.14,
      wy: big ? 0.06 + r(7) * 0.06 : 0.09 + r(7) * 0.16,
      tw: big ? 0.35 + r(8) * 0.3 : 0.6 + r(8) * 0.8,
      size: big ? 54 + r(9) * 42 : small ? 8 + r(9) * 8 : 20 + r(9) * 20,
      alpha: big ? 0.05 + r(10) * 0.04 : small ? 0.12 + r(10) * 0.08 : 0.07 + r(10) * 0.05,
      breathe: big ? 0.35 + r(11) * 0.2 : small ? 0.55 + r(11) * 0.25 : 0.4 + r(11) * 0.25,
      star: false,
      spin: 0,
    });
  }
  return out;
}

/** 柔光圆点贴图的逻辑边长 / 星点贴图的逻辑边长：把显示尺寸换算成贴图缩放 */
const DOT_TEX_SIZE = 32;
const STAR_TEX_SIZE = 12;

/** 背景浮尘运行时：一个主题 12 个预分配精灵，挂在背景之上、玩法层之下 */
export class BackdropMotes {
  private readonly sprites: Phaser.GameObjects.Image[] = [];
  private defs: MoteDef[] = [];
  private t = 0;
  private readonly scene: Phaser.Scene;
  private readonly tex: (base: string) => string;

  constructor(scene: Phaser.Scene, tex: (base: string) => string) {
    this.scene = scene;
    this.tex = tex;
  }

  /** 切换主题时调用：按新主题的颜色与贴图重新布置浮尘；blend 由场景按主题传入，避免纯逻辑模块依赖 Phaser 运行时 */
  applyTheme(theme: ThemeDef, blend: Phaser.BlendModes): void {
    this.defs = buildMotes(theme);
    while (this.sprites.length < this.defs.length) {
      const spr = this.scene.add.image(0, 0, this.tex('dot')).setScrollFactor(0).setDepth(-10);
      this.sprites.push(spr);
    }
    this.sprites.forEach((spr, i) => {
      const def = this.defs[i];
      if (!def) {
        spr.setVisible(false);
        return;
      }
      spr.setTexture(this.tex(def.star ? 'spark' : 'dot'));
      spr.setTint(def.color);
      spr.setBlendMode(blend);
      spr.setScale(def.size / (def.star ? STAR_TEX_SIZE : DOT_TEX_SIZE));
      spr.setVisible(true);
    });
    this.place();
  }

  /** 逐帧推进：dt 秒 */
  update(dt: number): void {
    this.t += dt;
    this.place();
  }

  /** 按当前视野与相机缩放把归一化坐标落到屏幕上（scrollFactor=0 的相机坐标） */
  private place(): void {
    const cam = this.scene.cameras.main;
    const zoom = cam.zoom || 1;
    const sw = this.scene.scale.width;
    const sh = this.scene.scale.height;
    const w = sw / zoom;
    const h = sh / zoom;
    const left = (sw - w) / 2;
    const top = (sh - h) / 2;
    for (let i = 0; i < this.defs.length; i++) {
      const def = this.defs[i];
      const spr = this.sprites[i];
      const st = moteState(def, this.t);
      spr.setPosition(left + st.x * w, top + st.y * h);
      spr.setAlpha(st.alpha);
      if (def.spin !== 0) spr.setRotation(st.rotation);
    }
  }
}
