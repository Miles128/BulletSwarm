import {
  CHEST_CARD_WEIGHTS,
  CHEST_DROP_RATE,
  CHEST_HIT_DECAY,
  CHEST_UPGRADE_CHANCE,
  ELITE_CHEST_RATE,
  ELITE_DROP_RATE,
  ELITE_DROP_WEIGHTS,
  LEVEL_DROP_RATE,
  LEVEL_DROP_WEIGHTS,
  THREAT_DROP_RATE,
  TREASURE_DROP_WEIGHTS,
} from './constants';
import type { DropWeights } from './constants';
import type { EnemyKind } from './types';

export interface DropBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
}

export interface AttractConfig {
  /** 超过该时间自动磁吸（秒） */
  magnetAfter: number;
  /** 磁吸范围 */
  radius: number;
  /** 磁吸基础速度 */
  baseSpeed: number;
  /** 距离越近的加速系数 */
  speedGain: number;
  /** 拾取距离 */
  pickRadius: number;
  /** 磁吸速度倍率（金币与经验已合并为同一件掉落） */
  speedMul?: number;
}

/**
 * 推进一个掉落物的运动，返回是否进入拾取距离。
 * 在 magnetAfter 秒内自由漂移并阻尼，之后或进入磁吸范围时飞向目标。
 */
export function stepDrop(
  item: DropBody,
  dt: number,
  target: { x: number; y: number },
  cfg: AttractConfig
): boolean {
  item.t += dt;
  const dx = target.x - item.x;
  const dy = target.y - item.y;
  const d = Math.hypot(dx, dy) || 1;

  if (item.t > cfg.magnetAfter || d < cfg.radius) {
    const speed =
      (cfg.baseSpeed + (cfg.radius - Math.min(cfg.radius, d)) * cfg.speedGain) * (cfg.speedMul ?? 1);
    item.x += (dx / d) * speed * dt;
    item.y += (dy / d) * speed * dt;
  } else {
    item.x += item.vx * dt;
    item.y += item.vy * dt;
    item.vx *= 1 - 3 * dt;
    item.vy *= 1 - 3 * dt;
  }

  return d < cfg.pickRadius;
}

/** 怪物宝物类型：回血 / 属性宝石 / 额外金币 / 抽奖宝箱 / 额外抽卡机会 */
export type PickupKind = 'heal' | 'gem' | 'coins' | 'chest' | 'draw';

/** 空投补给固定内容：2 份回血 + 1 颗属性宝石 + 1 次抽卡 */
export const SUPPLY_DROPS: readonly PickupKind[] = ['heal', 'heal', 'gem', 'draw'];

export interface SpecialDrop {
  kind: PickupKind;
  /** 相对敌人位置的偏移 */
  dx: number;
  dy: number;
}

/** 普通怪掉落等级：基础生命与收益越大，等级越高、掉率越高 */
export const ENEMY_DROP_LEVEL: Readonly<Partial<Record<EnemyKind, number>>> = {
  runner: 1,
  slime: 1,
  bomber: 2,
  charger: 2,
  caster: 3,
  mortar: 3,
  tank: 3,
  brute: 4,
  pouncer: 3,
  thunder: 3,
  bulwark: 4,
  stalker: 4,
  flame: 4,
};

/** 首领固定 6 件：3 宝石 + 1 大额金币 + 1 抽奖宝箱 + 1 抽卡机会（机制页文案据此生成） */
export const BOSS_DROPS: readonly PickupKind[] = ['gem', 'gem', 'gem', 'coins', 'chest', 'draw'];

const TAU = Math.PI * 2;

/** 把一组掉落按圆形均匀散开，避免同一格叠在一起看不清 */
function ringDrops(kinds: readonly PickupKind[], radius: number): SpecialDrop[] {
  return kinds.map((kind, i) => {
    const a = (i / kinds.length) * TAU;
    return { kind, dx: Math.cos(a) * radius, dy: Math.sin(a) * radius };
  });
}

/** 按权重抽一件掉落；权重表中的宝石已按 75% 折算 */
export function pickDropKind(w: DropWeights, roll: () => number = Math.random): PickupKind {
  const r = roll() * 100;
  let acc = w.heal;
  if (r < acc) return 'heal';
  acc += w.gem;
  if (r < acc) return 'gem';
  acc += w.coin;
  if (r < acc) return 'coins';
  return 'draw';
}

/** 威胁对非首领怪物宝物掉落的累乘衰减：每级 ×0.96 */
export function dropChanceMul(threat = 0): number {
  return Math.pow(1 - THREAT_DROP_RATE, Math.max(0, Math.floor(threat)));
}

/**
 * 掉落决策（不含普通金币 / 经验）：
 * - 普通怪按掉落等级走总掉率与条件权重，并额外掷一次抽奖宝箱
 * - 精英 30% 掉一件，另掷 4.2% 宝箱
 * - 宝箱虫必掉：1 宝石 + 1 抽奖宝箱 + 2 次额外抽取
 * - 首领必掉 6 件固定组合
 * 非首领怪物的整体掉率随威胁等级累乘下降（首领不受影响）。
 */
