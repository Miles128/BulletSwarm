/** 武器 / 升级 / 诅咒 / 进化 / 稀有卡的类型与常量：卡池与开火逻辑共用 */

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
  /** 回旋镖：折返段伤害加成（0.4 = +40%） */
  secondHit?: number;
  /** 回旋镖：接镖时剩余冷却倍率 */
  catchCd?: number;
  /** 地雷：连锁引爆判定半径倍率（0 表示不连锁） */
  chainDet?: number;
  /** 追踪导弹：蓄势层数上限 */
  chargeMax?: number;
  /** 追踪导弹：过载命中即满层（仅进化后开启） */
  chargeInstant?: boolean;
  /** 追踪导弹：命中后连追次数 */
  retarget?: number;
  /** 飞刀：整条直线无限穿透 */
  pierceAll?: boolean;
  /** 环形刀刃：环绕角速度倍率 */
  spinMul?: number;
  /** 连锁闪电：链尾分叉数量 */
  fork?: number;
  /** 连锁闪电：整条连锁不再逐跳衰减 */
  chainNoFalloff?: boolean;
  /** 火球：自引导追踪 */
  homing?: boolean;
  /** 冰霜新星：额外延迟回响的伤害比例 */
  echoExtra?: number;
  /** 追踪导弹：首个目标伤害倍率 */
  firstHitMul?: number;
  /** 持续型区域：持续时间（秒） */
  dur?: number;
  /** 持续型区域：伤害结算间隔（秒） */
  tick?: number;
  /** 牵引速度（像素 / 秒）：漩涡把范围内敌人拉向中心 */
  pull?: number;
  /** 漩涡结束时的坍缩伤害比例（1.5 = 150% 伤害） */
  collapse?: number;
  /** 破甲：命中后目标受到的所有伤害加成比例 */
  vuln?: number;
  /** 破甲持续时间（秒） */
  vulnDur?: number;
  /** 机关枪：全向索敌弹的间隔发数下限（含当发） */
  omniEveryMin?: number;
  /** 机关枪：全向索敌弹的间隔发数上限（含当发） */
  omniEveryMax?: number;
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

/**
 * 已接入 weapons.ts 的武器 id（弹体型走开火分支，orbit / drone 走持续型逻辑）。
 * 新增数据武器时必须同步扩展，否则 config 启动校验会直接报错。
 */
export const WEAPON_IMPL_IDS = [
  'dagger',
  'spread',
  'fireball',
  'chain',
  'frost',
  'boomerang',
  'mine',
  'missile',
  'orbit',
  'drone',
  'vortex',
  'ballista',
  'machinegun',
] as const;

export type WeaponImplId = (typeof WEAPON_IMPL_IDS)[number];

export interface WeaponDef {
  id: WeaponImplId;
  name: string;
  icon: string;
  tag: string;
  desc: string;
  /** 解锁所需跨局威胁等级：0 为开局即可抽取 */
  unlockThreat: number;
  /** 1 级（未投任何升级轨）时的数值 */
  base: WeaponLevel;
  tracks: WeaponTrack[];
}

/** 属性卡可作用的属性键：与 GameScene.applyStatUpgrade 的 switch 分支一一对应 */
export const UPGRADE_STATS = ['dmg', 'atkSpeed', 'area', 'crit', 'critDmg', 'pierce', 'hp', 'dmgTaken'] as const;

export type UpgradeStat = (typeof UPGRADE_STATS)[number];

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  max: number;
  stat: UpgradeStat;
  value: number;
}

/** 诅咒数值字段：代价词条与收益词条共用一套，未填按 0 */
export interface CurseEffect {
  enemyHp: number;
  enemySpeed: number;
  /** 首领移速加成：只叠加到首领追击，不与普通怪移速混用 */
  bossSpeed: number;
  enemyDmg: number;
  playerHp: number;
  playerDmg: number;
  /** 我方攻速加成：落地为攻击间隔 ÷(1 + 值)，受冷却下限约束；负值为攻速惩罚 */
  playerAtkSpeed: number;
  /** 我方暴击率加成（绝对值），与精准卡共用 0.75 上限 */
  playerCrit: number;
  /** 我方移速加成：正值提速，负值为移速惩罚 */
  playerSpeed: number;
  /** 诅咒回春：每 5 秒回复的生命值（按层累加） */
  playerRegen: number;
  coin: number;
  xp: number;
}

export interface CurseDef extends CurseEffect {
  id: string;
  name: string;
  icon: string;
  desc: string;
  max: number;
}

/** 诅咒词条冲突分组：同组的代价与收益互相冲突，不组合（other 永不冲突） */
export type CursePartType = 'attack' | 'speed' | 'hp' | 'other';
export const CURSE_PART_TYPES = ['attack', 'speed', 'hp', 'other'] as const;

/** 诅咒词条：代价池与收益池各 6 条，交叉组合成诅咒卡 */
export interface CursePartDef {
  id: string;
  name: string;
  icon: string;
  /** 冲突分组：攻击 / 速度 / 血量 / 其他 */
  type: CursePartType;
  effect: CurseEffect;
}

