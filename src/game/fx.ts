import Phaser from 'phaser';
import { ObjectPool, hideSprite } from './pool';
import type { Spark } from './entities';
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

/** 环形冲击波：持续时长与扩张比例，对应原先 tween 的 320ms / 1.18 倍 */
const RING_LIFE = 0.32;
const RING_GROW = 0.18;
const RING_CAP = 64;

interface RingRecord {
  spr: Phaser.GameObjects.Image;
  life: number;
  duration: number;
  base: number;
}

interface TextSlot {
  t: Phaser.GameObjects.Text;
  life: number;
  vy: number;
}

/** 打击感表现层：环形冲击、星形火花、投射物拖尾、飘字，全部走对象池 */
export class FxSystem {
  private readonly sparks: Spark[] = [];
  /** 火花记录本身也复用，避免高频命中时每帧分配新对象 */
  private readonly sparkRecords: Spark[] = [];
  private readonly rings: RingRecord[] = [];
  private readonly ringRecords: RingRecord[] = [];
  private readonly sparkPool: ObjectPool<Phaser.GameObjects.Image>;
  /** 飘字是固定槽位环形复用：预建固定数量，超出后覆盖最旧的一条 */
  private readonly textSlots: TextSlot[] = [];
  private textIdx = 0;

  constructor(
    scene: Phaser.Scene,
    private readonly host: FxHost
  ) {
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
      this.textSlots.push({ t, life: 0, vy: TEXT_RISE });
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

  /** 环形冲击波：池化贴图 + 每帧推进，不再新建 tween 与对象 */
  ring(x: number, y: number, radius: number, color: number): void {
    if (this.rings.length >= RING_CAP) return;
    const base = (radius * 2) / 64;
    const spr = this.sparkPool.acquire();
    spr
      .setTexture(this.host.tex('ring'))
      .setPosition(x, y)
      .setDepth(3)
      .setRotation(0)
      .setVisible(true)
      .setActive(true)
      .setScale(base)
      .setAlpha(0.6)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.NORMAL);
    const rec = this.ringRecords.pop();
    if (rec) {
      rec.spr = spr;
      rec.life = RING_LIFE;
      rec.duration = RING_LIFE;
      rec.base = base;
      this.rings.push(rec);
    } else {
      this.rings.push({ spr, life: RING_LIFE, duration: RING_LIFE, base });
    }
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
    const rec = this.sparkRecords.pop();
    if (rec) {
      rec.spr = spr;
      rec.vx = Math.cos(a) * s;
      rec.vy = Math.sin(a) * s;
      rec.life = life;
      rec.maxLife = life;
      rec.size = scale;
      rec.spin = (Math.random() - 0.5) * 12;
      this.sparks.push(rec);
    } else {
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
    const rec = this.sparkRecords.pop();
    if (rec) {
      rec.spr = spr;
      rec.vx = 0;
      rec.vy = 0;
      rec.life = life;
      rec.maxLife = life;
      rec.size = scale;
      rec.spin = 0;
      this.sparks.push(rec);
    } else {
      this.sparks.push({ spr, vx: 0, vy: 0, life, maxLife: life, size: scale, spin: 0 });
    }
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
    const rec = this.sparkRecords.pop();
    if (rec) {
      rec.spr = spr;
      rec.vx = (Math.random() - 0.5) * 80;
      rec.vy = -(60 + Math.random() * 120);
      rec.life = life;
      rec.maxLife = life;
      rec.size = scale;
      rec.spin = (Math.random() - 0.5) * 6;
      this.sparks.push(rec);
    } else {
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
  }

  /** 飘字：伤害数字 / 拾取提示 / 连杀提示；槽位环形复用，不再查找旧记录 */
  text(x: number, y: number, msg: string, color: string, scale = 1): void {
    const slot = this.textSlots[this.textIdx++ % this.textSlots.length];
    const t = slot.t;
    slot.life = TEXT_LIFE;
    slot.vy = TEXT_RISE;
    if (t.text !== msg) t.setText(msg);
    t.setColor(this.host.textColor(color))
      .setPosition(x, y)
      .setVisible(true)
      .setAlpha(1)
      .setScale(scale);
  }

  /** 每帧推进飘字、冲击波与火花；lightning 等武器特效仍由场景自行维护 */
  update(dt: number): void {
    for (const slot of this.textSlots) {
      if (slot.life <= 0) continue;
      slot.life -= dt;
      slot.t.y += slot.vy * dt;
      slot.t.setAlpha(Math.max(0, slot.life / 0.35));
      if (slot.life <= 0) {
        slot.life = 0;
        slot.t.setVisible(false);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.sparkPool.release(r.spr);
        this.ringRecords.push(r);
        this.rings.splice(i, 1);
        continue;
      }
      const k = 1 - r.life / r.duration;
      r.spr.setScale(r.base * (1 + RING_GROW * k));
      r.spr.setAlpha(0.6 * (r.life / r.duration));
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
        this.sparkRecords.push(s);
        this.sparks.splice(i, 1);
      }
    }
  }

  /** 切换主题：回收现有火花与冲击波，并重设飘字描边 */
  clearSparks(): void {
    for (const s of this.sparks) this.sparkPool.release(s.spr);
    for (const s of this.sparks) this.sparkRecords.push(s);
    this.sparks.length = 0;
  }

  setTextStroke(stroke: string): void {
    for (const slot of this.textSlots) slot.t.setStroke(stroke, 3);
  }

  /** 切换飘字字体族（默认跟随主题，统一为界面用的像素字体） */
  setFontFamily(font?: string): void {
    for (const slot of this.textSlots) slot.t.setFontFamily(font ?? TEXT_FONT);
  }

  /**
   * 飘字纹理分辨率：世界坐标里的字号会被相机缩放与设备像素比一起放大，
   * 纹理按「缩放 × 像素比」生成，高 DPR 屏上数字才不会发虚。
   */
  setTextResolution(ratio: number): void {
    const next = Math.max(1, Math.min(3, ratio));
    for (const slot of this.textSlots) slot.t.setResolution(next);
  }

  /** 重开 / 重置：火花与冲击波回池、飘字隐藏 */
  clear(): void {
    this.clearSparks();
    for (const r of this.rings) this.sparkPool.release(r.spr);
    for (const r of this.rings) this.ringRecords.push(r);
    this.rings.length = 0;
    for (const slot of this.textSlots) {
      slot.life = 0;
      slot.t.setVisible(false);
    }
  }
}
