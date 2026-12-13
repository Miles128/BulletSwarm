import type { EnemyKindId, EvolutionEffects, WeaponDef, WeaponLevel } from './types';
import {
  BOSS_BASE_HP,
  BOSS_CHASE_FAR,
  BOSS_CHASE_FAR_PER_BOSS,
  BOSS_CHASE_MAX,
  BOSS_CHASE_MIN,
  BOSS_CHASE_NEAR,
  BOSS_ENRAGE_TIME,
  BOSS_ENRAGE_TIME_2,
  BOSS_HP_PER_BOSS,
  BOSS_HP_PER_MIN,
  BOSS_RAGE_HP,
  BOSS_SKILL_DMG_PER_BOSS,
  BOSS_SKILL_DMG_PER_MIN,
  ELITE_AFFIX_BASE,
  ELITE_AFFIX_RAMP,
  ELITE_AFFIX_RAMP_SECONDS,
  ENEMY_GROWTH_RATE,
  ENEMY_HP_MUL,
  ENEMY_SIZE_MAX,
  ENEMY_SIZE_MIN,
  ENEMY_SIZE_REF_HP,
  EVENT_COUNT_PERIOD,
  EVENT_DMG_PERIOD,
  EVENT_HP_PERIOD,
  NEW_WEAPON_SHARE_FADE_SECONDS,
  NEW_WEAPON_SHARE_FLOOR,
  NEW_WEAPON_SHARE_START,
  REROLL_COST,
  REROLL_MAX,
  REROLL_STEP,
  REROLL_STEP_LEVELS,
  SPAWN_BIAS_DRIFT,
  SPAWN_BIAS_MAX,
  SPAWN_BIAS_MIN,
  SPAWN_BIAS_PERIOD,
  SPAWN_BIAS_SPREAD_END,
  SPAWN_BIAS_SPREAD_START,
  SPAWN_BIAS_WOBBLE,
  SPAWN_BIAS_WOBBLE_SPEED,
  THREAT_COIN,
  THREAT_DMG,
  THREAT_HP,
  THREAT_MAX,
  THREAT_RUNS_PER_LEVEL,
  THREAT_SPEED,
  THREAT_XP,
  XP_GROWTH,
  XP_LINEAR_BASE,
  XP_LINEAR_LEVEL,
  XP_LINEAR_PER_LEVEL,
} from './constants';

/**
 * 指数阶段的常数项折扣（只作用于 +4）。
 * 不能把整个表达式乘 2/3：四舍五入会把需求锁死在 12~14，反而变成无限升级。
 */
const XP_COST_SCALE = 2 / 3;

/**
 * 全局射程卡对 AOE 半径的折算率：线性射程 +10% 只让 AOE 半径 +2.5%（提升量的 25%）。
 * 爆炸、地雷、新星、挥砍等范围伤害的半径统一按此折算，避免射程卡把半径叠到屏幕级。
 */
export const CIRCLE_RADIUS_RATIO = 1 / 4;

/** 把线性射程倍率折算成 AOE 半径倍率（只取提升量的 25%） */
export const circleRadiusMul = (areaMul: number): number =>
  1 + (areaMul - 1) * CIRCLE_RADIUS_RATIO;

/**
 * 环形刀刃环绕半径的折算率：线性射程 +10% 只让环绕半径 +5%（提升量的 50%）。
 * 环绕半径不是范围伤害，但持续贴身高频命中，避免射程卡把刀刃甩出屏幕。
 */
export const ORBIT_RADIUS_RATIO = 1 / 2;

/** 把线性射程倍率折算成环形刀刃环绕半径倍率（只取提升量的 50%） */
export const orbitRadiusMul = (areaMul: number): number =>
  1 + (areaMul - 1) * ORBIT_RADIUS_RATIO;

/** 连锁闪电每跳的伤害系数：逐跳 ×0.8，避免 11 跳叠加成指数级群伤 */
export const CHAIN_HOP_FALLOFF = 0.8;

/** 第 hop 跳的伤害倍率（hop=0 为首个目标） */
export const chainHopMul = (hop: number): number => CHAIN_HOP_FALLOFF ** Math.max(0, hop);

/** 下一级所需经验：20 级前每级 ×1.22 + 4，之后改为线性增量（需求整体呈二次曲线） */
export function nextXp(current: number, level: number): number {
  if (level < XP_LINEAR_LEVEL) return Math.round(current * XP_GROWTH + 4 * XP_COST_SCALE);
  return Math.round(current + XP_LINEAR_BASE + XP_LINEAR_PER_LEVEL * level);
}