/** 诅咒词条池 */
export interface CurseParts {
  costs: CursePartDef[];
  gains: CursePartDef[];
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
  /** 追踪导弹：过载命中即满层（1 = 开启） */
  chargeInstant?: number;
  /** 追踪导弹：命中后连追次数 */
  retargetAdd?: number;
  /** 飞刀：整条直线无限穿透（1 = 开启） */
  pierceAll?: number;
  /** 环形刀刃：环绕角速度倍率 */
  spinMul?: number;
  /** 连锁闪电：链尾分叉闪电数量 */
  forkAdd?: number;
  /** 连锁闪电：整条连锁不再逐跳衰减（1 = 开启） */
  chainNoFalloff?: number;
  /** 火球：自引导追踪（1 = 开启） */
  homing?: number;
  /** 冰霜新星：额外一次延迟回响的伤害比例 */
  echoExtraAdd?: number;
  /** 追踪导弹：首个目标伤害倍率 */
  firstHitMul?: number;
  /** 绞肉漩涡：牵引速度倍率 */
  pullMul?: number;
  /** 绞肉漩涡：结束时坍缩补的伤害比例（1.5 = 150%） */
  collapseAdd?: number;
  /** 破城重弩：破甲加成绝对值 */
  vulnAdd?: number;
  /** 破城重弩：破甲持续时间覆盖值（秒） */
  vulnDur?: number;
}

export interface EvolutionDef {
  weaponId: string;
  name: string;
  desc: string;
  effects: EvolutionEffects;
}

export type UpgradeKind = 'weapon' | 'new' | 'stat' | 'leech' | 'heal' | 'curse' | 'rare';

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

/** 稀有卡的机制参数：所有字段可选，缺省表示该卡不使用此项 */
export interface RareCardEffect {
  /** 掉落物磁吸半径倍率 */
  pickupRangeMul?: number;
  /** 金币价值倍率（乘进本局金币倍率） */
  coinMul?: number;
  /** 静止多少秒后开始回血 */
  stillDelay?: number;
  /** 静止时每秒回复最大生命的比例 */
  stillRegenPct?: number;
  /** 冲刺结束后受到伤害的减免比例（0.5 = -50%） */
  dashGuard?: number;
  /** 冲刺结束后减伤的持续秒数 */
  dashGuardTime?: number;
  /** 冲刺移动距离倍率 */
  dashDistanceMul?: number;
  /** 冲刺总次数 */
  dashCharges?: number;
  /** 冲刺冷却倍率 */
  dashCdMul?: number;
  /** 荆棘受击反击的基础伤害 */
  thornDmg?: number;
  /** 荆棘反击半径 */
  thornRadius?: number;
  /** 荆棘基础冷却（秒） */
  thornCd?: number;
  /** 每叠 1 层减少的荆棘冷却（秒） */
  thornCdStep?: number;
  /** 荆棘冷却下限（秒） */
  thornCdMin?: number;
  /** 雷电冲刺：单道雷的基础伤害 */
  dashBoltDmg?: number;
  /** 雷电冲刺：单道雷的半径 */
  dashBoltRadius?: number;
  /** 处决者：斩杀生命比例阈值 */
  executeThreshold?: number;
  /** 处决者：斩杀回复最大生命的比例 */
  executeHealPct?: number;
  /** 相位护盾：基础护盾层数上限 */
  shieldMax?: number;
  /** 相位护盾：每叠 1 层增加的护盾上限 */
  shieldPerStack?: number;
  /** 相位护盾：基础充能间隔（秒） */
  shieldRecharge?: number;
  /** 相位护盾：每叠 1 层减少的充能间隔（秒） */
  shieldRechargeStep?: number;
  /** 相位护盾：充能间隔下限（秒） */
  shieldRechargeMin?: number;
  /** 灵魂链接：溅射伤害比例 */
  splashRatio?: number;
  /** 灵魂链接：溅射索敌半径 */
  splashRadius?: number;
  /** 赏金契约：精英额外掉卡概率 */
  bountyElite?: number;
  /** 赏金契约：首领额外掉卡概率 */
  bountyBoss?: number;
}

/** 稀有卡定义：按跨局威胁等级解锁，单张固定 0.1% 出现概率 */
export interface RareCardDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  /** 解锁所需跨局威胁等级 */
  unlockThreat: number;
  /** 可叠层数上限；1 表示拿到即移出卡池 */
  maxStacks: number;
  effect: RareCardEffect;
}

/** 稀有卡结算后的本局生效参数：叠层在抽取时合并进这里，运行时直接读 */
export interface RareEffects {
  pickupRangeMul: number;
  stillDelay: number;
  stillRegenPct: number;
  dashGuard: number;
  dashGuardTime: number;
  dashDistanceMul: number;
  dashCharges: number;
  dashCdMul: number;
  thornDmg: number;
  thornRadius: number;
  thornCd: number;
  thornCdMin: number;
  dashBoltDmg: number;
  dashBoltRadius: number;
  executeThreshold: number;
  executeHealPct: number;
  shieldMax: number;
  shieldRecharge: number;
  shieldRechargeMin: number;
  splashRatio: number;
  splashRadius: number;
  bountyElite: number;
  bountyBoss: number;
}
