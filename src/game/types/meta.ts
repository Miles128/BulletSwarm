/** 局外进度 / 角色 / 大招 / 成就的类型与统计口径常量 */

/** 局外升级的效果字段：数据校验、局内加成与开始页文案共用这一份名单 */
export const META_STATS = [
  'hp',
  'dmg',
  'speed',
  'xp',
  'cd',
  'card',
  'startCard',
  'revive',
  'pick5',
  'regen',
  'dmgTaken',
  'loot',
] as const;

export type MetaStat = (typeof META_STATS)[number];

export interface MetaUpgradeDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  /** 等级上限；Infinity 表示无上限（JSON 省略 max 字段） */
  max: number;
  baseCost: number;
  growth: number;
  /** 配置后改用线性价格曲线：价格 = baseCost + costStep × 当前等级（此时 growth 失效） */
  costStep?: number;
  stat: MetaStat;
  value: number;
}

/** 局内大招：每局装备 1 个，冷却由局外升级缩短 */
export const ULTIMATE_KINDS = ['frenzy', 'rush', 'ironwall', 'smite', 'timelapse', 'sanctuary', 'execute'] as const;

export type UltimateKindId = (typeof ULTIMATE_KINDS)[number];

/** 大招定义：duration 为 0 表示瞬发，value 的语义随 id 变化 */
export interface UltimateDef {
  id: UltimateKindId;
  name: string;
  icon: string;
  desc: string;
  /** 释放表现配色（0xRRGGBB 的十进制） */
  color: number;
  /** 持续秒数；瞬发大招为 0 */
  duration: number;
  /** 主参数：狂暴=攻速加成、疾行=移速加成、铁壁=减伤、天罚=基础伤害、时滞=减速、圣愈=立即回复比例（1=回满）、处决=最大生命比例 */
  value: number;
}

/** 角色对单把武器的专属倍率：只作用于该武器，升级轨与进化自动继承 */
export interface WeaponMod {
  dmgMul?: number;
  cdMul?: number;
}

/** 角色专属机制：数值参数全部在 characters.json 的 perk 字段，运行时与纯规则共用 */
export type CharacterPerk =
  | {
      kind: 'fanVolley';
      title: string;
      desc: string;
      interval: number;
      count: number;
      spread: number;
      damage: number;
      speed: number;
      pierce: number;
    }
  | {
      kind: 'starRing';
      title: string;
      desc: string;
      interval: number;
      count: number;
      damage: number;
      speed: number;
      pierce: number;
    }
  | {
      kind: 'chainBolt';
      title: string;
      desc: string;
      interval: number;
      bounces: number;
      range: number;
      seekRange: number;
      damage: number;
    }
  | {
      kind: 'airStrike';
      title: string;
      desc: string;
      interval: number;
      count: number;
      warn: number;
      radius: number;
      damage: number;
      seekRange: number;
    }
  | {
      kind: 'boomerangWave';
      title: string;
      desc: string;
      interval: number;
      damage: number;
      speed: number;
      flyTime: number;
    }
  | {
      kind: 'emberBlast';
      title: string;
      desc: string;
      chance: number;
      cooldown: number;
      radius: number;
      damage: number;
    }
  | {
      kind: 'heavyShell';
      title: string;
      desc: string;
      interval: number;
      damage: number;
      radius: number;
      speed: number;
      seekRange: number;
    }
  | {
      kind: 'frostPulse';
      title: string;
      desc: string;
      interval: number;
      radius: number;
      damage: number;
      slow: number;
      slowDur: number;
    }
  | {
      kind: 'shieldQuake';
      title: string;
      desc: string;
      interval: number;
      radius: number;
      damage: number;
      knockback: number;
    };

/** 可选角色：解锁门槛、被动数值与专属机制全在 characters.json */
export interface CharacterDef {
  id: string;
  name: string;
  icon: string;
  weapon: string;
  desc: string;
  /** 解锁金币：累计金币达到后满足第一个条件 */
  unlock: number;
  /** 解锁威胁等级：跨局威胁等级达到后满足第二个条件 */
  unlockThreat: number;
  /** 单把武器的专属倍率，键为武器 id */
  weaponMods?: Record<string, WeaponMod>;
  /** 角色专属自动机制：每个角色一种，随局内时间冷却自动触发 */
  perk?: CharacterPerk;
  hpMul: number;
  speedMul: number;
  /** 受到伤害倍率，1 为不减免，0.5 表示受到伤害 -50% */
  dmgTakenMul: number;
  dmgMul: number;
  critAdd: number;
  cdMul: number;
  regen: number;
}

/** 成就分类：只用于开始页成就面板的分组筛选 */
export const ACHIEVEMENT_CATEGORIES = ['survival', 'combat', 'build', 'challenge', 'collection', 'evolution'] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];

/** 成就品阶：只影响卡片配色与奖励梯度 */
export const ACHIEVEMENT_TIERS = ['bronze', 'silver', 'gold', 'legend'] as const;
export type AchievementTier = (typeof ACHIEVEMENT_TIERS)[number];

/**
 * 成就进度口径：每个键必须在 meta.ts 的 ACHIEVEMENT_METRIC_VALUE 里给出取值器，
 * 新增键时编译器会强制补齐，避免成就永远读到 0。
 */
export const ACHIEVEMENT_METRICS = [
  'runs',
  'wins',
  'bestTime',
  'bestKills',
  'totalKills',
  'maxCombo',
  'bossKills',
  'lifetimeCoins',
  'threatLevel',
  'metaLevelSum',
  'ultimateUnlocks',
  'bestLevel',
  'bestEvolutions',
  'bestCurses',
  'bestNoHitTime',
  'totalRevives',
  'totalUltUses',
  'flawlessWins',
  'evolvedWeaponCount',
  'superWeapon',
  'weaponEvolveMax',
  'weaponEvolveCount',
  'weaponDamageMax',
  'totalHeal',
] as const;
export type AchievementMetric = (typeof ACHIEVEMENT_METRICS)[number];

/** 多级成就的每一层：目标值与该层奖励 */
export interface AchievementLevelDef {
  name: string;
  goal: number;
  reward: number;
  /** 该层使用的统计口径；省略时沿用成就本身的 metric */
  metric?: AchievementMetric;
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  category: AchievementCategory;
  tier: AchievementTier;
  metric: AchievementMetric;
  /** 单级成就的解锁目标；多级成就等于 levels[0].goal */
  goal: number;
  /** 单级成就的解锁奖励；多级成就等于 levels[0].reward */
  reward: number;
  /** 多级成就的层级表，省略时按单级成就处理 */
  levels?: AchievementLevelDef[];
  /** 仅 superWeapon 口径使用：要求进阶超级版的武器 id */
  weaponId?: string;
}
