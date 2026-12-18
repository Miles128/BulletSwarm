import { ENEMIES } from '../config';
import { EVENT_TUNING } from '../eventTuning';
import type { EnemyDef, EnemyKindId, EventKindId } from '../types';
import { bossHp } from './boss';
import { BOSS_CONTACT_DMG, BOSS_HP_PER_MIN, BOSS_SIZE, ELITE_COINS, ELITE_DMG, ELITE_HP, ELITE_INTERVAL_MIN, ELITE_RADIUS, EVENT_SUPPLY_AT, ELITE_SIZE, ELITE_SPEED, ELITE_THREAT_RATE, ELITE_XP, ENEMY_CAP_BASE, ENEMY_DISPLAY_SCALE, ENEMY_HP_MUL, ENEMY_HP_RAMP_SCALE, ENEMY_SIZE_MAX, ENEMY_SIZE_MIN, ENEMY_SIZE_REF_HP, ENEMY_SLIME_THREAT_DECAY, ENEMY_UNLOCK_THREAT_PUSH, ENEMY_WEIGHT_THREAT, HIGH_THREAT_RAMP_SECONDS, NEW_WEAPON_SHARE_HALF_LIFE, NEW_WEAPON_SHARE_FLOOR, NEW_WEAPON_SHARE_START, SPAWN_BIAS_DRIFT, SPAWN_BIAS_MAX, SPAWN_BIAS_MIN, SPAWN_BIAS_PERIOD, SPAWN_BIAS_SPREAD_END, SPAWN_BIAS_SPREAD_START, SPAWN_BIAS_WOBBLE, SPAWN_BIAS_WOBBLE_SPEED, SPAWN_EARLY_BASE, SPAWN_EARLY_HALF_LIFE, SPAWN_EARLY_THREAT_ADD, SPAWN_QUAD_DIVISOR, SPAWN_QUAD_SOFT_CAP, THREAT_SPAWN_CAP, THREAT_SPAWN_RATE } from '../constants';


/**
 * 常规刷怪时间表：解锁时间与权重全部来自 enemies.json 的 unlockAt / weight，
 * 数组顺序同时作为威胁权重偏移的序号；调整刷怪配比只需改数据文件。
 */
const ENEMY_UNLOCKS: readonly { at: number; id: EnemyKindId; w: number }[] = ENEMIES.flatMap(
  (e) => (e.unlockAt === undefined || e.weight === undefined ? [] : [{ at: e.unlockAt, id: e.id, w: e.weight }])
);

/** 怪种的最低威胁等级：数据层单一来源，0 表示不限制 */
const ENEMY_MIN_THREAT = new Map<EnemyKindId, number>(
  ENEMIES.map((e) => [e.id, e.minThreat ?? 0])
);

/** 怪种占用的刷怪预算份数：权重是预算份额，大怪一只吃掉多份，实际只数要按份数折算 */
const ENEMY_SLOT_COST = new Map<EnemyKindId, number>(
  ENEMIES.map((e) => [e.id, Math.max(1, e.slotCost ?? 1)])
);

/** 高威胁怪的额外权重：每超出最低等级 1 级 +15%，最多 1.4 倍 */
export const highThreatWeight = (threat: number, minThreat: number): number =>
  minThreat <= 0 ? 1 : Math.min(1.4, 1 + 0.15 * Math.max(0, threat - minThreat));

/**
 * 高威胁怪的出场抑制：开局按时间线性放开权重，避免对局一开始就混编高威胁怪。
 */
export const highThreatRamp = (elapsed: number): number =>
  Math.min(1, Math.max(0, elapsed) / HIGH_THREAT_RAMP_SECONDS);

/**
 * 当前时间点可刷的怪种与权重。
 * 威胁等级会提前解锁：比较时间按 1 + 0.05×等级 加速，但不再额外跳过开局时间。
 * 同时每级都在调整配比：越靠后的高级怪权重越高，史莱姆权重逐级衰减，
 * 高威胁怪还要乘上开局爬坡系数，保证怪种全解锁后每一级威胁仍有可感知的变化。
 */
export function enemyTable(elapsed: number, threat = 0): { id: EnemyKindId; w: number }[] {
  const lv = Math.max(0, threat);
  const t = Math.max(0, elapsed) * (1 + lv * ENEMY_UNLOCK_THREAT_PUSH);
  const ramp = highThreatRamp(elapsed);
  const table: { id: EnemyKindId; w: number }[] = [
    { id: 'slime', w: 1 / (1 + lv * ENEMY_SLIME_THREAT_DECAY) },
  ];
  for (let i = 0; i < ENEMY_UNLOCKS.length; i++) {
    const row = ENEMY_UNLOCKS[i];
    if (t <= row.at) continue;
    const minThreat = ENEMY_MIN_THREAT.get(row.id) ?? 0;
    // 高威胁怪只在跨局威胁等级达标后才会进入刷怪池
    if (lv < minThreat) continue;
    // 开局爬坡未启动（ramp = 0）时直接不进池，避免出现 0 权重的无效条目
    if (minThreat > 0 && ramp <= 0) continue;
    table.push({
      id: row.id,
      w:
        row.w *
        (1 + lv * ENEMY_WEIGHT_THREAT * (i + 1)) *
        highThreatWeight(lv, minThreat) *
        (minThreat > 0 ? ramp : 1),
    });
  }
  return table;
}