export function specialDrops(
  kind: EnemyKind,
  roll: () => number = Math.random,
  threat = 0,
  dropMul = 1
): SpecialDrop[] {
  if (kind === 'boss') return ringDrops(BOSS_DROPS, 34);
  const rateMul = dropChanceMul(threat) * dropMul;
  if (kind === 'treasure') {
    // 宝箱虫属于非首领怪，威胁高时整包宝物按概率落空
    if (rateMul < 1 && roll() > rateMul) return [];
    return [
      { kind: 'gem', dx: 0, dy: 0 },
      ...ringDrops(
        ['chest', pickDropKind(TREASURE_DROP_WEIGHTS, roll), pickDropKind(TREASURE_DROP_WEIGHTS, roll)],
        18
      ),
    ];
  }
  const out: SpecialDrop[] = [];
  if (kind === 'elite') {
    if (roll() <= ELITE_DROP_RATE * rateMul) {
      out.push({ kind: pickDropKind(ELITE_DROP_WEIGHTS, roll), dx: 0, dy: 0 });
    }
    if (roll() <= ELITE_CHEST_RATE * rateMul) out.push({ kind: 'chest', dx: 0, dy: 0 });
    return out;
  }
  const lv = ENEMY_DROP_LEVEL[kind];
  if (!lv) return [];
  if (roll() <= LEVEL_DROP_RATE[lv - 1] * rateMul) {
    out.push({ kind: pickDropKind(LEVEL_DROP_WEIGHTS[lv - 1], roll), dx: 0, dy: 0 });
  }
  // 抽奖宝箱独立成一次判定：不受局外加成影响，只吃威胁衰减
  if (roll() <= CHEST_DROP_RATE[lv - 1] * rateMul) out.push({ kind: 'chest', dx: 0, dy: 0 });
  return out;
}

/** 抽奖宝箱的结算结果：属性卡或若干张升级卡 */
export interface ChestResult {
  /** 8% 分支：一张局内属性卡 */
  upgrade: boolean;
  /** 抽中的升级卡张数，0 表示这一箱空了 */
  cards: number;
}

/** 第 n 次开箱的抽中概率（n 从 0 开始）：100% / 50% / 25% … */
export function chestHitChance(opened: number): number {
  return Math.pow(CHEST_HIT_DECAY, Math.max(0, Math.floor(opened)));
}

/**
 * 开箱结算：先掷 8% 属性卡，再按 0.5^n 判定是否抽中升级卡，
 * 抽中后按 70 / 25 / 5 的权重给 1-3 张。概率不受局外加成影响。
 */
export function rollChest(opened: number, roll: () => number = Math.random): ChestResult {
  if (roll() < CHEST_UPGRADE_CHANCE) return { upgrade: true, cards: 0 };
  if (roll() >= chestHitChance(opened)) return { upgrade: false, cards: 0 };
  const r = roll() * 100;
  let acc = 0;
  for (let i = 0; i < CHEST_CARD_WEIGHTS.length; i++) {
    acc += CHEST_CARD_WEIGHTS[i];
    if (r < acc) return { upgrade: false, cards: i + 1 };
  }
  return { upgrade: false, cards: 1 };
}

/**
 * 额外金币面额：按怪物档次给基础值，并随局内时间成长。
 * 最终进账还会乘诅咒金币倍率与连杀加成，由 GameScene 结算。
 */
export function coinPouchValue(kind: EnemyKind, elapsed: number): number {
  const minutes = Math.max(0, elapsed) / 60;
  if (kind === 'boss') return Math.round(120 + 20 * minutes);
  if (kind === 'elite') return Math.round(40 + 8 * minutes);
  if (kind === 'treasure') return Math.round(30 + 6 * minutes);
  const lv = ENEMY_DROP_LEVEL[kind] ?? 2;
  return lv >= 3 ? Math.round(20 + 5 * minutes) : Math.round(12 + 3 * minutes);
}

/** 金币面额达到该值的怪（重甲 / 铁甲 / 宝箱 / 精英 / 首领）在合并金币之外额外散落金币 */
export const COIN_SPLIT_THRESHOLD = 3;

export interface CoinDropPlan {
  /** 主掉落物数量 */
  merged: number;
  /** 主掉落物面额 */
  mergedValue: number;
  /** 额外散落的单枚金币数量 */
  extra: number;
}

/**
 * 金币掉落拆分：小额整份装进一枚（经验也挂在上面），
 * 大额（≥ COIN_SPLIT_THRESHOLD）本体只留 1 枚，其余拆成单枚散落，保留开箱式金币雨。
 * 保持原有口径：小额掉落物数量与单枚面额同取 n。
 */
export function coinDropPlan(n: number): CoinDropPlan {
  if (n >= COIN_SPLIT_THRESHOLD) return { merged: 1, mergedValue: 1, extra: n - 1 };
  return { merged: n, mergedValue: n, extra: 0 };
}

/** 属性宝石可加成的单属性 */
export type GemStat = 'dmg' | 'atkSpeed' | 'hp' | 'critDmg' | 'area' | 'crit';

export interface GemStatDef {
  id: GemStat;
  name: string;
  w: number;
}

/** 宝石属性权重：删掉与伤害同乘区的武攻、无意义的磁力后重新归一 */
export const GEM_STATS: readonly GemStatDef[] = [
  { id: 'dmg', name: '伤害', w: 25 },
  { id: 'atkSpeed', name: '攻速', w: 25 },
  { id: 'hp', name: '生命', w: 15 },
  { id: 'critDmg', name: '暴伤', w: 13 },
  { id: 'area', name: '射程', w: 12 },
  { id: 'crit', name: '暴击率', w: 10 },
];

/** 抽一颗宝石的加成属性 */
export function pickGemStat(roll: () => number = Math.random): GemStatDef {
  let total = 0;
  for (const g of GEM_STATS) total += g.w;
  let r = roll() * total;
  for (const g of GEM_STATS) {
    r -= g.w;
    if (r <= 0) return g;
  }
  return GEM_STATS[GEM_STATS.length - 1];
}
