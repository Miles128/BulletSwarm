import type Phaser from 'phaser';
import { ObjectPool, hideSprite } from './pool';
import type { FloatText, Spark } from './entities';
import { UI_FONT } from './theme';

/** 表现层依赖：由场景注入主题相关的取纹理 / 混合 / 配色逻辑 */
export interface FxHost {
  /** 按逻辑键取当前主题贴图 key */
  tex: (key: string) => string;
  /** 当前主题的叠加混合模式 */
  blendMode: () => Phaser.BlendModes;
  /** 飘字颜色适配（浅色主题换成深色，保证可读） */
  textColor: (color: string) => string;
  /** 当前主题的粒子色板 */
  sparkColors: () => readonly number[];
}

const TEXT_LIFE = 0.7;
const TEXT_RISE = -54;
const TEXT_POOL_SIZE = 30;
const TEXT_FONT = UI_FONT;

/** 火花 / 拖尾共用同一个贴图池，分别为两种数量上限 */
const SPARK_CAP = 120;
const TRAIL_CAP = 180;

/** 打击感表现层：环形冲击、星形火花、投射物拖尾、飘字，全部走对象池 */
export class FxSystem {
  private readonly sparks: Spark[] = [];
  private readonly texts: FloatText[] = [];
  private readonly sparkPool: ObjectPool<Phaser.GameObjects.Image>;
  /** 飘字是环形复用：预建固定数量，超出后覆盖最旧的一条 */
  private readonly textPool: Phaser.GameObjects.Text[] = [];
  private textIdx = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly host: FxHost) {
    this.sparkPool = new ObjectPool(
      () => scene.add.image(0, 0, host.tex('spark')),
      hideSprite
    );
    for (let i = 0; i < TEXT_POOL_SIZE; i++) {
      const t = scene.add
        .text(0, 0, '', {
          fontFamily: TEXT_FONT,
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#0b1116',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(40)
        .setVisible(false);
      this.textPool.push(t);
    }
  }

  /** 当前活跃火花数（召唤方据此控制密度） */
  get sparkCount(): number {
    return this.sparks.length;
  }

  /** 从当前主题色板随机取一个粒子色 */
  randomSparkColor(): number {
    const colors = this.host.sparkColors();
    return colors[Math.floor(Math.random() * colors.length)];
  }

  /** 环形冲击波：一次性 tween，结束后自毁 */
  ring(x: number, y: number, radius: number, color: number): void {
    const base = (radius * 2) / 64;
    const ring = this.scene.add
      .image(x, y, this.host.tex('ring'))
      .setDepth(3)
      .setScale(base)
      .setAlpha(0.6)
      .setTint(color);
    this.scene.tweens.add({
      targets: ring,
      scale: base * 1.18,
      alpha: 0,
      duration: 320,
      onComplete: () => ring.destroy(),
    });
  }

  /** 星形火花：命中 / 击杀 / 爆炸共用，带自转与缩小 */
  spark(x: number, y: number, color: number, scale = 1, life = 0.4): void {
    if (this.sparks.length > SPARK_CAP) return;
    const spr = this.sparkPool.acquire();
    spr
      .setPosition(x, y)
      .setDepth(20)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .setScale(scale)
      .setTexture(this.host.tex('spark'))
      .setTint(color)
      .setRotation(Math.random() * Math.PI * 2)
      .setBlendMode(this.host.blendMode());
    const a = Math.random() * Math.PI * 2;
    const s = 60 + Math.random() * 140;
    this.sparks.push({
      spr,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life,
      maxLife: life,
      size: scale,
      spin: (Math.random() - 0.5) * 12,
    });
  }

  /** 投射物拖尾：柔光点，让弹道在背景上更显眼；尺寸与寿命由伤害强度决定 */
  trail(x: number, y: number, color: number, scale = 1.1, life = 0.2): void {
    if (this.sparks.length > TRAIL_CAP) return;
    const spr = this.sparkPool.acquire();
    spr
      .setTexture(this.host.tex('dot'))
      .setPosition(x, y)
      .setDepth(6)
      .setVisible(true)
      .setActive(true)
      .setAlpha(0.6)
      .setScale(scale)
      .setRotation(0)
      .setTint(color)
      .setBlendMode(this.host.blendMode());
    this.sparks.push({ spr, vx: 0, vy: 0, life, maxLife: life, size: scale, spin: 0 });
  }

  /** 上升火星：火焰爆燃的余烬，带向上初速度，与四散火花区分 */
  ember(x: number, y: number, color: number, scale = 0.8, life = 0.45): void {
    if (this.sparks.length > SPARK_CAP) return;
    const spr = this.sparkPool.acquire();
    spr
      .setTexture(this.host.tex('spark'))
      .setPosition(x, y)
      .setDepth(20)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .setScale(scale)
      .setTint(color)
      .setRotation(Math.random() * Math.PI * 2)
      .setBlendMode(this.host.blendMode());
    this.sparks.push({
      spr,
      vx: (Math.random() - 0.5) * 80,
      vy: -(60 + Math.random() * 120),
      life,
      maxLife: life,
      size: scale,
      spin: (Math.random() - 0.5) * 6,
    });
  }

  /** 飘字：伤害数字 / 拾取提示 / 连杀提示 */
  text(x: number, y: number, msg: string, color: string, scale = 1): void {
    const t = this.textPool[this.textIdx++ % this.textPool.length];
    // 环形复用可能命中仍在飞行的对象：先移除旧记录，避免同一 Text 被两条记录更新
    const old = this.texts.findIndex((e) => e.t === t);
    if (old >= 0) this.texts.splice(old, 1);
    t.setText(msg)
      .setColor(this.host.textColor(color))
      .setPosition(x, y)
      .setVisible(true)
      .setAlpha(1)
      .setScale(scale);
    this.texts.push({ t, life: TEXT_LIFE, vy: TEXT_RISE, s0: scale });
  }

  /** 每帧推进飘字与火花；lightning 等武器特效仍由场景自行维护 */
  update(dt: number): void {
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      t.t.y += t.vy * dt;
      t.t.setAlpha(Math.max(0, t.life / 0.35));
      if (t.life <= 0) {
        t.t.setVisible(false);
        this.texts.splice(i, 1);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.spr.x += s.vx * dt;
      s.spr.y += s.vy * dt;
      s.vx *= 1 - 3 * dt;
      s.vy *= 1 - 3 * dt;
      s.spr.rotation += s.spin * dt;
      const k = Math.max(0, s.life / s.maxLife);
      s.spr.setAlpha(k);
      s.spr.setScale(s.size * (0.55 + 0.45 * k));
      if (s.life <= 0) {
        this.sparkPool.release(s.spr);
        this.sparks.splice(i, 1);
      }
    }
  }

  /** 切换主题：回收现有火花，并重设飘字描边 */
  clearSparks(): void {
    for (const s of this.sparks) this.sparkPool.release(s.spr);
    this.sparks.length = 0;
  }

  setTextStroke(stroke: string): void {
    for (const t of this.textPool) t.setStroke(stroke, 3);
  }

  /** 切换飘字字体族（默认跟随主题，统一为界面用的像素字体） */
  setFontFamily(font?: string): void {
    for (const t of this.textPool) t.setFontFamily(font ?? TEXT_FONT);
  }

  /**
   * 飘字纹理分辨率：世界坐标里的字号会被相机缩放与设备像素比一起放大，
   * 纹理按「缩放 × 像素比」生成，高 DPR 屏上数字才不会发虚。
   */
  setTextResolution(ratio: number): void {
    const next = Math.max(1, Math.min(3, ratio));
    for (const t of this.textPool) t.setResolution(next);
  }

  /** 重开 / 重置：火花回池、飘字隐藏、环形 tween 由 Phaser 自行清理 */
  clear(): void {
    this.clearSparks();
    for (const t of this.texts) t.t.setVisible(false);
    this.texts.length = 0;
  }
}