/** 跨局威胁等级：按累计开局次数每 3 局升 1 级，封顶 10 级 */
export function threatLevel(runs: number): number {
  return Math.max(0, Math.min(THREAT_MAX, Math.floor(runs / THREAT_RUNS_PER_LEVEL)));
}

/** 重抽价格：每 5 级跳一档，每档 +12，封顶 132 */
export function rerollCost(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.min(REROLL_MAX, REROLL_COST + REROLL_STEP * Math.floor((lv - 1) / REROLL_STEP_LEVELS));
}

/** 精英带词缀的概率：开局 30%，10 分钟升到 85%，之后不再提高 */
export function eliteAffixChance(elapsed: number): number {
  const t = Math.max(0, Math.min(1, elapsed / ELITE_AFFIX_RAMP_SECONDS));
  return ELITE_AFFIX_BASE + ELITE_AFFIX_RAMP * t;
}

export interface ThreatScaling {
  /** 敌人生命倍率 */
  hp: number;
  /** 敌人移速倍率 */
  speed: number;
  /** 敌人伤害倍率 */
  dmg: number;
  /** 金币收益倍率 */
  coin: number;
  /** 经验收益倍率 */
  xp: number;
}

/** 威胁等级对应的敌人强化与收益补偿：只加生命与伤害，不再提速 */
export function threatScaling(level: number): ThreatScaling {
  const lv = Math.max(0, Math.min(THREAT_MAX, Math.floor(level)));
  return {
    hp: 1 + lv * THREAT_HP,
    speed: 1 + lv * THREAT_SPEED,
    dmg: 1 + lv * THREAT_DMG,
    coin: 1 + lv * THREAT_COIN,
    xp: 1 + lv * THREAT_XP,
  };
}

export interface CombatMods {
  dmgBonus: number;
  critChance: number;
  critMult: number;
}

export interface DamageResult {
  dmg: number;
  crit: boolean;
}

/** 单次伤害结算：全局增伤 × 武器倍率，暴击再乘暴伤，至少 1 点 */
export function rollDamage(base: number, mods: CombatMods, roll: () => number = Math.random): DamageResult {
  const crit = roll() < mods.critChance;
  let dmg = base * (1 + mods.dmgBonus);
  if (crit) dmg *= mods.critMult;
  return { dmg: Math.max(1, Math.round(dmg)), crit };
}

/** 连杀金币加成：每 10 连 +10%，上限 +100% */
export const comboCoinBonus = (combo: number): number => Math.min(1, Math.floor(combo / 10) * 0.1);

/** 连杀经验加成：每 20 连 +5%，上限 +50% */
export const comboXpBonus = (combo: number): number => Math.min(0.5, Math.floor(combo / 20) * 0.05);

const ENEMY_UNLOCKS: { at: number; id: EnemyKindId; w: number }[] = [
  { at: 12, id: 'runner', w: 0.8 },
  { at: 35, id: 'tank', w: 0.55 },
  { at: 90, id: 'bomber', w: 0.5 },
  { at: 120, id: 'caster', w: 0.35 },
  { at: 150, id: 'charger', w: 0.4 },
  { at: 180, id: 'brute', w: 0.45 },
  { at: 240, id: 'mortar', w: 0.1 },
];

/** 当前时间点可刷的怪种与权重 */
export function enemyTable(elapsed: number): { id: EnemyKindId; w: number }[] {
  const table: { id: EnemyKindId; w: number }[] = [{ id: 'slime', w: 1 }];
  for (const row of ENEMY_UNLOCKS) if (elapsed > row.at) table.push({ id: row.id, w: row.w });
  return table;
}

/** 按时间解锁更高级的怪种，权重逐步抬高压力 */
export function pickEnemyKind(elapsed: number, roll: () => number = Math.random): EnemyKindId {
  const table = enemyTable(elapsed);
  let total = 0;
  for (const row of table) total += row.w;
  let r = roll() * total;
  for (const row of table) {
    r -= row.w;
    if (r <= 0) return row.id;
  }
  return 'slime';
}

export interface SpawnTuning {
  tier: number;
  /** 两次刷怪的间隔（秒） */
  interval: number;
  /** 同屏敌人上限 */
  cap: number;
  /** 敌人血量随时间的缩放 */
  hpScale: number;
  /** 敌人伤害随时间增加的值 */
  dmgAdd: number;
}

/**
 * 每秒刷怪数量：二次曲线从 1 只/秒平滑抬升到 10 分钟约 19 只/秒，
 * 前段接近线性、后段缓慢加速，没有阶段跳变或翻倍节点。
 */
