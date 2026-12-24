import type Phaser from 'phaser';
import type { PickupKind } from './drops';
import type { EventKindId } from './rules';
import type { AffixId, EnemyKind, EvolutionEffects, WeaponDef, WeaponLevel } from './types';

/** 合围事件怪专用：朝玩家合拢时保留缺口方向的通道不被合死 */
export interface SurroundGapTag {
  /** 缺口方向单位向量（从玩家指向缺口） */
  ux: number;
  uy: number;
  /** 走廊半宽（含自身半径，像素） */
  halfWidth: number;
  /** 该敌人位于走廊哪一侧：+1 / -1 */
  side: number;
}

export interface Enemy {
  spr: Phaser.GameObjects.Image;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  /** 事件波次附加的伤害加成（普通刷怪为 0） */
  dmgBonus: number;
  radius: number;
  kind: EnemyKind;
  xp: number;
  coins: number;
  slowUntil: number;
  slowMul: number;
  flashUntil: number;
  /** 环形刀刃：上一次被刀锋扫到的帧序号，用于区分连续接触与新一次扫击 */
  orbitTouchFrame: number;
  /** Boss 专用：砸地计时 */
  slamT: number;
  chargeT: number;
  charging: boolean;
  /** 冲锋兽：冲锋锁定的方向（弧度） */
  chargeDir: number;
  /** 法师兽：攻击冷却、蓄力剩余时间与横移方向 */
  castT: number;
  windupT: number;
  strafeDir: number;
  /** Boss 技能状态机：当前技能、剩余时间、冷却与冲锋锁定方向 */
  bossSkill: number;
  bossSkillT: number;
  bossCd: number;
  bossDashDir: number;
  /** Boss 狂怒阶段（0 起步，血量阈值触发后 +1）与贴身伤害间隔 */
  phase: number;
  /** Boss 存活时间（秒）与狂暴档位，用于反风筝提速 */
  aliveT: number;
  /** Boss 普通远程攻击的发射倒计时（秒） */
  bossAtkT: number;
  /** 冲锋剩余可二段次数与当前冲锋伤害倍率 */
  chargeChain: number;
  chargePower: number;
  contactCd: number;
  /** 玩家自带烫伤：下一次结算的倒计时（秒），离开贴身范围后清零 */
  burnT: number;
  /** 扑击 / 冲锋结束后的硬直剩余时间（秒） */
  recoverT: number;
  /** 追击兽：持续贴身追击累计时间（秒），用于逐秒提速 */
  huntT: number;
  /** 火焰兽：贴身火环的跳伤计时（秒） */
  auraT: number;
  /** 精英词缀：白板精英为 undefined */
  affix?: AffixId;
  /** 限时追猎目标：跳过常规追击 AI，移动由场地玩法接管，逃跑时不触发击杀结算 */
  hunted?: boolean;
  /** Boss 序号（1 起，非 Boss 为 0）：第 2、3 只才使用陨石雨 / 旋光扫射 */
  bossNo: number;
  /** 旋光扫射：起始角、旋转方向与玩家独立命中冷却 */
  sweepAngle: number;
  sweepDir: number;
  sweepHitCd: number;
  /** 两个大招的互斥锁：>0 时不抽陨石雨 / 旋光扫射 */
  bigLockT: number;
  /** 冲刺拖尾发射间隔计时（迅捷词缀） */
  trailT: number;
  /** 双生幻影：幻影位置、剩余时间、攻击计时、接触冷却与是否换位 */
  twinX: number;
  twinY: number;
  twinT: number;
  twinAtkT: number;
  twinContactCd: number;
  twinSwitch: boolean;
  /** 双生幻影的贴图（跟随幻影位置移动，结束时回池） */
  twinSpr?: Phaser.GameObjects.Image;
  /** 幻影合击：前摇锁定的幻影坐标，释放时从这些点齐射 */
  phantomPts: Array<{ x: number; y: number }>;
  /** 破甲减益：受到伤害的倍率（1 表示无减益）与到期毫秒时间戳 */
  vulnMul: number;
  vulnUntil: number;
  /** 合围事件怪：缺口通道标签，越过玩家后清除恢复普通追击 */
  surroundGap?: SurroundGapTag;
}

