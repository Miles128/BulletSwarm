/** Boss 技能状态机编号：状态机、预警表与染色表共用 */
import { BOSS_ULT_CD_PER_THREAT, BOSS_ULT_PER_BOSS } from './constants';

export const BS = {
  IDLE: 0,
  CHARGE_WINDUP: 1,
  CHARGE_DASH: 2,
  RING_WINDUP: 3,
  FAN_WINDUP: 4,
  RIFT_WINDUP: 5,
  METEOR_WINDUP: 7,
  SWEEP_WINDUP: 8,
  SWEEP: 9,
  SOUL_WINDUP: 10,
  PHANTOM_WINDUP: 11,
  TWIN_WINDUP: 12,
  TERRAIN_LAVA: 13,
  TERRAIN_LIGHTNING: 14,
  TERRAIN_FLAME: 15,
  TERRAIN_POISON: 16,
  TERRAIN_BOULDER: 17,
} as const;

/** 首领常驻四招 */
const BASE_SKILLS: readonly number[] = [
  BS.CHARGE_WINDUP,
  BS.RING_WINDUP,
  BS.FAN_WINDUP,
  BS.RIFT_WINDUP,
];

/** 第 2 只首领起解锁的专属大招 */
const TIER2_SKILLS: readonly number[] = [BS.METEOR_WINDUP, BS.SWEEP_WINDUP];
/** 第 3 只起：两个地形大招（熔岩火墙 / 天罚落雷） */
const TIER3_SKILLS: readonly number[] = [BS.TERRAIN_LAVA, BS.TERRAIN_LIGHTNING];
/** 第 4 只起：地火喷口与追魂光球 */
const TIER4_SKILLS: readonly number[] = [BS.TERRAIN_FLAME, BS.SOUL_WINDUP];
/** 第 5 只起：幻影合击与双生幻影 */
const TIER5_SKILLS: readonly number[] = [BS.PHANTOM_WINDUP, BS.TWIN_WINDUP];
/** 第 6 只起：毒雾与滚石 */
const TIER6_SKILLS: readonly number[] = [BS.TERRAIN_POISON, BS.TERRAIN_BOULDER];

/** 专属大招分层：每多一只首领解锁一组，图鉴按此顺序展示，改分组即可同步 */
export const BOSS_ULTIMATE_TIERS: ReadonlyArray<readonly number[]> = [
  TIER2_SKILLS,
  TIER3_SKILLS,
  TIER4_SKILLS,
  TIER5_SKILLS,
  TIER6_SKILLS,
];

/** 专属大招的扁平解锁顺序：威胁每 +1 级、首领每 +1 只都沿这张表向后推进 */
const ULTIMATE_ORDER: readonly number[] = BOSS_ULTIMATE_TIERS.flat();

/** 专属大招集合：冷却缩短只作用于这些技能，常驻四招不受影响 */
export const BOSS_ULTIMATE_SKILLS: ReadonlySet<number> = new Set(ULTIMATE_ORDER);

/**
 * 专属大招的冷却倍率：威胁每提高 1 级，冷却 ×98%（逐级叠乘）。
 * 与首领序号无关，威胁 0 时为 1。
 */
export function bossUltimateCooldownMul(threat: number): number {
  return Math.pow(1 - BOSS_ULT_CD_PER_THREAT, Math.max(0, threat));
}

/**
 * 本次可抽取的技能牌组：常驻四招 + 按顺序解锁的专属大招。
 * 解锁数量 = (首领序号 - 1) × 每只首领 2 种 + 当前威胁等级 × 1，
 * 即威胁每提高 1 级就多一种大招，威胁越高首领招式越丰富。
 * bigLockOpen 为 false 表示大招仍在互斥冷却中，此时回退到常驻四招。
 */
export function bossSkillDeck(bossNo: number, bigLockOpen: boolean, threat = 0): number[] {
  const deck = [...BASE_SKILLS];
  if (!bigLockOpen) return deck;
  deck.push(...ULTIMATE_ORDER.slice(0, bossUnlockedSkillCount(bossNo, threat)));
  return deck;
}

/** 已解锁的专属大招数量：图鉴文案与牌组共用同一份计算 */
export function bossUnlockedSkillCount(bossNo: number, threat: number): number {
  return Math.max(0, (bossNo - 1) * BOSS_ULT_PER_BOSS + Math.max(0, threat));
}

/**
 * 地形大招对应的威胁事件 id：落点规划、预警与表现完全复用地形事件，
 * 只在数值上换成按首领序号成长的倍率。
 */
export const BOSS_TERRAIN_EVENT: Readonly<Record<number, string>> = {
  [BS.TERRAIN_LAVA]: 'lava_wall',
  [BS.TERRAIN_LIGHTNING]: 'lightning_storm',
  [BS.TERRAIN_FLAME]: 'flame_vent',
  [BS.TERRAIN_POISON]: 'poison_fog',
  [BS.TERRAIN_BOULDER]: 'boulder',
};