export function spawnRate(elapsed: number): number {
  return 1 + elapsed / 200 + (elapsed * elapsed) / 24000;
}

/** 刷怪节奏与强度缩放，spawnEnemies 与 spawnEnemy 共用 */
export function spawnTuning(elapsed: number): SpawnTuning {
  const tier = 1 + Math.floor(elapsed / 20);
  // 刷怪呼吸感：两个不同周期的正弦叠加，快相位约 1.8 倍、慢相位约 0.55 倍
  const breath = 1 + 0.45 * Math.sin(elapsed * 0.33) + 0.3 * Math.sin(elapsed * 0.11 + 1.3);
  const wave = Math.min(1.8, Math.max(0.55, breath));
  return {
    tier,
    interval: 1 / (spawnRate(elapsed) * wave),
    // 同屏上限同样改为随时间的平滑曲线，避免每 20 秒跳一档
    cap: Math.min(340, Math.round(70 + elapsed * 0.6)),
    // 玩家满局成长约 10 倍，敌人血量整体 ×1.5 后再按 ENEMY_GROWTH_RATE 抬高曲线斜率；
    // 二次项让增速平缓抬升而不是 5 分钟突变
    hpScale: ENEMY_HP_MUL * (1 + ENEMY_GROWTH_RATE * (elapsed / 250 + (elapsed * elapsed) / 300000)),
    dmgAdd: Math.floor(tier / 2),
  };
}

/**
 * 普通怪体型：血量 ^(1/3) 与视觉面积成正比，换算成线性缩放即血量 ^(1/6)，
 * 同时作用于贴图缩放与碰撞半径，让「越大越肉」可被肉眼读出。
 */
export function enemySize(hp: number): number {
  const raw = Math.pow(hp / ENEMY_SIZE_REF_HP, 1 / 6);
  return Math.min(ENEMY_SIZE_MAX, Math.max(ENEMY_SIZE_MIN, raw));
}

const TAU = Math.PI * 2;

export interface SpawnBias {
  /** 主刷怪方向（弧度，世界坐标绝对角） */
  angle: number;
  /** 偏差率 0~1：越高，越多怪落在主方向附近 */
  strength: number;
  /** 集中扇区半角（弧度） */
  spread: number;
}

/**
 * 刷怪方向偏差随时间的变化：主方向匀速旋转并叠加正弦摆动，
 * 偏差率在 SPAWN_BIAS_MIN~MAX 之间往复，扇区半角随局内时间收窄。
 */
export function spawnBias(elapsed: number): SpawnBias {
  const angle = elapsed * SPAWN_BIAS_DRIFT + SPAWN_BIAS_WOBBLE * Math.sin(elapsed * SPAWN_BIAS_WOBBLE_SPEED);
  const wave = 0.5 + 0.5 * Math.sin((elapsed / SPAWN_BIAS_PERIOD) * TAU);
  const strength = SPAWN_BIAS_MIN + (SPAWN_BIAS_MAX - SPAWN_BIAS_MIN) * wave;
  const t = Math.min(1, Math.max(0, elapsed / 600));
  const spread = SPAWN_BIAS_SPREAD_START + (SPAWN_BIAS_SPREAD_END - SPAWN_BIAS_SPREAD_START) * t;
  return { angle, strength, spread };
}

/**
 * 抽取一个刷怪方向：以 strength 的概率落在主方向 ±spread 的扇区里（越靠中心越密），
 * 剩余概率整圈均匀，保证任何方向都不会彻底空掉。
 */
export function sampleSpawnAngle(elapsed: number, roll: () => number = Math.random): number {
  const { angle, strength, spread } = spawnBias(elapsed);
  if (roll() >= strength) return roll() * TAU;
  const t = roll() * 2 - 1;
  // |t|² 让落点向扇区中心聚拢，边缘更稀疏
  const offset = Math.sign(t) * t * t * spread;
  return angle + offset;
}

/**
 * 新武器卡在卡池中的目标占比：开局 25%，按 2 次方曲线衰减，10 分钟时降到 1% 并保持。
 * 不做指数平滑：前段掉得快、后段趋缓。由占比反推权重，
 * 既不会被不断变多的升级轨卡稀释，也不会让新武器过易获得。
 */
