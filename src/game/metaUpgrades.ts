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
 * 局外升级卡片效果文案：当前累计 + 每级增量压成一句，属性名只出现一次。
 * 0 级省略「+0%」，只展示每级效果；数值口径与 metaBonusTotals 一致。
 */
export function metaUpgradeText(def: MetaUpgradeDef, lv: number): string {
  const per = Math.round(def.value * 100);
  const cur = Math.round(def.value * lv * 100);
  const merge = (label: string, curText: string, perText: string): string =>
    lv > 0 ? `${label} ${curText} · 每级 ${perText}` : `${label} 每级 ${perText}`;
  switch (def.stat) {
    case 'hp':
      return merge('生命上限', `+${cur}%`, `+${per}%`);
    case 'dmg':
      return merge('全局伤害', `+${cur}%`, `+${per}%`);
    case 'speed':
      return merge('移动速度', `+${cur}%`, `+${per}%`);
    case 'xp':
      return merge('经验获取', `+${cur}%`, `+${per}%`);
    case 'cd':
      return merge('攻击间隔', `−${cur}%`, `−${per}%（下限 40%）`);
    case 'dmgTaken':
      return merge('受伤', `−${cur}%`, `−${per}%（上限 90%）`);
    case 'loot':
      return merge('宝物掉率', `+${cur}%`, `+${per}%（首领固定掉落不变）`);
    case 'card':
      return merge(
        '开局属性卡',
        `+${Math.round(def.value * lv)} 张`,
        `+${Math.round(def.value)} 张（卡池满后回血）`
      );
    case 'revive':
      return merge(
        '每局免死',
        `${Math.round(def.value * lv)} 次`,
        `+${Math.round(def.value)} 次（回血 35%）`
      );
    case 'startCard': {
      const cards = Math.floor(lv / 10);
      const chance = (lv % 10) * 10;
      const curText =
        cards > 0 ? `${cards} 张${chance > 0 ? ` + ${chance}%` : ''}` : `${chance}%`;
      return merge('开局抽卡', curText, '10%（10 级必得 1 张）');
    }
    case 'pick5': {
      if (lv <= 0) return `升级 ${OPTION_COUNT} 选一 · 每级 10% 多抽 1 张（10 级保底）`;
      const cards = OPTION_COUNT + Math.floor(lv / 10);
      const chance = (lv % 10) * 10;
      const curText = chance > 0 ? `${cards} 选一 + ${chance}% 多抽 1 张` : `${cards} 选一`;
      return `升级 ${curText} · 每级 10%（10 级保底）`;
    }
    case 'regen': {
      const total = Math.round(def.value * lv * 100) / 100;
      const step = Math.round(def.value * 100) / 100;
      return merge('每 4 秒回血', `${total} 点`, `+${step} 点`);
    }
  }
}
