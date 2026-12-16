import { META_UPGRADE_BY_ID, META_UPGRADES } from './config';
import { saveMeta } from './meta';
import type { MetaProgress } from './meta';
import type { MetaStat, MetaUpgradeDef } from './types';
import { OPTION_COUNT } from './upgrades';

/**
 * 局外金币升级：默认价格 = baseCost × growth ^ 当前等级；
 * 配置了 costStep 的项改用线性曲线 baseCost + costStep × 当前等级（均向上取整到整数）。
 * 效果由 GameScene 在开局重置时读取，数值全部来自 src/data/meta-upgrades.json。
 */

/** 当前等级（缺省 0） */
export const metaLevel = (meta: MetaProgress, id: string): number => meta.upgrades[id] ?? 0;

/** 下一级价格；已满级返回 0 */
export function metaUpgradeCost(def: MetaUpgradeDef, lv: number): number {
  if (lv >= def.max) return 0;
  if (def.costStep !== undefined) return Math.round(def.baseCost + def.costStep * lv);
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

/** 局外升级的累计加成：键与 meta-upgrades.json 的 stat 一一对应 */
export type MetaBonus = Record<MetaStat, number>;

/**
 * 汇总所有局外升级的累计加成。
 * 局内开局数值与开始页面板文案共用这一份口径，避免两处各写一套 stat 分支。
 */
export function metaBonusTotals(meta: MetaProgress): MetaBonus {
  const out: MetaBonus = {
    hp: 0,
    dmg: 0,
    speed: 0,
    xp: 0,
    cd: 0,
    card: 0,
    startCard: 0,
    revive: 0,
    pick5: 0,
    regen: 0,
    dmgTaken: 0,
    loot: 0,
  };
  for (const def of META_UPGRADES) {
    const lv = metaLevel(meta, def.id);
    if (lv <= 0) continue;
    out[def.stat] += def.value * lv;
  }
  return out;
}

/**
 * 累计加成的展示文案：数值口径来自 metaBonusTotals 的 sum；
 * startCard 需要等级本身（每 10 级多 1 张，余数按概率）。
 */
export function metaStatText(stat: MetaStat, sum: number, lv: number): string {
  const pct = Math.round(sum * 100);
  switch (stat) {
    case 'hp':
      return `累计 生命上限 +${pct}%`;
    case 'dmg':
      return `累计 全局伤害 +${pct}%`;
    case 'speed':
      return `累计 移动速度 +${pct}%`;
    case 'xp':
      return `累计 经验获取 +${pct}%`;
    case 'cd':
      return `累计 攻击间隔 −${pct}%`;
    case 'card':
      return `累计 开局属性卡 +${Math.round(sum)} 张`;
    case 'startCard':
      return `累计 开局抽卡 ${Math.floor(lv / 10)} 张 + ${(lv % 10) * 10}% 概率`;
    case 'revive':
      return `累计 每局免死 ${Math.round(sum)} 次`;
    case 'pick5': {
      // 每 10 级折 1 张保底，余数按 10% 一档折算概率
      const cards = OPTION_COUNT + Math.floor(lv / 10);
      const chance = (lv % 10) * 10;
      return chance > 0
        ? `累计 升级 ${cards} 选一 + ${chance}% 概率多 1 张`
        : `累计 升级 ${cards} 选一`;
    }
    case 'regen':
      return `累计 每 4 秒回复 ${Math.round(sum * 100) / 100} 点生命`;
    case 'dmgTaken':
      return `累计 受伤 −${pct}%`;
    case 'loot':
      return `累计 宝物掉率 +${pct}%`;
  }
}
