/**
 * 武器表现配色表：命中色、进化强调色与拖尾取色的唯一来源。
 * 命中 / 弹体 / 拖尾同源，不随主题随机色板变化；
 * 统一取中高饱和色，保证在浅色（糖果 / 贴纸）与深色（霓虹 / 像素）主题下都能看清。
 *
 * 分色原则：同一时间可能同时开火，命中色按色相分家，避免「满屏都是橙」——
 * 物理投射物走暖色阶（火红 → 珊瑚 → 琥珀 → 金），能量武器走冷色阶（紫 / 冰白 / 翠绿），
 * 重弩压钢青、导弹压玫瑰红，与暖色投射物一眼分开。
 */

/** 进化后的强调色：无人机弹体与拖尾改为金色 */
export const EVO_GOLD = 0xffd166;

/** 被冰霜减速的敌人整体压成冰蓝，让冰冻状态在怪群里一眼可读 */
export const SLOW_TINT = 0x9fd8ff;

/** 每把武器的固定命中色 */
export const WEAPON_HIT_COLOR: Readonly<Record<string, number>> = {
  /** 飞刀：金黄 */
  dagger: 0xffd257,
  /** 散射飞镖：珊瑚橙 */
  spread: 0xff7a3c,
  /** 火球：火红 */
  fireball: 0xff3d1a,
  /** 连锁闪电：紫电 */
  chain: 0x9d5cff,
  /** 冰霜新星：冰白蓝，与青绿的漩涡拉开 */
  frost: 0x9fe3ff,
  /** 回旋镖：黄绿 */
  boomerang: 0x9ee62a,
  /** 环形刀刃：青碧（贴身环状，靠位置区分） */
  orbit: 0x2ee6c8,
  /** 地雷：琥珀 */
  mine: 0xffab24,
  /** 随身无人机：天蓝 */
  drone: 0x2f9fff,
  /** 追踪导弹：玫瑰红，与地雷 / 火球的橙红分开 */
  missile: 0xff5470,
  /** 绞肉漩涡：青绿 */
  vortex: 0x2ee6c8,
  /** 破城重弩：钢青，命中即「重甲被凿穿」的冷硬感 */
  ballista: 0x9fb8d0,
  /** 机关枪：枪口金橙，速射曳光弹 */
  machinegun: 0xffb43c,
};

/** 每把武器进化后的强调色：命中特效、拖尾与弹体贴图统一换色 */
export const WEAPON_EVO_COLOR: Readonly<Record<string, number>> = {
  dagger: 0x8cf0ff,
  spread: EVO_GOLD,
  orbit: 0xff7ae0,
  chain: 0x5cf2ff,
  fireball: 0xff2f6d,
  frost: 0xd8f6ff,
  boomerang: 0xe8ff5c,
  mine: 0xff5c8a,
  drone: EVO_GOLD,
  missile: 0xff9ec4,
  vortex: 0xd6fff4,
  ballista: 0xfff3c4,
  machinegun: 0xfff0a0,
};
