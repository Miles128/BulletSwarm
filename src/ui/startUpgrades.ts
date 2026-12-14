import { META_UPGRADES } from '../game/config';
import type { MetaProgress } from '../game/meta';
import type { MetaUpgradeDef } from '../game/types';
import { metaLevel, metaStatText, metaUpgradeCost } from '../game/metaUpgrades';
import { threatProgress, threatScaling } from '../game/rules';
import { THREAT_POINTS_PER_RUN, THREAT_XP_PER_POINT } from '../game/constants';

/** 局外升级累计加成文案：数值与局内结算共用 metaUpgrades.ts 的同一份口径 */
const metaTotalText = (def: MetaUpgradeDef, lv: number): string =>
  metaStatText(def.stat, def.value * lv, lv);

/** 局外升级格：显示等级、累计加成与下一级价格，余额不足或满级置灰 */
const metaCard = (def: MetaUpgradeDef, m: MetaProgress): string => {
  const lv = metaLevel(m, def.id);
  const maxed = lv >= def.max;
  const cost = metaUpgradeCost(def, lv);
  const afford = !maxed && m.wallet >= cost;
  const lvText = Number.isFinite(def.max) ? `${lv}/${def.max}` : `${lv}`;
  return `<button class="mup ${maxed ? 'maxed' : ''}" data-up="${def.id}" ${afford ? '' : 'disabled'}>
    <div class="micon">${def.icon}</div>
    <div class="mname">${def.name} <b>${lvText}</b></div>
    <div class="mdesc">${def.desc}</div>
    <div class="mtotal">${metaTotalText(def, lv)}</div>
    <div class="mcost">${maxed ? '已满级' : `${cost} 金币`}</div>
  </button>`;
};

/** 升级页：当前威胁进度 + 局外强化卡片 */
export function upgradePane(m: MetaProgress): string {
  const { level: threat, into, need } = threatProgress(m.threatPoints);
  const ts = threatScaling(threat);
  const pct = (mul: number): number => Math.round((mul - 1) * 100);
  // 局数换算：单局约得 10 × 刷怪倍率 点（威胁越高单局经验越多）
  const perRun = THREAT_POINTS_PER_RUN * ts.spawn;
  const remain = (Math.max(0, need - into) / perRun).toFixed(1);
  const threatLine =
    threat > 0
      ? `威胁 Lv.<b>${threat}</b> · 敌人生命 +${pct(ts.hp)}% · 伤害 +${pct(ts.dmg)}% · 刷怪 +${pct(
          ts.spawn
        )}% · 还差 ${remain} 局升级`
      : `威胁 Lv.0 · 每 ${THREAT_XP_PER_POINT} 点经验积累威胁 · 还差 ${remain} 局升级`;
  return `<div class="threat-line">${threatLine}</div>
    <h3 class="mup-title">局外强化</h3>
    <div class="mup-grid">${META_UPGRADES.map((def) => metaCard(def, m)).join('')}</div>`;
}