/** 敌方弹体：缓慢直线飞行，命中玩家或超时后回收 */
export interface EnemyProj {
  spr: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  radius: number;
  life: number;
  /** 首领弹体：时滞大招只吃一半减速 */
  boss: boolean;
  /** 追踪弹：每帧朝玩家转向，turn 为最大转向角速度（弧度 / 秒） */
  homing?: boolean;
  turn?: number;
}

/** 地面延迟危险区：Boss 裂隙 / 陨石 / 精英爆裂 / 地火喷口共用 */
export interface BossHazard {
  x: number;
  y: number;
  t: number;
  dmg: number;
  radius: number;
  /** 从出现到引爆的总时长，用来画收缩圈 */
  delay: number;
  /** 落点与爆炸配色：裂隙红、陨石橙、爆裂跟词缀色 */
  color: number;
  /** 陨石会额外画一条从天而降的拖尾 */
  meteor?: boolean;
  /** 危险区形态：省略时按一次性爆炸处理 */
  kind?: 'blast' | 'flame' | 'lava' | 'poison' | 'boulder';
  /** 地火喷口：火柱方向（生成时锁定）、长度与宽度 */
  angle?: number;
  length?: number;
  width?: number;
  /** 熔岩火墙：初始宽度与激活结束时扩张到的最大宽度 */
  widthStart?: number;
  widthMax?: number;
  /** 地火喷口 / 毒雾：持续阶段时长、跳伤计时与间隔 */
  duration?: number;
  tickT?: number;
  tickInterval?: number;
  /** 地火喷口是否已经进入喷火阶段（只播一次点火特效） */
  fired?: boolean;
  /** 地火喷口：预警时锁定的起始角，以及整次事件统一的转向（+1 / -1） */
  baseAngle?: number;
  dir?: number;
  /** 熔岩火墙：激活期间沿法线的漂移速度（带方向，负值反向） */
  drift?: number;
  /** 毒雾：起始半径与激活结束时的最大半径 */
  radiusStart?: number;
  radiusMax?: number;
  /** 滚石：滚动速度、预警剩余时间与自转角度 */
  vx?: number;
  vy?: number;
  warnT?: number;
  spin?: number;
  /** 火焰兽熔渣：复用圆形持续危险区，单独计数以限制同屏数量 */
  slag?: boolean;
}

/** 事件预警落点：地火喷口额外记录锁定的火柱方向与转向 */
export interface EventMark {
  x: number;
  y: number;
  angle?: number;
  dir?: number;
}

/** 合围预警参数：缺口位置、方圆混合度与缺口宽度，预警与刷怪共用 */
export interface PendingSurround {
  /** 缺口在轮廓周长上的归一化位置（0=正上方，顺时针） */
  gapT: number;
  /** 0=方形，1=圆形，中间值为随机混合的圆角形 */
  roundness: number;
  gapWidth: number;
}

/** 事件预警：先显示 2.2 秒提示与落点，再真正刷怪 */
export interface PendingEvent {
  kind: EventKindId;
  t: number;
  marks: EventMark[];
  surround?: PendingSurround;
}