export function newWeaponShare(elapsed: number): number {
  const t = Math.max(0, elapsed) / NEW_WEAPON_SHARE_FADE_SECONDS;
  const k = Math.sqrt(NEW_WEAPON_SHARE_START / NEW_WEAPON_SHARE_FLOOR) - 1;
  return Math.max(NEW_WEAPON_SHARE_FLOOR, NEW_WEAPON_SHARE_START / Math.pow(1 + k * t, 2));
}

export interface RangedPressure {
  /** 法师兽同屏上限的额外名额 */
  casterExtra: number;
  /** 开火间隔倍率 */
  cdMul: number;
  /** 弹速倍率 */
  projSpeedMul: number;
}

/** 远程压力成长：7 分钟后法师兽更多、开火更快、弹速更快 */
export function rangedPressure(elapsed: number): RangedPressure {
  if (elapsed < 420) return { casterExtra: 0, cdMul: 1, projSpeedMul: 1 };
  return { casterExtra: 12, cdMul: 0.8, projSpeedMul: 1.27 };
}

export interface EventScaling {
  /** 事件怪数量倍率 */
  countMul: number;
  /** 事件怪生命额外倍率 */
  hpMul: number;
  /** 事件怪伤害额外加成 */
  dmgAdd: number;
}

/** 周期事件随时间的成长：10 分钟数量约 2 倍、生命 1.5 倍、伤害 +3 */
export function eventScaling(elapsed: number): EventScaling {
  const t = Math.max(0, elapsed);
  return {
    countMul: 1 + t / EVENT_COUNT_PERIOD,
    hpMul: 1 + t / EVENT_HP_PERIOD,
    dmgAdd: Math.floor(t / EVENT_DMG_PERIOD),
  };
}

/**
 * 合围事件数量：5 分钟约 40 只、10 分钟约 60 只，按时间线性增长。
 * 实际刷怪仍受同屏空位（340 上限）限制。
 */
export function surroundCount(elapsed: number): number {
  return Math.round(20 + Math.max(0, elapsed) / 15);
}

/** Boss 血量：以 0 分钟为基准，每过 1 分钟累乘 33%，并随首领序号额外成长 */
export function bossHp(elapsed: number, hpMul = 1, bossNo = 1): number {
  const minutes = Math.max(0, elapsed) / 60;
  const bossMul = 1 + BOSS_HP_PER_BOSS * Math.max(0, bossNo - 1);
  return Math.round(BOSS_BASE_HP * Math.pow(BOSS_HP_PER_MIN, minutes) * bossMul * hpMul);
}

/**
 * Boss 追击速度：远离玩家时提速到 1.4 倍（首领序号每 +1 再 +7%），贴身时与玩家同速（1 倍），
 * 中间按距离线性过渡。既不会被轻易甩开，也不会贴脸时快得无法拉开。
 */
export function bossChaseSpeed(
  playerSpeed: number,
  enemySpeedMul: number,
  distance: number,
  bossNo = 1
): number {
  const t = Math.max(0, Math.min(1, (distance - BOSS_CHASE_NEAR) / (BOSS_CHASE_FAR - BOSS_CHASE_NEAR)));
  const farMax = BOSS_CHASE_MAX + BOSS_CHASE_FAR_PER_BOSS * Math.max(0, bossNo - 1);
  const mul = BOSS_CHASE_MIN + (farMax - BOSS_CHASE_MIN) * t;
  return playerSpeed * enemySpeedMul * mul;
}

/** Boss 技能伤害：随首领序号与局内时间成长，避免后期固定值打不痛玩家 */
export function bossSkillDamage(base: number, bossNo: number, elapsed: number): number {
  const bossMul = 1 + BOSS_SKILL_DMG_PER_BOSS * Math.max(0, bossNo - 1);
  const timeMul = 1 + (Math.max(0, elapsed) / 60) * BOSS_SKILL_DMG_PER_MIN;
  return Math.round(base * bossMul * timeMul);
}

/** Boss 狂暴档位：45 秒一段、75 秒二段，供移速与技能冷却使用 */
export function bossEnrageTier(aliveSeconds: number): number {
  if (aliveSeconds >= BOSS_ENRAGE_TIME_2) return 2;
  if (aliveSeconds >= BOSS_ENRAGE_TIME) return 1;
  return 0;
}

/** 血量跌破当前阶段阈值时返回下一阶段，否则保持原阶段 */
export function nextBossPhase(hpRatio: number, phase: number): number {
  const cur = Math.max(0, Math.min(BOSS_RAGE_HP.length, Math.floor(phase)));
  if (cur >= BOSS_RAGE_HP.length) return cur;
  return hpRatio <= BOSS_RAGE_HP[cur] ? cur + 1 : cur;
}

