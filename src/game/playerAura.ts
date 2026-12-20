import type Phaser from 'phaser';

/** 光环表现层依赖：主题贴图键与混合模式由场景注入，切换皮肤后整体刷新 */
export interface PlayerAuraHost {
  tex: (base: string) => string;
  blendMode: () => Phaser.BlendModes;
}

/** 玩家形态最高档：0 档为初始形态，之后按等级节点逐档进化 */
export const AURA_TIER_MAX = 5;
/** 超限层上限：17 级以后每 3 级叠一层，封顶后仍保留色调呼吸 */
export const OVER_TIER_MAX = 4;
/** 各形态名称：跨档时由场景飘字提示 */
export const PLAYER_FORM_NAMES = ['初生', '星纹', '翼刃', '战冠', '辉环', '超限'] as const;
/** 各形态贴图基名：0 档沿用开始页 / 演示层共用的 player */
const FORM_TEX_BASES = ['player', 'player_1', 'player_2', 'player_3', 'player_4', 'player_5'] as const;
/** 形态门槛等级：与档位下标一一对应（1~3 级 0 档，13~16 级 4 档，17 级起 5 档） */
const FORM_LEVELS = [1, 4, 7, 10, 13, 17] as const;
/** 各档基础光点数量：超限层再逐层追加，共用 DOT_COUNT 上限 */
const TIER_DOTS = [0, 1, 2, 3, 4, 6] as const;
/** 环绕光点最大数量 */
const DOT_COUNT = 8;
/** 环形光环基础自转速度与每档增量（弧度 / 秒） */
const RING_SPIN_BASE = 0.55;
const RING_SPIN_PER_TIER = 0.2;
/** 升级脉冲的持续时间（秒） */
const SURGE_TIME = 0.6;
/** 各档位色调：暖金起步，随等级转向青白；超限后与暖金呼吸混合 */
export const TIER_TINT = [0xffd166, 0xffb347, 0xffe9a8, 0x9fe8ff, 0xd8f6ff, 0xf2fdff] as const;
/** 超限阶段的呼吸混色 */
export const OVER_TINT = 0xffe9a8;
/** 兜底色：色调表取不到时仍按暖金绘制 */
const FALLBACK_TINT = 0xffd166;

/** 等级 → 形态档位：1~3 级停留 0 档，4 / 7 / 10 / 13 / 17 级依次跨档并封顶 */
export function playerFormTier(level: number): number {
  if (!Number.isFinite(level) || level < 1) return 0;
  let tier = 0;
  for (let i = 1; i < FORM_LEVELS.length; i++) {
    if (level >= FORM_LEVELS[i]) tier = i;
  }
  return tier;
}

/** 兼容旧调用名：光环档位与玩家形态共用同一套等级映射 */
export function auraTier(level: number): number {
  return playerFormTier(level);
}

/** 17 级后的超限层数：每 3 级叠一层，封顶后由光环色调呼吸继续变化 */
export function overTier(level: number): number {
  if (!Number.isFinite(level) || level < 17) return 0;
  return Math.min(OVER_TIER_MAX, Math.floor((level - 17) / 3));
}

/** 形态贴图基名：BootScene 按主题前缀生成，场景用 tex(base) 取完整键 */
export function playerFormTexBase(level: number): string {
  return FORM_TEX_BASES[playerFormTier(level)] ?? 'player';
}

/** 当前档位应显示的光点数：高阶给基础数量，超限层逐层追加并封顶 */
export function formDotCount(tier: number, over = 0): number {
  const base = TIER_DOTS[Math.max(0, Math.min(AURA_TIER_MAX, tier))] ?? 0;
  return Math.min(DOT_COUNT, base + Math.max(0, Math.min(OVER_TIER_MAX, over)));
}

/** 两色整数插值：超限后的色调呼吸直接算整数色，不构造颜色对象 */
function blendTint(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  return (
    (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k)
  );
}

/**
 * 玩家光环：随等级提升档位的纯表现层。
 * 只读玩家坐标与等级，不参与伤害结算，也不改变碰撞体积；
 * 升级瞬间可由卡牌结算调用 celebrate() 触发一次放大脉冲。
 */
export class PlayerAura {
  private readonly glow: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Image;
  /** 高阶反向旋转的分段光环：3 档起显示 */
  private readonly halo: Phaser.GameObjects.Image;
  private readonly dots: Phaser.GameObjects.Image[] = [];
  /** 环形光环的累计角度：驱动自转与呼吸 */
  private angle = 0;
  /** 升级脉冲剩余时间（秒） */
  private surgeT = 0;
  /** 当前档位与超限层数：变化时才重设色调，避免每帧写 tint */
  private tier = -1;
  private over = -1;
  private baseTint = FALLBACK_TINT;
  private shown = false;

