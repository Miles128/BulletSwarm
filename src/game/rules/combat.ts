
import {
  COMBO_COIN_GAIN,
  COMBO_COIN_MAX,
  COMBO_COIN_STEP,
  COMBO_XP_GAIN,
  COMBO_XP_MAX,
  COMBO_XP_STEP,
  LEECH_CAP_PER_STACK,
  LEECH_KILL_RATIO,
  MINE_EXTRA_DMG_PENALTY,
} from '../constants';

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

/**
 * 环形刀刃的接触判定：同一段连续接触只结算一次伤害。
 * 刀锋离开后再扫到同一只怪才算新命中，命中频率由旋速、刀锋数量与攻速决定。
 */
export function orbitContactNew(lastFrame: number, frame: number): boolean {
  return lastFrame !== frame && lastFrame !== frame - 1;
}

/** 连锁闪电每跳的伤害系数：逐跳 ×0.8，避免 11 跳叠加成指数级群伤 */
export const CHAIN_HOP_FALLOFF = 0.8;

/** 第 hop 跳的伤害倍率（hop=0 为首个目标） */
export const chainHopMul = (hop: number): number => CHAIN_HOP_FALLOFF ** Math.max(0, hop);

/** 连环布雷的单雷伤害倍率：随雷数线性衰减，不做累乘（5 颗时每颗 60%） */
export function mineDmgScale(count: number): number {
  return Math.max(0.1, 1 - MINE_EXTRA_DMG_PENALTY * Math.max(0, count - 1));
}

/**
 * 布雷方位角：多颗雷按圆周均分后再各自抖动半个间隔，
 * 保证同一次布雷彼此拉开、不会叠成一堆，同时保留随机感。
 */
export function mineSpreadAngles(count: number, rand: () => number = Math.random): number[] {
  if (count <= 0) return [];
  const step = (Math.PI * 2) / count;
  const base = rand() * Math.PI * 2;
  const angles: number[] = [];
  for (let i = 0; i < count; i++) {
    // 单颗雷只靠随机起点覆盖全圆，多颗雷才需要抖动
    const jitter = count > 1 ? (rand() - 0.5) * step * 0.5 : 0;
    angles.push(base + step * i + jitter);
  }
  return angles;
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
export function rollDamage(
  base: number,
  mods: CombatMods,
  roll: () => number = Math.random
): DamageResult {
  const crit = roll() < mods.critChance;
  let dmg = base * (1 + mods.dmgBonus);
  if (crit) dmg *= mods.critMult;
  return { dmg: Math.max(1, Math.round(dmg)), crit };
}

/** 连杀金币加成：每 10 连 +10%，上限 +100% */
export const comboCoinBonus = (combo: number): number =>
  Math.min(COMBO_COIN_MAX, Math.floor(combo / COMBO_COIN_STEP) * COMBO_COIN_GAIN);

/** 连杀经验加成：每 20 连 +5%，上限 +50% */
export const comboXpBonus = (combo: number): number =>
  Math.min(COMBO_XP_MAX, Math.floor(combo / COMBO_XP_STEP) * COMBO_XP_GAIN);

/** 减伤卡叠乘：每层把受伤倍率再乘一次，保留 0.1 下限 */
export function dmgTakenAfterStack(current: number, perStack: number): number {
  return Math.max(0.1, current * (1 - perStack));
}

/** 吸血每秒回血上限：层数 × 最大生命的 1% */
export function lifestealCap(maxHp: number, stacks: number): number {
  return maxHp * LEECH_CAP_PER_STACK * Math.max(0, stacks);
}

/** 击杀回血：每层回复「初始生命」的 0.2%，不随升级后的生命上限成长；精英 / 首领按倍率加成 */
export function lifestealKillHeal(baseHp: number, stacks: number, mult = 1): number {
  return baseHp * LEECH_KILL_RATIO * Math.max(0, stacks) * mult;
}

/** 回血额度按秒恢复，最多攒满 1 秒的额度（防止长时间不挨打攒出爆发） */
export function lifestealAccrue(budget: number, cap: number, dt: number): number {
  return Math.min(cap, budget + cap * Math.max(0, dt));
}

/**
 * 结算血池：攒够 1 点才回血，单次不超过剩余额度；
 * 溢出血池直接丢弃，避免下次额度恢复时瞬间爆发。
 */
export function lifestealHeal(
  pool: number,
  budget: number
): { heal: number; pool: number; budget: number } {
  const heal = Math.min(Math.floor(pool), Math.floor(budget));
  if (heal <= 0) return { heal: 0, pool, budget };
  return { heal, pool: 0, budget: budget - heal };
}

/** 伤害特效强度：随伤害按对数增长并封顶 1.8，保证高伤更醒目但不无限膨胀 */
export function damageFxIntensity(dmg: number): number {
  return Math.min(1.8, 0.6 + Math.log10(1 + Math.max(0, dmg)) * 0.2);
}

/** 导弹过载：命中瞬间按层数上限全额生效（不需要飞行时间蓄势），每层 +35% */
export function chargeBonusMul(chargeMax: number | undefined): number {
  if (!chargeMax || chargeMax <= 0) return 1;
  return 1 + chargeMax * 0.35;
}

/** 金币面额结算：诅咒金币倍率 × 连杀加成，取整后至少 1 金币 */
export function coinGain(value: number, coinMul: number, combo: number): number {
  return Math.max(1, Math.round(value * coinMul * (1 + comboCoinBonus(combo))));
}


