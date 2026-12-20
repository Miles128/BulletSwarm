import { META_UPGRADES } from '../game/config';
import type { MetaProgress } from '../game/meta';
import type { MetaUpgradeDef } from '../game/types';
import { metaLevel, metaUpgradeCost, metaUpgradeText } from '../game/metaUpgrades';
import { metaMaxLevel } from '../game/infinite';
import { threatProgress, threatScaling, threatTotalXp, threatXpPerRun } from '../game/rules';
import { fmtNum } from './dom';
import { META_ART, spriteSpan } from './sprites';

/** 强化分组：按作用归类，未列出的 id 落到「经济与成长」 */
const MUP_GROUPS: ReadonlyArray<{ title: string; ids: readonly string[] }> = [
  { title: '生存', ids: ['vitality', 'regen', 'resist', 'undying'] },
  { title: '输出', ids: ['edge', 'haste', 'multipick', 'swift'] },
  { title: '经济与成长', ids: ['study', 'headstart', 'legacy', 'loot'] },
];

/** 局外升级格：图标 + 等级 / 效果（当前累计 · 每级增量）+ 下一级价格，余额不足或满级置灰 */
const metaCard = (def: MetaUpgradeDef, m: MetaProgress, infinite: boolean): string => {
  const maxLv = metaMaxLevel(def);
  const lv = infinite ? maxLv : metaLevel(m, def.id);
  const maxed = infinite || lv >= def.max;
  const cost = maxed ? 0 : metaUpgradeCost(def, lv);
  const afford = !maxed && m.wallet >= cost;
  const lvText = infinite || Number.isFinite(def.max) ? `${lv}/${maxLv}` : `${lv}`;
  // 两行栅格：名称+价格 / 效果；效果文案合并了当前累计与每级增量，长度控制在两行内
  return `<button class="mup ${maxed ? 'maxed' : ''}" data-up="${def.id}" ${afford ? '' : 'disabled'}>
    <span class="mi">${spriteSpan(META_ART[def.id]) || def.icon}</span>
    <b class="mn">${def.name}<i>Lv.${lvText}</i></b>
    <span class="mc">${maxed ? '已满级' : `${fmtNum(cost)} 金币`}</span>
    <i class="md">${metaUpgradeText(def, lv)}</i>
  </button>`;
};

/** 升级页：威胁进度卡 + 按作用分组的局外强化格；infinite 时全部按满级只读展示 */
export function upgradePane(m: MetaProgress, infinite = false): string {
  const { level: threat, into, need } = threatProgress(threatTotalXp(m.threatPoints, m.threatXpRemainder));
  const ts = threatScaling(threat);
  const pct = (mul: number): number => Math.round((mul - 1) * 100);
  const percent = Math.min(100, Math.round((into / need) * 100));
  // 局数换算：单局约得 threatXpPerRun 原始经验，与升级门槛共用同一收益成长
  const perRun = threatXpPerRun(threat);
  const remain = (Math.max(0, need - into) / perRun).toFixed(1);
  return `<div class="threat-card">
      <div class="threat-head">
        <b>威胁 Lv.${threat}</b>
        <span>${infinite ? '无限模式 · 威胁固定等级' : `进度 ${percent}% · 还差 ${remain} 局升级`}</span>
      </div>
      ${infinite ? '' : `<div class="tbar"><i style="width:${percent}%"></i></div>`}
      <div class="tbadges">
        <span class="tbadge">敌人生命 +${pct(ts.hp)}%</span>
        <span class="tbadge">敌人伤害 +${pct(ts.dmg)}%</span>
        <span class="tbadge">刷怪速率 +${pct(ts.spawn)}%</span>
      </div>
    </div>
    <div class="mup-groups">${MUP_GROUPS.map((group) => {
      const defs = META_UPGRADES.filter((d) => group.ids.includes(d.id));
      return `<div class="mup-group">
        <h4>${group.title}</h4>
        <div class="mup-grid">${defs.map((def) => metaCard(def, m, infinite)).join('')}</div>
      </div>`;
    }).join('')}</div>`;
}