export interface Proj {
  spr: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  pierce: number;
  radius: number;
  life: number;
  aoe: number;
  hit: Set<Enemy>;
  trailT: number;
  color: number;
  boomerang: boolean;
  maxLife: number;
  spin: number;
  /** 定点延迟弹体：只在引信结束时爆炸，不因接触敌人提前引爆 */
  timed?: boolean;
  /** 落点弹体：只按飞行时间在目标落点爆炸，不在途中接触引爆 */
  ground?: boolean;
  /** 追踪弹：每帧朝目标转向，turn 为最大转向角速度（弧度/秒） */
  homing?: boolean;
  turn?: number;
  target?: Enemy;
  /** 飞刀全穿透：沿直线打满射程，不再被任何目标消耗 */
  pierceAll?: boolean;
  /** 追踪导弹：首个目标伤害倍率与是否已消耗 */
  firstHitMul?: number;
  firstHitUsed?: boolean;
  /** 飞刀链杀：击杀后还能追向下一个目标的次数 */
  chainKill?: number;
  /** 追踪导弹：飞行蓄势计时与层数上限（未进化每 0.25 秒 +1 层） */
  chargeT?: number;
  chargeMax?: number;
  /** 追踪导弹：过载命中即满层（仅进化后开启） */
  chargeInstant?: boolean;
  /** 追踪导弹：命中后还能转向下一个目标的次数 */
  retarget?: number;
  /** 回旋镖：折返段伤害加成比例 */
  returnBonus?: number;
  /** 回旋镖：接住时剩余冷却倍率 */
  catchCd?: number;
  /** 回旋镖是否已经折返（折返段清空命中表，可再打一次） */
  returned?: boolean;
  /** 地雷：连锁引爆判定半径倍率 */
  chainMul?: number;
  /** 伤害归属：命中造成的伤害计入发射这枚弹体的武器 */
  owner?: WeaponState;
  /** 伤害特效强度系数（随伤害增大，用于拖尾与飞行粒子的尺寸） */
  fxK?: number;
  /** 飞行粒子的发射倒计时（秒） */
  glowT?: number;
  /** 基础贴图名（不含主题前缀），切换皮肤时用来重建 */
  baseTex: string;
  /** 进化无人机：拖尾加倍、额外撒金色星火，让金色尾迹更醒目 */
  evoTrail?: boolean;
  /** 破城重弩：命中后施加的破甲比例（0.2 = 受到伤害 +20%）与持续秒数 */
  vuln?: number;
  vulnDur?: number;
}

/** 绞肉漩涡：持续时间内牵引并周期性绞杀范围内的敌人 */
export interface VortexZone {
  x: number;
  y: number;
  r: number;
  /** 剩余持续时间（秒） */
  t: number;
  dur: number;
  /** 两次伤害结算的间隔与倒计时（秒） */
  tick: number;
  tickT: number;
  dmg: number;
  /** 牵引速度（像素 / 秒） */
  pull: number;
  /** 结束坍缩补的伤害比例（0 表示不坍缩） */
  collapse: number;
  /** 奇点进化：绘制为暗核吸积盘，与基础漩涡区分 */
  singular: boolean;
  owner?: WeaponState;
  /** 螺旋绘制相位（弧度） */
  spin: number;
}

/** 金币掉落：与经验合并成同一件物品，拾取时同时结算金币与经验 */
export interface CoinDrop {
  spr: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  /** 附带经验（普通怪的全部经验都挂在这枚金币上） */
  xp: number;
  /** 基础缩放，翻转动画在此基础上做压扁 */
  size: number;
  t: number;
}

/** 怪物宝物：回血 / 属性宝石 / 额外金币 / 抽奖宝箱 / 额外抽卡机会 */
export interface Pickup {
  spr: Phaser.GameObjects.Image;
  kind: PickupKind;
  /** 额外金币的进账面额（其余类型为 0） */
  value: number;
  /** 贴图显示倍率，首领奖励放大以便区分 */
  scale: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  /** 首领掉落的抽卡券：开出四选一时稀有卡概率翻倍 */
  bossReward?: boolean;
}

export interface Spark {
  spr: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  spin: number;
}

/** 无人机漂移状态：在玩家附近随机游走，不走远也不旋转 */
export interface DroneDrift {
  x: number;
  y: number;
  tx: number;
  ty: number;
  /** 下一次换目标点的倒计时（秒） */
  t: number;
  /** 已初始化过位置 */
  ready: boolean;
}

export interface WeaponState {
  def: WeaponDef;
  /** 三条升级轨各自已投入的等级数，顺序与 def.tracks 一致 */
  trackLv: number[];
  /** trackLv 与进化效果结算后的当前数值 */
  cur: WeaponLevel;
  timer: number;
  angle: number;
  blades: Phaser.GameObjects.Image[];
  /** 无人机漂移点位（仅 drone 使用，与 blades 一一对应） */
  drift?: DroneDrift[];
  /** 进化后的额外增益 */
  evo?: EvolutionEffects;
  evoName?: string;
  /** 本局该武器造成的总伤害（暴击与全部倍率结算后的实际值） */
  dealt: number;
  /** 本局持有时间（秒）：从获得武器开始累计，用于计算 DPS */
  time: number;
  /** 机关枪：距离下一发 360° 全向索敌弹还差几发（undefined 表示尚未初始化） */
  omniIn?: number;
}