/** 按连乘叠加的增益字段 */
const MUL_KEYS = [
  'dmgMul',
  'cdMul',
  'rangeMul',
  'aoeMul',
  'speedMul',
  'widthMul',
  'spreadMul',
  'arcMul',
  'catchCdMul',
  'fuseMul',
] as const;

/** 按加法叠加的增益字段 */
const ADD_KEYS = [
  'countAdd',
  'pierceAdd',
  'jumpsAdd',
  'arcAdd',
  'slowAdd',
  'chainKillAdd',
  'burstAdd',
  'echoAdd',
  'burnAdd',
  'secondHitAdd',
  'chainDetAdd',
  'chargeMaxAdd',
  'retargetAdd',
] as const;

/** 把多级升级 / 进化效果累积成一份等效增益（乘区连乘、加区求和） */
export function accumulateEffects(list: readonly EvolutionEffects[]): EvolutionEffects {
  const acc: EvolutionEffects = {};
  for (const e of list) {
    for (const k of MUL_KEYS) if (e[k] !== undefined) acc[k] = (acc[k] ?? 1) * e[k];
    for (const k of ADD_KEYS) if (e[k] !== undefined) acc[k] = (acc[k] ?? 0) + e[k];
  }
  return acc;
}

/** 按各升级轨已投入的等级数解析出武器当前生效数值（只在升级时调用，避免每帧分配） */
export function resolveWeapon(
  def: WeaponDef,
  trackLv: readonly number[],
  evo?: EvolutionEffects
): WeaponLevel {
  const picked: EvolutionEffects[] = [];
  def.tracks.forEach((track, i) => picked.push(...track.levels.slice(0, trackLv[i] ?? 0)));
  if (evo) picked.push(evo);
  // 没有任何升级效果时直接返回基础数值，避免无意义的对象拷贝
  return mergeEvolution(def.base, picked.length > 0 ? accumulateEffects(picked) : undefined);
}

/** 已满级的升级轨数量 */
export function maxedTracks(def: WeaponDef, trackLv: readonly number[]): number {
  let n = 0;
  def.tracks.forEach((track, i) => {
    if ((trackLv[i] ?? 0) >= track.levels.length) n += 1;
  });
  return n;
}

/** 把武器基础数值与一份增益合并成实际生效的等级数据 */
export function mergeEvolution(base: WeaponLevel, evo?: EvolutionEffects): WeaponLevel {
  if (!evo) return base;
  return {
    ...base,
    dmg: base.dmg * (evo.dmgMul ?? 1),
    cd: base.cd * (evo.cdMul ?? 1),
    range: base.range * (evo.rangeMul ?? 1),
    aoe: base.aoe !== undefined ? base.aoe * (evo.aoeMul ?? 1) : base.aoe,
    speed: base.speed !== undefined ? base.speed * (evo.speedMul ?? 1) : base.speed,
    count: base.count !== undefined ? base.count + (evo.countAdd ?? 0) : base.count,
    pierce: base.pierce !== undefined ? base.pierce + (evo.pierceAdd ?? 0) : evo.pierceAdd,
    spread: base.spread !== undefined ? base.spread * (evo.spreadMul ?? 1) : base.spread,
    jumps: base.jumps !== undefined ? base.jumps + (evo.jumpsAdd ?? 0) : evo.jumpsAdd,
    arc: base.arc !== undefined ? base.arc * (evo.arcMul ?? 1) + (evo.arcAdd ?? 0) : evo.arcAdd,
    width: base.width !== undefined ? base.width * (evo.widthMul ?? 1) : base.width,
    slow: base.slow !== undefined ? Math.min(0.9, base.slow + (evo.slowAdd ?? 0)) : base.slow,
    fuse: base.fuse !== undefined ? base.fuse * (evo.fuseMul ?? 1) : base.fuse,
    chainKill: evo.chainKillAdd,
    // 末端爆裂：每级半径 +15%（60 → 69 → 79 → 91），与纯 AOE 卡牌的单级上限一致
    burst: evo.burstAdd ? 60 * 1.15 ** (evo.burstAdd - 1) : undefined,
    echo: evo.echoAdd,
    burn: evo.burnAdd ? 0.1 + 0.2 * evo.burnAdd : undefined,
    secondHit: evo.secondHitAdd,
    catchCd: evo.catchCdMul,
    chainDet: evo.chainDetAdd !== undefined ? 1 + evo.chainDetAdd : undefined,
    chargeMax: evo.chargeMaxAdd,
    retarget: evo.retargetAdd,
  };
}
