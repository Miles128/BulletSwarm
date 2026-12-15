import { ACHIEVEMENTS } from '../game/config';
import {
  achievementEarned,
  achievementGoalAt,
  achievementLevel,
  achievementMaxLevel,
  achievementMaxedCount,
  achievementMetricAt,
  achievementNextGoal,
  achievementNextReward,
  achievementNextValue,
  achievementProgress,
  achievementTotalReward,
} from '../game/meta';
import type { MetaProgress } from '../game/meta';
import { ACHIEVEMENT_CATEGORIES } from '../game/types';
import type { AchievementCategory, AchievementDef, AchievementMetric } from '../game/types';
import { fmtNum, fmtTime } from './dom';
import { ACH_ART, spriteSpan } from './sprites';

/** 成就分类标签：顺序与筛选条一致 */
export const ACH_CATEGORY_LABELS: Record<AchievementCategory, string> = {
  survival: '生存',
  combat: '战斗',
  build: '构筑',
  challenge: '挑战',
  collection: '收藏',
  evolution: '超武',
};

/** 时间类口径按分:秒展示，其余按整数 */
const achNumText = (metric: AchievementMetric, value: number): string =>
  metric === 'bestTime' || metric === 'bestNoHitTime' ? fmtTime(value) : String(value);

/** 成就卡：多级成就显示层级与下一层目标，满级后标已满级 */
function achCard(def: AchievementDef, m: MetaProgress): string {
  const maxLv = achievementMaxLevel(def);
  const lv = achievementLevel(def, m);
  const maxed = lv >= maxLv;
  const nextGoal = achievementNextGoal(def, m);
  // 混合口径的成就按「下一层」自己的统计口径展示进度
  const barMetric = achievementMetricAt(def, maxed ? maxLv : lv + 1);
  const barGoal = maxed ? achievementGoalAt(def, maxLv) : nextGoal;
  const raw = achievementNextValue(def, m);
  const shown = maxed ? achievementProgress(def, m) : Math.min(raw, barGoal);
  const pct = maxed ? 100 : Math.round((shown / barGoal) * 100);
  const badge = maxed
    ? '<i class="aok">已满级</i>'
    : maxLv > 1
      ? `<i class="aok">Lv.${lv}/${maxLv}</i>`
      : lv > 0
        ? '<i class="aok">已达成</i>'
        : '';
  const bar =
    maxLv > 1 || def.goal > 1
      ? `<div class="abar"><i style="width:${pct}%"></i></div>
         <div class="anum">${achNumText(barMetric, shown)} / ${achNumText(barMetric, barGoal)}</div>`
      : '';
  const nextName = maxLv > 1 && !maxed ? def.levels?.[lv]?.name : '';
  // 多级成就已获得的层级直接用作标题，未解锁时仍显示成就本名
  const title = maxLv > 1 && lv > 0 ? def.levels?.[lv - 1]?.name ?? def.name : def.name;
  return `<div class="ach ${def.tier} ${lv > 0 ? 'on' : 'off'}">
    <div class="aicon">${spriteSpan(ACH_ART[def.category]) || def.icon}</div>
    <div class="amain">
      <div class="aname">${title}${badge}</div>
      <div class="adesc">${maxed || !nextName ? def.desc : `${def.desc} · 下一层「${nextName}」`}</div>
      ${bar}
    </div>
    <div class="areward">${maxed ? '已领取' : `+${fmtNum(achievementNextReward(def, m))}`}<span>金币</span></div>
  </div>`;
}

/** 成就页：顶栏完成度 + 分类筛选 + 卡片网格 */
export function achievementsPane(m: MetaProgress, achCat: AchievementCategory | 'all'): string {
  const cats: (AchievementCategory | 'all')[] = ['all', ...ACHIEVEMENT_CATEGORIES];
  const chips = cats
    .map((c) => {
      const label = c === 'all' ? '全部' : ACH_CATEGORY_LABELS[c];
      const count =
        c === 'all' ? ACHIEVEMENTS.length : ACHIEVEMENTS.filter((a) => a.category === c).length;
      return `<button class="ach-chip ${achCat === c ? 'sel' : ''}" data-cat="${c}">${label}<b>${count}</b></button>`;
    })
    .join('');
  const list = ACHIEVEMENTS.filter((a) => achCat === 'all' || a.category === achCat);
  return `
    <div class="ach-top">
      <span>已满级 <b>${achievementMaxedCount(m)}/${ACHIEVEMENTS.length}</b></span>
      <span>成就奖励 <b>${fmtNum(achievementEarned(m))}</b> / ${fmtNum(
        achievementTotalReward()
      )} 金币</span>
    </div>
    <div class="ach-chips">${chips}</div>
    <div class="ach-grid">${list.map((a) => achCard(a, m)).join('')}</div>`;
}
