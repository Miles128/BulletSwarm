/** 随机地形系统的类型：阻挡岩柱、滚石与机关陷阱 */

/** 随机地形形态：岩柱阻挡 / 缓行石墙 / 随机滚石 / 地刺机关 */
export const TERRAIN_FEATURE_KINDS = ['pillar', 'wall', 'roller', 'spike'] as const;

export type TerrainFeatureKind = (typeof TERRAIN_FEATURE_KINDS)[number];

/** 所有随机地形共用的展示、解锁与威胁成长字段 */
interface TerrainFeatureBase {
  id: string;
  name: string;
  /** 首次出现时的横幅说明 */
  sub: string;
  icon: string;
  color: number;
  /** 解锁所需跨局威胁等级 */
  unlockThreat: number;
  /** 开局后首次出现的延迟（秒） */
  firstAt: number;
  /** 同种地形再次出现的冷却间隔（秒）；每高 1 级威胁缩短 intervalStep，最低 intervalMin */
  interval: number;
  intervalStep: number;
  intervalMin: number;
  /** 每波数量：基础值 + 每级 countStep，上限 countMax */
  count: number;
  countStep: number;
  countMax: number;
  /** 半径：基础值 + 每级 radiusStep，上限 radiusMax */
  radius: number;
  radiusStep: number;
  radiusMax: number;
}

/** 阻挡岩柱：在玩家周围生成不可穿越的岩柱，阻挡双方移动与弹道 */
export interface PillarFeatureDef extends TerrainFeatureBase {
  kind: 'pillar';
  duration: number;
  durationStep: number;
  durationMax: number;
  maxActive: number;
  maxActiveStep: number;
  maxActiveMax: number;
  /** 生成时距玩家的最近 / 最远距离 */
  spawnMin: number;
  spawnMax: number;
}

/** 缓行石墙：整段石墙以随机方向缓慢漂移，阻挡双方移动与弹道 */
export interface WallFeatureDef extends TerrainFeatureBase {
  kind: 'wall';
  length: number;
  lengthStep: number;
  lengthMax: number;
  speed: number;
  speedStep: number;
  speedMax: number;
  duration: number;
  durationStep: number;
  durationMax: number;
  maxActive: number;
  maxActiveStep: number;
  maxActiveMax: number;
}

/** 随机滚石：从视野外随机方向滚入，直线碾过预警路径 */
export interface RollerFeatureDef extends TerrainFeatureBase {
  kind: 'roller';
  speed: number;
  speedStep: number;
  speedMax: number;
  warn: number;
  tickDmg: number;
  tickInterval: number;
}

/** 地刺机关：预警后周期性弹出地刺，同时伤害玩家与范围内的敌人 */
export interface SpikeFeatureDef extends TerrainFeatureBase {
  kind: 'spike';
  warn: number;
  /** 弹刺轮数 */
  cycles: number;
  cycleActive: number;
  cycleActiveStep: number;
  cycleActiveMax: number;
  cycleIdle: number;
  tickDmg: number;
  tickInterval: number;
}

export type TerrainFeatureDef = PillarFeatureDef | WallFeatureDef | RollerFeatureDef | SpikeFeatureDef;
