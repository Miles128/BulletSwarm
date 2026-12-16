import type Phaser from 'phaser';

/** 光环表现层依赖：主题贴图键与混合模式由场景注入，切换皮肤后整体刷新 */
export interface PlayerAuraHost {
  tex: (base: string) => string;
  blendMode: () => Phaser.BlendModes;
}

/** 光环最高档位：0 档为初始微光，之后每 3 级升一档 */
export const AURA_TIER_MAX = 4;
/** 每提升一档需要的等级跨度 */
const TIER_STEP = 3;
/** 环形光环的基础自转速度与每档增量（弧度 / 秒） */
const RING_SPIN_BASE = 0.55;
const RING_SPIN_PER_TIER = 0.22;
/** 升级脉冲的持续时间（秒） */
const SURGE_TIME = 0.6;
/** 环绕光点数量：与最高档位一致，第 N 档亮 N 颗 */
const DOT_COUNT = AURA_TIER_MAX;
/** 各档位色调：暖金起步，随等级转向青白，读起来像输出在逐级提升 */
const TIER_TINT = [0xffd166, 0xffb347, 0xffe9a8, 0x9fe8ff, 0xd8f6ff] as const;
/** 兜底色：色调表取不到时仍按暖金绘制 */
const FALLBACK_TINT = 0xffd166;

/** 等级 → 光环档位：1~3 级停留在 0 档，之后每 3 级升一档并封顶 */
export function auraTier(level: number): number {
  if (!Number.isFinite(level) || level < 4) return 0;
  return Math.min(AURA_TIER_MAX, Math.floor((level - 1) / TIER_STEP));
}

/**
 * 玩家光环：随等级提升档位的纯表现层。
 * 只读玩家坐标与等级，不参与伤害结算，也不改变碰撞体积；
 * 升级瞬间可由卡牌结算调用 celebrate() 触发一次放大脉冲。
 */
export class PlayerAura {
  private readonly glow: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Image;
  private readonly dots: Phaser.GameObjects.Image[] = [];
  /** 环形光环的累计角度：驱动自转与呼吸 */
  private angle = 0;
  /** 升级脉冲剩余时间（秒） */
  private surgeT = 0;
  /** 当前档位：变化时才重设色调，避免每帧写 tint */
  private tier = -1;
  private shown = false;

  constructor(
    scene: Phaser.Scene,
    private readonly host: PlayerAuraHost
  ) {
    // 光晕与环贴在玩家脚下（depth 9），环绕光点压在玩家之上（depth 11）
    this.glow = scene.add.image(0, 0, host.tex('dot')).setDepth(9).setVisible(false);
    this.ring = scene.add.image(0, 0, host.tex('ring')).setDepth(9).setVisible(false);
    for (let i = 0; i < DOT_COUNT; i++) {
      this.dots.push(scene.add.image(0, 0, host.tex('spark')).setDepth(11).setVisible(false));
    }
    this.applyBlend();
  }

  /** 升级脉冲：选卡结算的同一帧触发，光环短时放大变亮 */
  celebrate(): void {
    this.surgeT = SURGE_TIME;
  }

  /** 切换主题后刷新贴图与混合模式（贴图键带主题前缀） */
  applyTheme(): void {
    this.glow.setTexture(this.host.tex('dot'));
    this.ring.setTexture(this.host.tex('ring'));
    for (const d of this.dots) d.setTexture(this.host.tex('spark'));
    this.applyBlend();
  }

  /** 显隐：开局页、阵亡与退出到主菜单时收起，光点由 update 逐帧控制 */
  setVisible(visible: boolean): void {
    if (visible === this.shown) return;
    this.shown = visible;
    this.glow.setVisible(visible);
    this.ring.setVisible(visible);
    if (!visible) for (const d of this.dots) d.setVisible(false);
  }

  /** 每帧跟随玩家：档位变化时换色，脉冲与呼吸只改缩放 / 透明度 */
  update(dt: number, x: number, y: number, level: number): void {
    const tier = auraTier(level);
    if (tier !== this.tier) this.applyTier(tier);
    this.angle += (RING_SPIN_BASE + tier * RING_SPIN_PER_TIER) * dt;
    this.surgeT = Math.max(0, this.surgeT - dt);
    // 脉冲用平方曲线：开头最亮，随后快速回落
    const surge = this.surgeT / SURGE_TIME;
    const boost = surge * surge;
    const breathe = 0.5 + 0.5 * Math.sin(this.angle * 2.4);
    const grow = 1 + 0.35 * boost;

    this.setVisible(true);
    this.glow
      .setPosition(x, y)
      .setScale((1.7 + tier * 0.28) * grow)
      .setAlpha(0.1 + tier * 0.035 + 0.04 * breathe + 0.18 * boost);
    this.ring
      .setPosition(x, y)
      .setRotation(this.angle)
      .setScale((1.08 + tier * 0.16) * grow)
      .setAlpha(0.16 + tier * 0.05 + 0.14 * boost);

    const count = Math.min(this.dots.length, tier);
    const radius = 30 + tier * 7;
    for (let i = 0; i < this.dots.length; i++) {
      const dot = this.dots[i];
      if (i >= count) {
        if (dot.visible) dot.setVisible(false);
        continue;
      }
      // 光点沿环均匀分布，且比光环本身转得更快一点
      const a = this.angle * 1.7 + (i / count) * Math.PI * 2;
      dot
        .setVisible(true)
        .setPosition(x + Math.cos(a) * radius, y + Math.sin(a) * radius)
        .setScale(0.5 + tier * 0.06 + 0.2 * boost)
        .setAlpha(0.65 + 0.35 * boost);
    }
  }

  /** 档位落地：换色调并同步光点 / 光环的基础尺寸 */
  private applyTier(tier: number): void {
    this.tier = tier;
    const tint = TIER_TINT[tier] ?? FALLBACK_TINT;
    this.glow.setTint(tint);
    this.ring.setTint(tint);
    for (const d of this.dots) d.setTint(tint);
  }

  private applyBlend(): void {
    const blend = this.host.blendMode();
    this.glow.setBlendMode(blend);
    this.ring.setBlendMode(blend);
    for (const d of this.dots) d.setBlendMode(blend);
  }
}
