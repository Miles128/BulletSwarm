/** 敌人 / 精英词缀 / 威胁地形事件 / 事件节奏的类型与常量 */

/** 敌人种类：运行时数据校验与贴图键共用同一份来源，避免漂移 */
export const ENEMY_KINDS = [
  'slime',
  'runner',
  'tank',
  'bomber',
  'brute',
  'charger',
  'caster',
  'mortar',
  'pouncer',
  'thunder',
  'bulwark',
  'stalker',
  'flame',
  'treasure',
  'boss',
] as const;

export type EnemyKindId = (typeof ENEMY_KINDS)[number];

/** 运行时怪种：数据怪种 + 精英变体（精英沿用同一套行为，仅数值与贴图不同） */
export type EnemyKind = EnemyKindId | 'elite';

/** 精英词缀：爆裂 / 分裂 / 迅捷。数据校验与运行时染色共用同一份来源 */
export const AFFIX_IDS = ['blast', 'split', 'swift'] as const;

export type AffixId = (typeof AFFIX_IDS)[number];

/** 精英词缀参数：未使用的字段填 0，由 config 统一校验 */
export interface AffixDef {
  id: AffixId;
  name: string;
  /** 横幅说明 */
  desc: string;
  /** 本体与血条染色 */
  color: number;
  /** 爆裂：死亡延迟（秒）、半径与伤害倍率（相对接触伤害） */
  blastDelay: number;
  blastRadius: number;
  blastDmgMul: number;
  /** 分裂：数量与生命比例（相对精英最大生命） */
  splitCount: number;
  splitHpMul: number;
  /** 迅捷：移速倍率与周期短冲 */
  speedMul: number;
  dashCd: number;
  dashWindup: number;
  dashTime: number;
  dashMul: number;
}

/** 威胁特殊事件的地形形态：地火喷口、落雷、熔岩火墙、毒雾、滚石、陨石雨 */
export const THREAT_EVENT_PATTERNS = [
  'flame_vent',
  'lightning',
  'lava_wall',
  'poison_fog',
  'boulder',
  'meteor_rain',
] as const;

export type ThreatEventPattern = (typeof THREAT_EVENT_PATTERNS)[number];

/** 所有特殊事件共用的展示、解锁与调度字段 */
interface ThreatEventBase {
  id: string;
  label: string;
  sub: string;
  icon: string;
  /** 预警与地形配色（0xRRGGBB） */
  color: number;
  /** 解锁所需跨局威胁等级 */
  unlockThreat: number;
  /** 历史权重字段：同池抽取已改为等概率，保留以兼容数据校验 */
  weight: number;
  /** 触发后的独立冷却（秒） */
  cooldown: number;
}

/** 地火喷口：围绕玩家生成短火柱，预警后持续跳伤 */
export interface FlameVentParams {
  count: number;
  length: number;
  width: number;
  warn: number;
  duration: number;
  tickDmg: number;
  tickInterval: number;
}

/** 落雷：分波次在玩家周围落下雷圈，每圈单次结算 */
export interface LightningParams {
  /** 波次数量 */
  waves: number;
  /** 每波落雷数量 */
  count: number;
  radius: number;
  /** 单圈预警时长 */
  warn: number;
  /** 波次间隔 */
  interval: number;
  tickDmg: number;
}

export interface FlameVentDef extends ThreatEventBase {
  pattern: 'flame_vent';
  params: FlameVentParams;
}

export interface LightningDef extends ThreatEventBase {
  pattern: 'lightning';
  params: LightningParams;
}

/** 熔岩火墙：横贯战场的长条危险区，持续跳伤 */
export interface LavaWallParams {
  length: number;
  width: number;
  /** 激活期间墙体最大宽度：随时间扩张，逼迫持续移位 */
  widthMax: number;
  warn: number;
  duration: number;
  tickDmg: number;
  tickInterval: number;
  /** 激活期间沿墙体法线的漂移速度（像素/秒），0 表示原地不动 */
  drift: number;
  /** 墙体段数：多段短墙散开在玩家周围 */
  count: number;
}

export interface LavaWallDef extends ThreatEventBase {
  pattern: 'lava_wall';
  params: LavaWallParams;
}

