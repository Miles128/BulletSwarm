import type { RareCardDef, RareEffects } from './types';

/** 单张稀有卡固定出现概率：0.1%，与卡池里其他稀有卡的数量无关 */
export const RARE_CARD_CHANCE = 0.001;

/** 击杀首领掉落的专属抽卡券：四选一中稀有卡概率翻倍（0.1% → 0.2% / 张） */
export const BOSS_RARE_CHANCE_MUL = 2;

/** 一局开始时的稀有卡生效参数：全部为 0，表示未持有任何稀有卡 */
export function emptyRareEffects(): RareEffects {
  return {
    pickupRangeMul: 1,
    stillDelay: 0,
    stillRegenPct: 0,
    dashGuard: 0,
    dashGuardTime: 0,
    dashDistanceMul: 1,
    dashCharges: 1,
    dashCdMul: 1,
    thornDmg: 0,
    thornRadius: 0,
    thornCd: 0,
    thornCdMin: 0,
    dashBoltDmg: 0,
    dashBoltRadius: 0,
    executeThreshold: 0,
    executeHealPct: 0,
    shieldMax: 0,
    shieldRecharge: 0,
    shieldRechargeMin: 0,
    splashRatio: 0,
    splashRadius: 0,
    bountyElite: 0,
    bountyBoss: 0,
  };
}

/** 这张卡还能不能继续抽到：达到叠层上限后移出卡池 */
export function rareAvailable(def: RareCardDef, stacks: number): boolean {
  return stacks < def.maxStacks;
}

/**
 * 把一张稀有卡的效果合并进本局参数。
 * 可叠卡按各自的叠层规则结算（荆棘减冷却、护盾加层数减充能），其余取更优值。
 */
export function applyRareCardEffects(cur: RareEffects, def: RareCardDef): RareEffects {
  const e = def.effect;
  const next: RareEffects = { ...cur };
  if (e.pickupRangeMul !== undefined) next.pickupRangeMul *= e.pickupRangeMul;
  if (e.stillDelay !== undefined) next.stillDelay = Math.max(next.stillDelay, e.stillDelay);
  if (e.stillRegenPct !== undefined) next.stillRegenPct += e.stillRegenPct;
  if (e.dashGuard !== undefined) next.dashGuard = Math.max(next.dashGuard, e.dashGuard);
  if (e.dashGuardTime !== undefined) next.dashGuardTime = Math.max(next.dashGuardTime, e.dashGuardTime);
  if (e.dashDistanceMul !== undefined) next.dashDistanceMul *= e.dashDistanceMul;
  if (e.dashCharges !== undefined) next.dashCharges = Math.max(next.dashCharges, e.dashCharges);
  if (e.dashCdMul !== undefined) next.dashCdMul *= e.dashCdMul;
  if (e.thornDmg !== undefined) next.thornDmg = e.thornDmg;
  if (e.thornRadius !== undefined) next.thornRadius = e.thornRadius;
  if (e.thornCd !== undefined) {
    const min = e.thornCdMin ?? next.thornCdMin;
    next.thornCd = next.thornCd === 0 ? e.thornCd : Math.max(min, next.thornCd - (e.thornCdStep ?? 0));
    next.thornCdMin = min;
  }
  if (e.dashBoltDmg !== undefined) next.dashBoltDmg = e.dashBoltDmg;
  if (e.dashBoltRadius !== undefined) next.dashBoltRadius = e.dashBoltRadius;
  if (e.executeThreshold !== undefined) {
    next.executeThreshold = Math.max(next.executeThreshold, e.executeThreshold);
  }
  if (e.executeHealPct !== undefined) {
    next.executeHealPct = Math.max(next.executeHealPct, e.executeHealPct);
  }
  if (e.shieldMax !== undefined) {
    next.shieldMax = next.shieldMax === 0 ? e.shieldMax : next.shieldMax + (e.shieldPerStack ?? 0);
    next.shieldRechargeMin = e.shieldRechargeMin ?? next.shieldRechargeMin;
    next.shieldRecharge =
      next.shieldRecharge === 0
        ? (e.shieldRecharge ?? 0)
        : Math.max(next.shieldRechargeMin, next.shieldRecharge - (e.shieldRechargeStep ?? 0));
  }
  if (e.splashRatio !== undefined) next.splashRatio = Math.max(next.splashRatio, e.splashRatio);
  if (e.splashRadius !== undefined) next.splashRadius = Math.max(next.splashRadius, e.splashRadius);
  if (e.bountyElite !== undefined) next.bountyElite = Math.max(next.bountyElite, e.bountyElite);
  if (e.bountyBoss !== undefined) next.bountyBoss = Math.max(next.bountyBoss, e.bountyBoss);
  return next;
}

/**
 * 稀有卡在卡池中的权重：把「非稀有总权重 × 单张固定概率」换算成权重，
 * 保证每张稀有卡占单次抽卡的概率恒为 0.1%，少一张稀有卡不会改变其他卡的概率。
 */
export function rareWeight(baseWeight: number, rareCount: number, chanceMul = 1): number {
  const chance = RARE_CARD_CHANCE * Math.max(0, chanceMul);
  const denom = 1 - rareCount * chance;
  return denom > 0 ? (chance * baseWeight) / denom : baseWeight;
}

/** 处决者：普通 / 精英生命低于阈值时命中即斩杀（首领不参与） */
export function canExecute(hp: number, maxHp: number, threshold: number): boolean {
  return threshold > 0 && hp > 0 && maxHp > 0 && hp / maxHp < threshold;
}
