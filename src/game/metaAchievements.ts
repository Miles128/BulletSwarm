import { ACHIEVEMENTS } from './config';
import { threatLevel, threatTotalXp } from './rules';
import type { AchievementDef, AchievementMetric } from './types';
import type { MetaProgress } from './meta';

/**
 * 成就进度口径的取值器：全部读取单调不减的累计值或历史最佳，
 * 所以成就面板可以直接显示「当前 / 目标」，进度不会因为某局打崩而回退。
 */
const ACHIEVEMENT_METRIC_VALUE: Record<
  AchievementMetric,
  (m: MetaProgress, def: AchievementDef) => number
> = {
  runs: (m) => m.runs,
  wins: (m) => m.wins,
  bestTime: (m) => m.bestTime,
  bestKills: (m) => m.bestKills,
  totalKills: (m) => m.totalKills,
  maxCombo: (m) => m.maxCombo,
  bossKills: (m) => m.bossKills,
  lifetimeCoins: (m) => m.lifetimeCoins,
  threatLevel: (m) => threatLevel(threatTotalXp(m.threatPoints, m.threatXpRemainder)),
  metaLevelSum: (m) => Object.values(m.upgrades).reduce((sum, lv) => sum + lv, 0),
  ultimateUnlocks: (m) => m.ultimateUnlocks.length,
  bestLevel: (m) => m.stats.bestLevel,
  bestEvolutions: (m) => m.stats.bestEvolutions,
  bestCurses: (m) => m.stats.bestCurses,
  bestNoHitTime: (m) => m.stats.bestNoHitTime,
  totalRevives: (m) => m.stats.totalRevives,
  totalUltUses: (m) => m.stats.totalUltUses,
  flawlessWins: (m) => m.stats.flawlessWins,
  evolvedWeaponCount: (m) => m.evolvedWeapons.length,
  superWeapon: (m, def) => (def.weaponId && m.evolvedWeapons.includes(def.weaponId) ? 1 : 0),
  weaponEvolveMax: (m) => Math.max(0, ...Object.values(m.weaponEvolveCounts)),
  // 指定武器（def.weaponId）的跨局进化次数，供单把超武的 6 级卡使用
  weaponEvolveCount: (m, def) => (def.weaponId ? (m.weaponEvolveCounts[def.weaponId] ?? 0) : 0),
  weaponDamageMax: (m) => Math.max(0, ...Object.values(m.weaponDamage)),
  totalHeal: (m) => m.totalHeal,
};

/** 合并本局武器伤害到跨局累计表（返回新对象，不修改存档） */
export function mergeWeaponDamage(
  base: Record<string, number>,
  add: Record<string, number>
): Record<string, number> {
  const out = { ...base };
  for (const [id, dmg] of Object.entries(add)) {
    out[id] = (out[id] ?? 0) + Math.max(0, Math.round(dmg));
  }
  return out;
}

/** 本局进化过的武器各记一次；同一把武器一局最多进化一次 */
export function bumpWeaponEvolves(
  base: Record<string, number>,
  ids: readonly string[]
): Record<string, number> {
  const out = { ...base };
  for (const id of new Set(ids)) out[id] = (out[id] ?? 0) + 1;
  return out;
}

/** 成就的层级数：不带层级表的成就视为 1 级 */
export function achievementMaxLevel(def: AchievementDef): number {
  return def.levels ? def.levels.length : 1;
}

/** 某一层的解锁目标（层数从 1 开始） */
export function achievementGoalAt(def: AchievementDef, level: number): number {
  const idx = Math.min(achievementMaxLevel(def), Math.max(1, level)) - 1;
  return def.levels ? def.levels[idx].goal : def.goal;
}

/** 某一层的统计口径（层数从 1 开始）：未单独声明时沿用成就本身的 metric */
export function achievementMetricAt(def: AchievementDef, level: number): AchievementMetric {
  const idx = Math.min(achievementMaxLevel(def), Math.max(1, level)) - 1;
  return def.levels?.[idx]?.metric ?? def.metric;
}

/** 某一层的奖励（层数从 1 开始） */
export function achievementRewardAt(def: AchievementDef, level: number): number {
  const idx = Math.min(achievementMaxLevel(def), Math.max(1, level)) - 1;
  return def.levels ? def.levels[idx].reward : def.reward;
}