/** 毒雾：围绕玩家生成的圆形雾区，预警后持续跳伤 */
export interface PoisonFogParams {
  count: number;
  radius: number;
  /** 激活结束时的最大半径：雾区随持续时间线性扩张 */
  radiusMax: number;
  warn: number;
  duration: number;
  tickDmg: number;
  tickInterval: number;
}

export interface PoisonFogDef extends ThreatEventBase {
  pattern: 'poison_fog';
  params: PoisonFogParams;
}

/** 滚石：从屏幕外逼近玩家，预警路径后直线滚动碾过 */
export interface BoulderParams {
  count: number;
  radius: number;
  /** 滚动速度（像素 / 秒） */
  speed: number;
  warn: number;
  tickDmg: number;
  tickInterval: number;
}

export interface BoulderDef extends ThreatEventBase {
  pattern: 'boulder';
  params: BoulderParams;
}

/** 陨石雨：分波落下，每波以玩家当前位置重新取点 */
export interface MeteorRainParams {
  /** 波数与每波落点数量 */
  waves: number;
  count: number;
  radius: number;
  warn: number;
  /** 波与波之间的间隔（秒） */
  waveGap: number;
  /** 单颗陨石的一次性伤害 */
  tickDmg: number;
}

export interface MeteorRainDef extends ThreatEventBase {
  pattern: 'meteor_rain';
  params: MeteorRainParams;
}

/** 威胁等级解锁的特殊事件：数据驱动，解锁、权重、冷却与地形参数全在 JSON */
export type ThreatEventDef =
  | FlameVentDef
  | LightningDef
  | LavaWallDef
  | PoisonFogDef
  | BoulderDef
  | MeteorRainDef;

/** 冲锋怪行为参数 */
export interface ChargeConfig {
  /** 两次冲锋的间隔（秒） */
  cd: number;
  /** 冲锋前的蓄力预警（秒），期间不移动 */
  windup: number;
  /** 冲锋持续时间（秒） */
  duration: number;
  /** 冲锋时的速度倍率 */
  speedMul: number;
  /** 进入该距离才会开始蓄力 */
  minRange: number;
}

/** 投弹兽的抛射参数：蓄力结束后锁定落点，延时落地爆炸 */
export interface LobConfig {
  /** 炸弹从出手到落地的飞行时间（秒），也是地面预警圈的存在时长 */
  flight: number;
  /** 落地爆炸半径 */
  blastRadius: number;
  /** 落点预判系数：按玩家当前速度 × 飞行时间 × lead 取提前量，0 表示不预判 */
  lead: number;
}

/** 裂空跃蛛：蓄力后瞬移到玩家附近，再沿锁定方向扑击 */
export interface PounceConfig {
  /** 两次扑击的间隔（秒） */
  cd: number;
  /** 瞬移前的蓄力预警（秒），期间不移动 */
  windup: number;
  /** 进入该距离才会开始蓄力 */
  range: number;
  /** 瞬移后与玩家的距离 */
  distance: number;
  /** 扑击持续秒数 */
  duration: number;
  /** 扑击时的速度倍率 */
  speedMul: number;
  /** 扑击结束后的硬直（秒） */
  recover: number;
}

/** 雷电兽：进入射程后直接瞬发雷击，没有可躲的弹体 */
export interface ZapConfig {
  /** 保持距离的下限与上限 */
  keepMin: number;
  keepMax: number;
  /** 雷击触发距离 */
  range: number;
  /** 首次进圈时的蓄力预警（秒） */
  warn: number;
  /** 两次雷击的间隔（秒） */
  cd: number;
}

/** 盾牌兽：没有前摇的高血量冲锋，冲锋中缓慢追踪玩家 */
export interface BulwarkConfig {
  /** 两次冲锋的间隔（秒） */
  cd: number;
  /** 进入该距离才会发起冲锋 */
  range: number;
  /** 冲锋持续秒数 */
  duration: number;
  /** 冲锋时的速度倍率 */
  speedMul: number;
  /** 冲锋中的转向角速度（弧度/秒） */
  turn: number;
  /** 冲锋撞击伤害 */
  chargeDmg: number;
  /** 冲锋结束后的硬直（秒） */
  recover: number;
}

