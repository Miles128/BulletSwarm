import { ULTIMATE_BY_ID } from './config';
import { saveMeta } from './meta';
import type { MetaProgress } from './meta';
import {
  ULT_CD_BASE,
  ULT_CD_COST_BASE,
  ULT_CD_COST_GROWTH,
  ULT_CD_FLOOR,
  ULT_CD_STEP,
  ULT_UNLOCK_COST,
} from './constants';
import type { UltimateKindId } from './types';

/**
 * 大招的局外养成：解锁、冷却强化与开始页选择。
 * 解锁与强化都消耗钱包金币，选择结果单独存 localStorage，和皮肤一样跨局沿用。
 */

/** 冷却强化等级上限：从 180 秒压到 60 秒需要 12 级 */
export const ULTIMATE_MAX_CD_LEVEL = Math.ceil((ULT_CD_BASE - ULT_CD_FLOOR) / ULT_CD_STEP);

/** 是否已解锁 */
export const ultimateUnlocked = (meta: MetaProgress, id: string): boolean =>
  meta.ultimateUnlocks.includes(id);

/** 当前冷却强化等级（未解锁或旧存档缺省为 0） */
export const ultimateCdLevel = (meta: MetaProgress, id: string): number =>
  meta.ultimateCdLevels[id] ?? 0;

/** 下一级冷却强化价格：2500 起，每级 ×1.25，向上取整到 10 金币 */
export function ultimateCdCost(level: number): number {
  return Math.ceil((ULT_CD_COST_BASE * Math.pow(ULT_CD_COST_GROWTH, Math.max(0, level))) / 10) * 10;
}

/** 购买解锁：余额不足或已解锁返回 null，成功后就地扣除钱包并落盘 */
export function buyUltimate(meta: MetaProgress, id: UltimateKindId): MetaProgress | null {
  if (!ULTIMATE_BY_ID.has(id) || ultimateUnlocked(meta, id)) return null;
  if (meta.wallet < ULT_UNLOCK_COST) return null;
  meta.wallet -= ULT_UNLOCK_COST;
  meta.ultimateUnlocks.push(id);
  saveMeta(meta);
  return meta;
}

/** 冷却强化一级：未解锁、已满级或余额不足返回 null */
export function upgradeUltimateCd(meta: MetaProgress, id: UltimateKindId): MetaProgress | null {
  if (!ultimateUnlocked(meta, id)) return null;
  const lv = ultimateCdLevel(meta, id);
  if (lv >= ULTIMATE_MAX_CD_LEVEL) return null;
  const cost = ultimateCdCost(lv);
  if (meta.wallet < cost) return null;
  meta.wallet -= cost;
  meta.ultimateCdLevels[id] = lv + 1;
  saveMeta(meta);
  return meta;
}

const CHOICE_KEY = 'bulletswarm.ultimate.v1';

/** 读取开始页选择的大招：未选择或数据已失效时返回 null */
export function loadUltimateChoice(): UltimateKindId | null {
  try {
    const v = localStorage.getItem(CHOICE_KEY);
    const hit = ULTIMATE_BY_ID.get(v ?? '');
    if (hit) return hit.id;
  } catch {
    // 隐私模式下 localStorage 可能不可用，忽略即可
  }
  return null;
}

export function saveUltimateChoice(id: UltimateKindId | null): void {
  try {
    if (id) localStorage.setItem(CHOICE_KEY, id);
    else localStorage.removeItem(CHOICE_KEY);
  } catch {
    // 同上
  }
}