  constructor(
    scene: Phaser.Scene,
    private readonly host: PlayerAuraHost
  ) {
    // 光晕、环与高阶分段环贴在玩家脚下（depth 9），环绕光点压在玩家之上（depth 11）
    this.glow = scene.add.image(0, 0, host.tex('dot')).setDepth(9).setVisible(false);
    this.ring = scene.add.image(0, 0, host.tex('ring')).setDepth(9).setVisible(false);
    this.halo = scene.add.image(0, 0, host.tex('halo')).setDepth(9).setVisible(false);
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
    this.halo.setTexture(this.host.tex('halo'));
    for (const d of this.dots) d.setTexture(this.host.tex('spark'));
    this.applyBlend();
  }

  /** 显隐：开局页、阵亡与退出到主菜单时收起，光点由 update 逐帧控制 */
  setVisible(visible: boolean): void {
    if (visible === this.shown) return;
    this.shown = visible;
    this.glow.setVisible(visible);
    this.ring.setVisible(visible);
    this.halo.setVisible(visible);
    if (!visible) for (const d of this.dots) d.setVisible(false);
  }

  /** 每帧跟随玩家：档位变化时换色，脉冲与呼吸只改缩放 / 透明度 */
  update(dt: number, x: number, y: number, level: number): void {
    const tier = playerFormTier(level);
    const over = overTier(level);
    if (tier !== this.tier || over !== this.over) this.applyTier(tier, over);
    this.angle += (RING_SPIN_BASE + tier * RING_SPIN_PER_TIER + over * 0.08) * dt;
    this.surgeT = Math.max(0, this.surgeT - dt);
    // 脉冲用平方曲线：开头最亮，随后快速回落
    const surge = this.surgeT / SURGE_TIME;
    const boost = surge * surge;
    const breathe = 0.5 + 0.5 * Math.sin(this.angle * 2.4);
    const grow = 1 + 0.35 * boost + over * 0.03;

    // 超限层用冷白 / 暖金呼吸：封顶后仍有持续变化
    if (tier === AURA_TIER_MAX && over > 0) {
      const mix = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(this.angle * 1.5));
      this.applyTint(blendTint(this.baseTint, OVER_TINT, mix));
    }

    this.setVisible(true);
    this.glow
      .setPosition(x, y)
      .setScale((1.7 + tier * 0.3 + over * 0.05) * grow)
      .setAlpha(Math.min(0.85, 0.1 + tier * 0.06 + over * 0.015 + 0.04 * breathe + 0.18 * boost));
    this.ring
      .setPosition(x, y)
      .setRotation(this.angle)
      .setScale((1.08 + tier * 0.17 + over * 0.03) * grow)
      .setAlpha(Math.min(0.88, 0.16 + tier * 0.06 + 0.14 * boost));
    this.halo
      .setVisible(tier >= 3)
      .setPosition(x, y)
      .setRotation(-this.angle * 0.8)
      .setScale((1.16 + tier * 0.14 + over * 0.03) * grow)
      .setAlpha(tier >= 3 ? Math.min(0.8, 0.12 + tier * 0.045 + 0.12 * boost) : 0);

    const count = formDotCount(tier, over);
    const radius = 30 + tier * 6.5 + over * 2;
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
        .setScale(0.5 + tier * 0.055 + over * 0.03 + 0.2 * boost)
        .setAlpha(Math.min(1, 0.65 + 0.35 * boost));
    }
  }

  /** 档位落地：换色调（含超限层变化），基础尺寸由 update 按档位计算 */
  private applyTier(tier: number, over: number): void {
    this.tier = tier;
    this.over = over;
    this.baseTint = TIER_TINT[tier] ?? FALLBACK_TINT;
    this.applyTint(this.baseTint);
  }

  private applyTint(tint: number): void {
    this.glow.setTint(tint);
    this.ring.setTint(tint);
    this.halo.setTint(tint);
    for (const d of this.dots) d.setTint(tint);
  }

  private applyBlend(): void {
    const blend = this.host.blendMode();
    this.glow.setBlendMode(blend);
    this.ring.setBlendMode(blend);
    this.halo.setBlendMode(blend);
    for (const d of this.dots) d.setBlendMode(blend);
  }
}