/** 常规刷怪的配额份数：省略按 1 计，高威胁 / 大体型怪一只占多份 */
export const slotCostOf = (def: { slotCost?: number }): number =>
  Math.max(1, def.slotCost ?? 1);

/** 按份数抵扣刷怪配额：一只占 N 份，后续刷新就要多等 N-1 个间隔 */
export const chargeSpawnQuota = (acc: number, step: number, cost: number): number =>
  acc - Math.max(0, cost - 1) * Math.max(1e-6, step);

/** 追击兽提速倍率：持续贴身每秒 +gain，最多 +max */
export const huntSpeedMul = (seconds: number, gain: number, max: number): number =>
  1 + Math.min(Math.max(0, max), Math.max(0, gain) * Math.max(0, seconds));

/** 把当前朝向按最大角速度转向目标方向（弧度） */
export function turnToward(current: number, target: number, maxStep: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const step = Math.max(0, maxStep);
  if (Math.abs(diff) <= step) return target;
  return current + Math.sign(diff) * step;
}

/**
 * 按份数折算后的实际数量权重：权重本身是刷怪预算份额，
 * 大怪一只占多份预算，所以单位预算能刷出的只数 = 权重 / 份数，
 * 实际数量占比会明显低于原始权重占比。
 */
export function enemyCountTable(elapsed: number, threat = 0): { id: EnemyKindId; w: number }[] {
  return enemyTable(elapsed, threat).map((row) => ({
    id: row.id,
    w: row.w / (ENEMY_SLOT_COST.get(row.id) ?? 1),
  }));
}

