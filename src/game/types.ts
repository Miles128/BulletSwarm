export interface WeaponLevel {
  dmg: number;
  cd: number;
  range: number;
  speed?: number;
  count?: number;
  pierce?: number;
  spread?: number;
  aoe?: number;
  jumps?: number;
  jumpRange?: number;
  slow?: number;
  slowDur?: number;
  arc?: number;
  width?: number;
  /** 定点延迟攻击的引信时长（秒） */
  fuse?: number;
  /** 飞刀：击杀后追加追击次数 */
  chainKill?: number;
  /** 连锁闪电：末端爆裂半径（0 表示不爆） */
  burst?: number;
  /** 冰霜新星：回响伤害比例（0.2 = 20%） */
  echo?: number;
  /** 穿刺激光：灼痕持续秒数（0 表示不留灼痕） */
  burn?: number;
  /** 回旋镖：折返段伤害加成（0.4 = +40%） */
  secondHit?: number;
  /** 回旋镖：接镖时剩余冷却倍率 */
  catchCd?: number;
  /** 地雷：连锁引爆判定半径倍率（0 表示不连锁） */
  chainDet?: number;
  /** 追踪导弹：蓄势层数上限 */
  chargeMax?: number;
  /** 追踪导弹：命中后连追次数 */
  retarget?: number;
}

/** 武器升级轨的单级效果：在基础数值上叠一次乘区或加区 */
export interface TrackLevel extends EvolutionEffects {
  desc: string;
}

/** 武器的一条升级轨（同一把武器的三条轨侧重不同） */
export interface WeaponTrack {
  id: string;
  name: string;
  levels: TrackLevel[];
}

export interface WeaponDef {
  id: string;
  name: string;
  icon: string;
  tag: string;
  desc: string;
  /** 1 级（未投任何升级轨）时的数值 */
  base: WeaponLevel;
  tracks: WeaponTrack[];
}

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  max: number;
  stat: string;
  value: number;
}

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
  'treasure',
  'boss',
] as const;

export type EnemyKindId = (typeof ENEMY_KINDS)[number];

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

/** 局外金币升级：效果由 stat + value 解释，价格按 baseCost × growth ^ 等级 */
export interface MetaUpgradeDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  max: number;
  baseCost: number;
  growth: number;
  /** hp / dmg / speed / reroll / coin / card / revive */
  stat: string;
  value: number;
}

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
  speed: number;
  dmg: number;
  radius: number;
  xp: number;
  coins: number;
  /** 仅远程怪拥有 */
  ranged?: RangedConfig;
  /** 仅冲锋怪拥有 */
  charge?: ChargeConfig;
}

export interface CharacterDef {
  id: string;
  name: string;
  icon: string;
  weapon: string;
  desc: string;
  unlock: number;
  hpMul: number;
  speedMul: number;
  dmgMul: number;
  critAdd: number;
  cdMul: number;
  regen: number;
}

export interface CurseDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  max: number;
  enemyHp: number;
  enemySpeed: number;
  enemyDmg: number;
  playerHp: number;
  playerDmg: number;
  coin: number;
  xp: number;
}

/** 武器升级轨与进化的通用增益字段，缺省即不改变 */
export interface EvolutionEffects {
  dmgMul?: number;
  cdMul?: number;
  rangeMul?: number;
  aoeMul?: number;
  speedMul?: number;
  widthMul?: number;
  spreadMul?: number;
  arcMul?: number;
  countAdd?: number;
  pierceAdd?: number;
  jumpsAdd?: number;
  arcAdd?: number;
  slowAdd?: number;
  /** 飞刀：击杀后追加追击次数 */
  chainKillAdd?: number;
  /** 连锁闪电：末端爆裂档位（1 档 = 半径 60，之后每档 +15） */
  burstAdd?: number;
  /** 冰霜新星：回响伤害比例 */
  echoAdd?: number;
  /** 穿刺激光：灼痕持续秒数（0.3 + 0.2/档） */
  burnAdd?: number;
  /** 回旋镖：折返段伤害加成 */
  secondHitAdd?: number;
  /** 回旋镖：接镖时剩余冷却倍率 */
  catchCdMul?: number;
  /** 地雷：连锁引爆判定半径倍率增量 */
  chainDetAdd?: number;
  /** 地雷：引信时长倍率 */
  fuseMul?: number;
  /** 追踪导弹：蓄势层数上限 */
  chargeMaxAdd?: number;
  /** 追踪导弹：命中后连追次数 */
  retargetAdd?: number;
}

export interface EvolutionDef {
  weaponId: string;
  name: string;
  desc: string;
  effects: EvolutionEffects;
}

export type UpgradeKind = 'weapon' | 'new' | 'stat' | 'regen' | 'leech' | 'heal' | 'curse';

export interface UpgradeOption {
  kind: UpgradeKind;
  id: string;
  name: string;
  icon: string;
  tag: string;
  desc: string;
  meta: string;
  pips: number;
  total: number;
}