/** 已领取的层数：0 表示未解锁，旧存档按是否已解锁补齐 */
export function achievementLevel(def: AchievementDef, meta: MetaProgress): number {
  const max = achievementMaxLevel(def);
  const lv = meta.achievementLevels[def.id] ?? (meta.achievements.includes(def.id) ? max : 0);
  return Math.min(max, Math.max(0, Math.floor(lv)));
}

/** 下一层的解锁目标；已满级返回 0 */
export function achievementNextGoal(def: AchievementDef, meta: MetaProgress): number {
  const lv = achievementLevel(def, meta);
  return lv >= achievementMaxLevel(def) ? 0 : achievementGoalAt(def, lv + 1);
}

/** 下一层的奖励；已满级返回 0 */
export function achievementNextReward(def: AchievementDef, meta: MetaProgress): number {
  const lv = achievementLevel(def, meta);
  return lv >= achievementMaxLevel(def) ? 0 : achievementRewardAt(def, lv + 1);
}

/** 下一层的当前累计值（按下一层的统计口径读取，不封顶）；已满级按最终层口径读取 */
export function achievementNextValue(def: AchievementDef, meta: MetaProgress): number {
  const lv = achievementLevel(def, meta);
  const metric = achievementMetricAt(def, Math.min(achievementMaxLevel(def), lv + 1));
  return ACHIEVEMENT_METRIC_VALUE[metric](meta, def);
}

/** 成就当前进度（封顶到最终目标），供开始页成就面板渲染 */
export function achievementProgress(def: AchievementDef, meta: MetaProgress): number {
  const maxLv = achievementMaxLevel(def);
  const metric = achievementMetricAt(def, maxLv);
  return Math.min(achievementGoalAt(def, maxLv), ACHIEVEMENT_METRIC_VALUE[metric](meta, def));
}

/** 已满级的成就数量：顶栏完成度按「满级」统计 */
export function achievementMaxedCount(meta: MetaProgress): number {
  return ACHIEVEMENTS.reduce(
    (sum, def) => (achievementLevel(def, meta) >= achievementMaxLevel(def) ? sum + 1 : sum),
    0
  );
}

/** 全部层级的奖励总额：成就面板顶栏的分母 */
export function achievementTotalReward(): number {
  return ACHIEVEMENTS.reduce((sum, def) => {
    if (!def.levels) return sum + def.reward;
    return sum + def.levels.reduce((s, lv) => s + lv.reward, 0);
  }, 0);
}

/** 已解锁层级的奖励总额，用于成就面板顶栏汇总 */
export function achievementEarned(meta: MetaProgress): number {
  return ACHIEVEMENTS.reduce((sum, def) => {
    const lv = achievementLevel(def, meta);
    let earned = 0;
    for (let i = 1; i <= lv; i++) earned += achievementRewardAt(def, i);
    return sum + earned;
  }, 0);
}

/**
 * 统一发奖：按当前累计值把所有跨过的层级一次性结算进钱包，
 * 返回用于提示的成就展示对象（多级成就取该层名称与该层奖励）。
 * 调用方负责传入已叠加本局数据的视图与最终 saveMeta。
 */
export function claimAchievements(meta: MetaProgress, view: MetaProgress): AchievementDef[] {
  const claimed: AchievementDef[] = [];
  const levels: Record<string, number> = {};
  const has = new Set(meta.achievements);
  for (const def of ACHIEVEMENTS) {
    const max = achievementMaxLevel(def);
    const done = achievementLevel(def, meta);
    if (done > 0) levels[def.id] = done;
    let target = done;
    while (target < max) {
      const next = target + 1;
      const metric = achievementMetricAt(def, next);
      if (ACHIEVEMENT_METRIC_VALUE[metric](view, def) < achievementGoalAt(def, next)) break;
      target = next;
    }
    if (target <= done) continue;
    for (let lv = done + 1; lv <= target; lv++) {
      const reward = achievementRewardAt(def, lv);
      // 成就奖励一次性进钱包，不参与本局 50% 结转
      meta.wallet += reward;
      claimed.push({ ...def, name: def.levels ? def.levels[lv - 1].name : def.name, reward });
    }
    levels[def.id] = target;
    has.add(def.id);
  }
  meta.achievementLevels = levels;
  meta.achievements = Array.from(has);
  return claimed;
}