/** 按时间解锁更高级的怪种，权重逐步抬高压力；威胁等级让解锁时间整体提前 */
export function pickEnemyKind(elapsed: number, threat = 0, roll: () => number = Math.random): EnemyKindId {
  const table = enemyCountTable(elapsed, threat);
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
 * 每秒刷怪数量：前段接近线性、后段缓慢饱和。
 * 二次项按 1-e^(-x/软上限) 收敛，10 分钟约 20 只/秒（更早 10、原始二次曲线 19）。
 * 威胁等级叠加一个全局乘区，同时放大开局与后期速率。
 * 开局速率单独按「1 + 0.25×等级」线性计算：全局乘区已贡献一部分，剩余部分作为开局补足项，
 * 按 60 秒半衰期衰减，10 分钟速率仍回到原曲线的 ×(1+0.05×等级)。
 */
export function spawnRate(elapsed: number, threat = 0): number {
  const t = Math.max(0, elapsed);
  const lv = Math.max(0, threat);
  const quad = (t * t) / SPAWN_QUAD_DIVISOR;
  const softQuad = SPAWN_QUAD_SOFT_CAP * (1 - Math.exp(-quad / SPAWN_QUAD_SOFT_CAP));
  const base = 1 + t / 200 + softQuad;
  const mul = 1 + lv * THREAT_SPAWN_RATE;
  const decay = Math.pow(0.5, t / SPAWN_EARLY_HALF_LIFE);
  // 开局目标 = 1 + 0.25×等级；扣掉 base 在 t=0 已被乘区放大的 1×mul
  const earlyAdd = (SPAWN_EARLY_BASE + lv * SPAWN_EARLY_THREAT_ADD - mul) * decay;
  return base * mul + earlyAdd;
}

export interface SpawnQuotaResult {
  /** 结算后的配额余量（秒） */
  acc: number;
  /** 本帧应刷出的数量 */
  spawns: number;
}

/**
 * 常规刷怪配额推进：时间累加到 acc，攒够一个间隔就刷一只。
 * 满员（room ≤ 0）时直接暂停刷怪并把配额清零——不平滑囤积、也不做「清一只补一只」的即时补位，
 * 空位出现后必须重新攒满一个间隔才会补刷，刷怪节奏始终由 interval 控制。
 * acc 允许为负：高威胁怪按份数抵扣配额后留下的欠账要继续还，欠账期间不会刷怪。
 * 单帧最多刷 maxPerFrame 只，且不超过当前空位，满员前不会突破同屏上限。
 */
export function spawnQuotaStep(
  acc: number,
  dt: number,
  step: number,
  room: number,
  maxPerFrame = 4
): SpawnQuotaResult {
  if (room <= 0) return { acc: 0, spawns: 0 };
  const stepNow = Math.max(1e-6, step);
  let left = acc + Math.max(0, dt);
  const limit = Math.min(Math.max(0, maxPerFrame), room);
  let spawns = 0;
  while (left >= stepNow && spawns < limit) {
    left -= stepNow;
    spawns++;
  }
  // 不囤积配额：剩余最多保留一个间隔，避免卡帧后一次性爆发
  return { acc: Math.min(left, stepNow), spawns };
}

/**
 * 血量增速：以 0 分钟为基准每分钟等比累乘。
 * ramp 为时间指数系数：1 即 Boss 曲线；小怪传 ENEMY_HP_RAMP_SCALE（0.9），
 * 每分钟倍率取 Boss 曲线的 0.9 次方，增长速率降为原来的 0.9 倍。
 */
export function hpGrowth(elapsed: number, ramp = 1): number {
  return Math.pow(BOSS_HP_PER_MIN, (Math.max(0, elapsed) / 60) * ramp);
}

/** 刷怪节奏与强度缩放，spawnEnemies 与 spawnEnemy 共用 */
export function spawnTuning(elapsed: number, threat = 0): SpawnTuning {
  const lv = Math.max(0, threat);
  const tier = 1 + Math.floor(elapsed / 20);
  // 刷怪呼吸感：两个不同周期的正弦叠加，快相位约 1.8 倍、慢相位约 0.55 倍
  const breath = 1 + 0.45 * Math.sin(elapsed * 0.33) + 0.3 * Math.sin(elapsed * 0.11 + 1.3);
  const wave = Math.min(1.8, Math.max(0.55, breath));
  // 威胁每级直接抬高硬顶，开局仍由 70 的上限曲线控制，避免前 20 秒直接压满
  const capCeil = ENEMY_CAP_BASE + lv * THREAT_SPAWN_CAP;
  return {
    tier,
    interval: 1 / (spawnRate(elapsed, lv) * wave),
    // 同屏上限同样改为随时间的平滑曲线，避免每 20 秒跳一档
    cap: Math.min(capCeil, Math.round(70 + elapsed * 0.6)),
    // 与 Boss 同源曲线（1.22^分钟），增长速率按 ENEMY_HP_RAMP_SCALE 降为 0.9 倍；
    // 0 分钟基准额外 ×1.5：10 分钟约 9 倍。
    hpScale: ENEMY_HP_MUL * hpGrowth(elapsed, ENEMY_HP_RAMP_SCALE),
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

/** 敌人生成的数值输入：把场景 / 局内状态全部拍平成入参 */
export interface EnemySpawnInput {
  def: EnemyDef;
  /** 实际怪种：首领 / 精英会替换形态，行为参数仍按原 id 取 */
  kind: EnemyKindId;
  elite: boolean;
  elapsed: number;
  /** 跨局威胁 / 诅咒的生命倍率 */
  hpMul: number;
  /** 跨局威胁 / 诅咒的移速倍率 */
  speedMul: number;
  /** 玩家当前速度：首领追击速度以此为基准 */
  playerSpeed: number;
  /** 精英词缀的移速倍率（白板精英为 1） */
  affixSpeedMul?: number;
  /** 事件波附加的血量倍率与固定伤害加成 */
  eventScale?: { hpMul: number; dmgAdd: number };
}

export interface EnemySpawnStats {
  hp: number;
  speed: number;
  dmg: number;
  radius: number;
  xp: number;
  coins: number;
  /** 体型系数：同时作用于贴图缩放与碰撞半径 */
  size: number;
  /** 贴图缩放：非首领额外放大 ENEMY_DISPLAY_SCALE */
  displayScale: number;
}

/**
 * 敌人生成的纯数值推导：血量成长、精英 / 首领形态替换与事件加成都在这里结算。
 * 刷怪方法只负责取贴图、入对象池，数值一律走这一份口径，便于表驱动单测。
 */
export function enemySpawnStats(input: EnemySpawnInput): EnemySpawnStats {
  const { def, kind, elite, elapsed, hpMul, speedMul, playerSpeed } = input;
  const boss = kind === 'boss';
  const { hpScale, dmgAdd } = spawnTuning(elapsed);
  const eventScale = input.eventScale;
  const size = boss ? BOSS_SIZE : elite ? ELITE_SIZE : enemySize(def.hp);
  return {
    // 首领血量按出场时间累乘成长，并叠加威胁 / 诅咒的生命倍率
    hp: boss
      ? bossHp(elapsed, hpMul)
      : Math.round((elite ? ELITE_HP : def.hp) * hpScale * hpMul * (eventScale?.hpMul ?? 1)),
    speed: boss
      ? playerSpeed * speedMul
      : (elite ? ELITE_SPEED : def.speed) * speedMul * (input.affixSpeedMul ?? 1),
    dmg: boss
      ? BOSS_CONTACT_DMG
      : (elite ? ELITE_DMG : def.dmg) + dmgAdd + (eventScale?.dmgAdd ?? 0),
    radius: elite ? ELITE_RADIUS : def.radius * size,
    xp: boss ? 300 : elite ? ELITE_XP : def.xp,
    coins: boss ? 400 : elite ? ELITE_COINS : def.coins,
    size,
    displayScale: boss ? size : size * ENEMY_DISPLAY_SCALE,
  };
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
 * 新武器卡在卡池中的目标占比：share(t) = F + (S − F) · 2^(−t / 半衰期)。
 * 半衰期取 50 秒、下限 3%，整局平滑下坡不砸地板，后期仍保留可感知的新武器供给。
 * 中后段衰减快于同起点的 2 次方幂曲线，且处处可导、没有「到点封底」的折角。
 * 由占比反推权重：既不会被不断变多的升级轨卡稀释，也不会让新武器过易获得。
 */
export function newWeaponShare(elapsed: number): number {
  const t = Math.max(0, elapsed);
  return (
    NEW_WEAPON_SHARE_FLOOR +
    (NEW_WEAPON_SHARE_START - NEW_WEAPON_SHARE_FLOOR) * Math.pow(0.5, t / NEW_WEAPON_SHARE_HALF_LIFE)
  );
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
    countMul: 1 + t / EVENT_TUNING.countPeriod,
    hpMul: 1 + t / EVENT_TUNING.hpPeriod,
    dmgAdd: Math.floor(t / EVENT_TUNING.dmgPeriod),
  };
}

/**
 * 合围事件数量：5 分钟约 40 只、10 分钟约 60 只，按时间线性增长；
 * 威胁每级再 +5% 数量（与时间成长叠乘），实际刷怪仍受同屏空位限制。
 */
export function surroundCount(elapsed: number, threat = 0): number {
  const base = 20 + Math.max(0, elapsed) / 15;
  return Math.round(base * (1 + Math.max(0, threat) * EVENT_TUNING.threatCount));
}

/** 合围兵种构成：前期全是疾行者，2 分钟后逐步混入冲锋兽，10 分钟封顶 40% */
export function surroundChargerRatio(elapsed: number): number {
  const t = Math.max(0, elapsed);
  const { chargerStartAt, chargerFullAt, chargerMaxRatio } = EVENT_TUNING.surround;
  const progress = Math.min(
    1,
    Math.max(0, (t - chargerStartAt) / (chargerFullAt - chargerStartAt))
  );
  return progress * chargerMaxRatio;
}

/**
 * 多精英事件数量：3 只起步，之后每 3 分钟 +1，时间成长封顶 6 只；
 * 威胁每级再 +5%，绝对上限 10 只。
 */
export function eliteEventCount(elapsed: number, threat = 0): number {
  const cfg = EVENT_TUNING.elite;
  const byTime = Math.min(cfg.max, cfg.base + Math.floor(Math.max(0, elapsed) / cfg.growPeriod));
  const byThreat = Math.round(byTime * Math.max(0, threat) * cfg.threatRate);
  return Math.min(cfg.maxThreat, byTime + byThreat);
}

/**
 * 常规精英刷新间隔：时间越久越密（45 → 30 秒），威胁每级再缩短 10%，
 * 硬底 12 秒，防止高威胁后期精英连刷把同屏容量吃满。
 */
export function eliteInterval(elapsed: number, threat = 0): number {
  const base = Math.max(30, 45 - Math.floor(Math.max(0, elapsed) / 90) * 5);
  return Math.max(ELITE_INTERVAL_MIN, base / (1 + Math.max(0, threat) * ELITE_THREAT_RATE));
}

/** 多精英事件保底带词缀数量：开局 1 只，5 分钟后 2 只，其余随机 */
export function eliteEventGuaranteedAffixes(elapsed: number): number {
  const cfg = EVENT_TUNING.elite;
  return elapsed >= cfg.guaranteedLateAt ? cfg.guaranteedLate : cfg.guaranteed;
}

/** 事件类型定义在 types.ts，这里转出以保持既有导入路径 */
export type { EventKindId };

/** 当前时间可用的事件池（纯规则，刷怪与单测共用同一份解锁表） */
export function eventPool(elapsed: number): EventKindId[] {
  const all: EventKindId[] = ['surround', 'treasure', 'elite'];
  if (elapsed >= EVENT_SUPPLY_AT) all.push('supply');
  return all;
}

/** Boss 普通远程攻击弹速：固定为玩家当前移速的 200% */
