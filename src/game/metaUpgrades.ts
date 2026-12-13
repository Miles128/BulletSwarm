import { META_UPGRADE_BY_ID } from './config';
import { saveMeta } from './meta';
import type { MetaProgress } from './meta';
import type { MetaUpgradeDef } from './types';

/**
 * 局外金币升级：价格 = baseCost × growth ^ 当前等级（向上取整到整数）。
 * 效果由 GameScene 在开局重置时读取，数值全部来自 src/data/meta-upgrades.json。
 */

/** 当前等级（缺省 0） */
export const metaLevel = (meta: MetaProgress, id: string): number => meta.upgrades[id] ?? 0;

/** 下一级价格；已满级返回 0 */
export function metaUpgradeCost(def: MetaUpgradeDef, lv: number): number {
  if (lv >= def.max) return 0;
  return Math.round(def.baseCost * Math.pow(def.growth, lv));
}

/** 购买一级：余额不足或已满级返回 null，成功后就地扣除钱包并落盘 */
export function buyMetaUpgrade(meta: MetaProgress, id: string): MetaProgress | null {
  const def = META_UPGRADE_BY_ID.get(id);
  if (!def) return null;
  const lv = metaLevel(meta, id);
  if (lv >= def.max) return null;
  const cost = metaUpgradeCost(def, lv);
  if (meta.wallet < cost) return null;
  meta.wallet -= cost;
  meta.upgrades[id] = lv + 1;
  saveMeta(meta);
  return meta;
}
