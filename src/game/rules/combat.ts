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
export const circleRadiusMul = (areaMul: number): number => 1 + (areaMul - 1) * CIRCLE_RADIUS_RATIO;

/**
 * 环形刀刃环绕半径的折算率：线性射程 +10% 只让环绕半径 +5%（提升量的 50%）。
 * 环绕半径不是范围伤害，但持续贴身高频命中，避免射程卡把刀刃甩出屏幕。
 */
export const ORBIT_RADIUS_RATIO = 1 / 2;

/** 把线性射程倍率折算成环形刀刃环绕半径倍率（只取提升量的 50%） */
export const orbitRadiusMul = (areaMul: number): number => 1 + (areaMul - 1) * ORBIT_RADIUS_RATIO;

/** 回旋镖开火判定半径：射程的 2 倍，并吃全局射程倍率 */
export function boomerangEngageRange(range: number, areaMul: number): number {
  return range * areaMul * 2;
}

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

/**
 * 布雷落点：以「按朝向回推一秒」的身后位置为圆心，在半径 radius（地雷本体半径）的圆内随机撒点。
 * back 是一秒的位移距离（像素），玩家跑动时地雷就跟在身后。
 */
export function mineSpawnPoints(
  px: number,
  py: number,
  facing: number,
  back: number,
  count: number,
  radius: number,
  rand: () => number = Math.random
): Array<{ x: number; y: number }> {
  const cx = px - Math.cos(facing) * Math.max(0, back);
  const cy = py - Math.sin(facing) * Math.max(0, back);
  const r0 = Math.max(0, radius);
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < Math.max(0, count); i++) {
    // 圆内面积均匀：半径按 sqrt 抽样，避免落点全挤在圆心
    const a = rand() * Math.PI * 2;
    const d = r0 * Math.sqrt(rand());
    pts.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d });
  }
  return pts;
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
export function lifestealHeal(pool: number, budget: number): { heal: number; pool: number; budget: number } {
  const heal = Math.min(Math.floor(pool), Math.floor(budget));
  if (heal <= 0) return { heal: 0, pool, budget };
  return { heal, pool: 0, budget: budget - heal };
}

/** 伤害特效强度：随伤害按对数增长并封顶 1.8，保证高伤更醒目但不无限膨胀 */
export function damageFxIntensity(dmg: number): number {
  return Math.min(1.8, 0.6 + Math.log10(1 + Math.max(0, dmg)) * 0.2);
}

/** 导弹过载：每层伤害 +35% */
export function chargeBonusMul(stacks: number | undefined): number {
  if (!stacks || stacks <= 0) return 1;
  return 1 + stacks * 0.35;
}

/** 未进化导弹的飞行蓄势层数：每 0.25 秒 +1 层，不超过层数上限 */
export function chargeStacksAt(chargeT: number, chargeMax: number | undefined): number {
  if (!chargeMax || chargeMax <= 0) return 0;
  return Math.min(chargeMax, Math.floor(Math.max(0, chargeT) / 0.25));
}

/** 金币面额结算：诅咒金币倍率 × 连杀加成，取整后至少 1 金币 */
export function coinGain(value: number, coinMul: number, combo: number): number {
  return Math.max(1, Math.round(value * coinMul * (1 + comboCoinBonus(combo))));
}

/**
 * 漩涡牵引力度：首领完全免疫，精英只吃一半，普通怪全额。
 * 返回 0 表示该目标不会被拉动（但仍会受到持续伤害）。
 */
export function vortexPullScale(kind: string, bossNo: number): number {
  if (bossNo > 0) return 0;
  return kind === 'elite' ? 0.5 : 1;
}

/**
 * 漩涡单帧牵引位移：牵引速度 × 力度倍率 × dt，且最多推到距中心 4 像素处，
 * 避免越过中心后被反向甩出。已贴中心的敌人与免疫目标返回 0。
 */
export function vortexPullStep(pull: number, scale: number, dt: number, dist: number): number {
  if (scale <= 0 || dist <= 6) return 0;
  return Math.min(pull * scale * dt, dist - 4);
}

/** 破甲减益的增伤倍率：减益未过期时返回 1 + 破甲比例，否则为 1 */
export function vulnDamageMul(vulnMul: number, untilMs: number, nowMs: number): number {
  if (nowMs >= untilMs) return 1;
  return Math.max(1, vulnMul);
}

/**
 * 机关枪全向弹计数推进：remaining 是距离下一发全向弹还差几发，undefined 表示刚获得。
 * 每开一发射出一发消耗 1 次，消耗到 0 的那一发判定为 360° 全向弹，
 * 并在 [min, max] 内重新抽下一次间隔（含当发，例如抽到 4 即第 4 发为全向弹）。
 */
export function advanceOmniShot(
  remaining: number | undefined,
  min: number,
  max: number,
  roll: () => number = Math.random
): { remaining: number; omni: boolean } {
  const lo = Math.max(1, Math.floor(min));
  const hi = Math.max(lo, Math.floor(max));
  const draw = (): number => {
    const r = Math.min(0.999999, Math.max(0, roll()));
    return lo + Math.floor(r * (hi - lo + 1));
  };
  const current = remaining === undefined ? draw() : Math.max(1, Math.floor(remaining));
  const left = current - 1;
  if (left > 0) return { remaining: left, omni: false };
  return { remaining: draw(), omni: true };
}
