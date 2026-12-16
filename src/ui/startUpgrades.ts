import { META_UPGRADES } from '../game/config';
import type { MetaProgress } from '../game/meta';
import type { MetaUpgradeDef } from '../game/types';
import { metaLevel, metaStatText, metaUpgradeCost } from '../game/metaUpgrades';
import { threatProgress, threatScaling } from '../game/rules';
import { THREAT_POINTS_PER_RUN } from '../game/constants';
import { fmtNum } from './dom';
import { META_ART, spriteSpan } from './sprites';

/** 局外升级累计加成文案：数值与局内结算共用 metaUpgrades.ts 的同一份口径 */
const metaTotalText = (def: MetaUpgradeDef, lv: number): string =>
  metaStatText(def.stat, def.value * lv, lv);

/** 强化分组：按作用归类，未列出的 id 落到「经济与成长」 */
const MUP_GROUPS: ReadonlyArray<{ title: string; ids: readonly string[] }> = [
  { title: '生存', ids: ['vitality', 'regen', 'resist', 'undying'] },
  { title: '输出', ids: ['edge', 'haste', 'multipick', 'swift'] },
  { title: '经济与成长', ids: ['study', 'headstart', 'legacy', 'loot'] },
];

/** 局外升级格：图标 + 等级 / 说明 / 累计加成 + 下一级价格，余额不足或满级置灰 */
const metaCard = (def: MetaUpgradeDef, m: MetaProgress): string => {
  const lv = metaLevel(m, def.id);
  const maxed = lv >= def.max;
  const cost = metaUpgradeCost(def, lv);
  const afford = !maxed && m.wallet >= cost;
  const lvText = Number.isFinite(def.max) ? `${lv}/${def.max}` : `${lv}`;
  // 三行压成「名称+价格 / 说明 / 累计」三段栅格：说明与累计换行占满整行，卡高固定在一行文字量
  return `<button class="mup ${maxed ? 'maxed' : ''}" data-up="${def.id}" ${afford ? '' : 'disabled'}>
    <span class="mi">${spriteSpan(META_ART[def.id]) || def.icon}</span>
    <b class="mn">${def.name}<i>Lv.${lvText}</i></b>
    <span class="mc">${maxed ? '已满级' : `${fmtNum(cost)} 金币`}</span>
    <i class="md">${def.desc}</i>
    <em class="mt">${metaTotalText(def, lv)}</em>
  </button>`;
};

/** 升级页：威胁进度卡 + 按作用分组的局外强化格 */
export function upgradePane(m: MetaProgress): string {
  const { level: threat, into, need } = threatProgress(m.threatPoints);
  const ts = threatScaling(threat);
  const pct = (mul: number): number => Math.round((mul - 1) * 100);
  const percent = Math.min(100, Math.round((into / need) * 100));
  // 局数换算：单局约得 THREAT_POINTS_PER_RUN × 刷怪倍率 点（威胁越高单局经验越多）
  const perRun = THREAT_POINTS_PER_RUN * ts.spawn;
  const remain = (Math.max(0, need - into) / perRun).toFixed(1);
  return `<div class="threat-card">
      <div class="threat-head">
        <b>威胁 Lv.${threat}</b>
        <span>进度 ${percent}% · 还差 ${remain} 局升级</span>
      </div>
      <div class="tbar"><i style="width:${percent}%"></i></div>
      <div class="tbadges">
        <span class="tbadge">敌人生命 +${pct(ts.hp)}%</span>
        <span class="tbadge">敌人伤害 +${pct(ts.dmg)}%</span>
        <span class="tbadge">刷怪速度 +${pct(ts.spawn)}%</span>
      </div>
    </div>
    <div class="mup-groups">${MUP_GROUPS.map((group) => {
      const defs = META_UPGRADES.filter((d) => group.ids.includes(d.id));
      return `<div class="mup-group">
        <h4>${group.title}</h4>
        <div class="mup-grid">${defs.map((def) => metaCard(def, m)).join('')}</div>
      </div>`;
    }).join('')}</div>`;
}
