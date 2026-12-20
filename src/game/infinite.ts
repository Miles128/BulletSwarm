import { META_UPGRADES, ULTIMATES } from './config';
import { THREAT_XP_PER_POINT } from './constants';
import type { MetaProgress } from './meta';
import { threatXpForLevel } from './rules';
import type { MetaUpgradeDef } from './types';
import { ULTIMATE_MAX_CD_LEVEL } from './ultimates';

/**
 * 主页「无限模式」：不读写存档的沙盒对局。
 * 威胁固定为 Lv.20，局外升级按满级、大招全解锁满冷却计算，角色全部可用。
 */
export const INFINITE_THREAT_LEVEL = 20;

/** 无上限局外升级（体质 / 锋刃 / 学识 / 再生）在无限模式下假定的满级等级 */
export const INFINITE_UNCAPPED_LEVEL = 30;

/** 局外升级的满级等级：无上限项按无限模式假定等级封顶 */
export function metaMaxLevel(def: MetaUpgradeDef): number {
  return Number.isFinite(def.max) ? def.max : INFINITE_UNCAPPED_LEVEL;
}

/**
 * 基于当前存档派生一份「全满」的元进度视图：
 * 所有局外升级满级、全大招解锁并满冷却、威胁折算为 Lv.20；
 * 钱包 / 累计金币等展示字段沿用真实存档，且不修改传入对象。
 */
export function infiniteMeta(base: MetaProgress): MetaProgress {
  const xp = threatXpForLevel(INFINITE_THREAT_LEVEL);
  const upgrades: Record<string, number> = { ...base.upgrades };
  for (const def of META_UPGRADES) upgrades[def.id] = metaMaxLevel(def);
  const ultimateCdLevels: Record<string, number> = { ...base.ultimateCdLevels };
  for (const ult of ULTIMATES) ultimateCdLevels[ult.id] = ULTIMATE_MAX_CD_LEVEL;
  return {
    ...base,
    upgrades,
    ultimateUnlocks: ULTIMATES.map((u) => u.id),
    ultimateCdLevels,
    threatPoints: Math.floor(xp / THREAT_XP_PER_POINT),
    threatXpRemainder: xp % THREAT_XP_PER_POINT,
    stats: { ...base.stats },
    evolvedWeapons: [...base.evolvedWeapons],
    achievements: [...base.achievements],
    achievementLevels: { ...base.achievementLevels },
    weaponEvolveCounts: { ...base.weaponEvolveCounts },
    weaponDamage: { ...base.weaponDamage },
  };
}