/** 追击兽：远远追着的时间越久越快，贴身撞到玩家后重置 */
export interface HuntConfig {
  /** 每秒提速比例 */
  speedGain: number;
  /** 提速上限 */
  speedMax: number;
}

/** 火焰兽：贴身火环持续烫伤，脚下周期性留下熔渣 */
export interface FlameAuraConfig {
  /** 火环半径 */
  radius: number;
  tickDmg: number;
  tickInterval: number;
  /** 熔渣生成间隔（秒） */
  slagCd: number;
  /** 熔渣落地预警（秒） */
  slagWarn: number;
  /** 熔渣激活后的持续时间（秒） */
  slagLife: number;
  slagRadius: number;
  slagDmg: number;
  slagTickInterval: number;
  /** 同屏熔渣上限 */
  slagMax: number;
  /** 熔渣配色（0xRRGGBB） */
  slagColor: number;
}

/** 远程怪行为参数 */
export interface RangedConfig {
  /** 保持距离的下限：更近则后退 */
  keepMin: number;
  /** 保持距离的上限：更远则靠近 */
  keepMax: number;
  /** 开火距离 */
  fireRange: number;
  /** 两次攻击的间隔（秒） */
  cd: number;
  /** 蓄力时间（秒），期间不移动 */
  windup: number;
  projSpeed: number;
  projDmg: number;
  projRadius: number;
  /** 同屏该怪种上限 */
  maxCasters: number;
  /** 抛射落点型远程（投弹兽）：不发射直线弹，而是延时爆炸的地面落点 */
  lob?: LobConfig;
}

export interface EnemyDef {
  id: EnemyKindId;
  name: string;
  hp: number;
  /** 由 JSON 的 speedMul × BASE_SPEED 推导，改玩家基础移速时全怪同比缩放 */
  speed: number;
  dmg: number;
  radius: number;
  xp: number;
  coins: number;
  /** 仅远程怪拥有 */
  ranged?: RangedConfig;
  /** 仅冲锋怪拥有 */
  charge?: ChargeConfig;
  /** 仅裂空跃蛛拥有 */
  pounce?: PounceConfig;
  /** 仅雷电兽拥有 */
  zap?: ZapConfig;
  /** 仅盾牌兽拥有 */
  bulwark?: BulwarkConfig;
  /** 仅追击兽拥有 */
  hunt?: HuntConfig;
  /** 仅火焰兽拥有 */
  aura?: FlameAuraConfig;
  /** 跨局威胁等级达到该值才会进入刷怪池，省略表示不限制 */
  minThreat?: number;
  /** 同屏上限，省略表示不限 */
  maxOnScreen?: number;
  /** 进入常规刷怪池的时间点（秒）；省略表示不参与常规刷怪（宝箱虫 / 首领） */
  unlockAt?: number;
  /** 常规刷怪的相对权重；数组顺序决定威胁权重偏移的序号 */
  weight?: number;
}

/** 周期事件类型：解锁顺序由 rules 的 eventPool 维护 */
export type EventKindId = 'surround' | 'treasure' | 'elite' | 'supply';

/** 事件横幅文案与配色：预警卡片、落点标记与横幅共用同一份来源 */
export interface EventBannerDef {
  title: string;
  sub: string;
  color: number;
}

/** 多精英事件参数：数量随时间的成长与威胁加成 */
export interface EliteEventConfig {
  base: number;
  max: number;
  growPeriod: number;
  threatRate: number;
  maxThreat: number;
  guaranteed: number;
  guaranteedLate: number;
  guaranteedLateAt: number;
}

/** 合围兵种构成：冲锋兽混入的时间窗口与占比上限 */
export interface SurroundConfig {
  chargerStartAt: number;
  chargerFullAt: number;
  chargerMaxRatio: number;
}

/** 事件节奏与规模（events.json）：普通事件 / 多精英 / 合围共用 */
export interface EventTuning {
  /** 事件预警时长（秒） */
  warn: number;
  /** 事件间隔：每次触发后随机等待 min ~ min + range 秒 */
  gapMin: number;
  gapRange: number;
  /** 事件怪随时间的成长周期与威胁数量加成 */
  countPeriod: number;
  hpPeriod: number;
  dmgPeriod: number;
  threatCount: number;
  elite: EliteEventConfig;
  surround: SurroundConfig;
}
