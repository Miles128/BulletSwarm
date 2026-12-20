/** 本地元进度：累计金币、钱包、局外升级、最佳纪录、成就。localStorage 异常时静默降级。 */

import { bumpWeaponEvolves, claimAchievements, mergeWeaponDamage } from './metaAchievements';
import { THREAT_POINTS_PER_RUN, THREAT_XP_PER_POINT } from './constants';
import { threatPointGain } from './rules';
import type { AchievementDef } from './types';

/** 成就用到的最佳值与累计统计，旧存档缺省全部为 0 */
export interface MetaStats {
  /** 单局最高等级 */
  bestLevel: number;
  /** 单局最多进阶超级版的武器数 */
  bestEvolutions: number;
  /** 单局最多诅咒层数 */
  bestCurses: number;
  /** 单局最长无伤时长（秒） */
  bestNoHitTime: number;
  /** 累计复活次数 */
  totalRevives: number;
  /** 累计释放大招次数 */
  totalUltUses: number;
  /** 无伤通关次数 */
  flawlessWins: number;
}

export interface MetaProgress {
  /** 累计获得的总金币：只增不减，仅用于角色 / 内容解锁 */
  lifetimeCoins: number;
  /** 可消费余额：只用于局外升级 */
  wallet: number;
  /** 局外升级等级：id -> 等级 */
  upgrades: Record<string, number>;
  /** 已解锁的大招 id 列表 */
  ultimateUnlocks: string[];
  /** 大招冷却强化等级：id -> 等级 */
  ultimateCdLevels: Record<string, number>;
  bestTime: number;
  bestKills: number;
  maxCombo: number;
  totalKills: number;
  runs: number;
  /**
   * 威胁进度点数（每 250 原始经验 1 点，满 10 分钟约 10 点）：局末按本局原始经验折算，
   * 存活满 2 分钟保底 1 点，单局获取量不设上限。
   */
  threatPoints: number;
  /** 折算威胁点后剩余的原始经验（< 每点经验阈值），跨局累计避免取整丢失 */
  threatXpRemainder: number;
  bossKills: number;
  wins: number;
  /** 成就用的最佳值与累计统计 */
  stats: MetaStats;
  /** 已经进阶过超级版的武器 id（跨局累计） */
  evolvedWeapons: string[];
  achievements: string[];
  /** 多级成就的已领取层数：id -> 层数（单级成就为 0 / 1） */
  achievementLevels: Record<string, number>;
  /** 单把武器跨局累计进化次数：weaponId -> 次数 */
  weaponEvolveCounts: Record<string, number>;
  /** 单把武器跨局累计伤害：weaponId -> 伤害 */
  weaponDamage: Record<string, number>;
  /** 累计回复生命（再生 / 吸血 / 拾取 / 复活） */
  totalHeal: number;
}

export interface RunResult {
  time: number;
  kills: number;
  coins: number;
  maxCombo: number;
  bossKills: number;
  /** 本局累计原始经验（未乘经验倍率），用于折算威胁进度 */
  xp: number;
  victory: boolean;
  /** 本局结束时的等级 */
  level: number;
  /** 本局进阶超级版的武器 id 列表 */
  evolvedWeaponIds: string[];
  /** 本局叠加的诅咒总层数 */
  curses: number;
  /** 本局花费金币复活次数 */
  revives: number;
  /** 本局释放大招次数 */
  ultUses: number;
  /** 最后一次受伤后坚持的秒数（整局未受伤时等于存活时长） */
  noHitTime: number;
  /** 本局回复的生命总量（再生 / 吸血 / 拾取 / 复活） */
  healed: number;
  /** 本局各武器的实际伤害：weaponId -> 伤害 */
  weaponDamage: Record<string, number>;
}

const KEY = 'bulletswarm.meta.v1';

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

const emptyStats = (): MetaStats => ({
  bestLevel: 0,
  bestEvolutions: 0,
  bestCurses: 0,
  bestNoHitTime: 0,
  totalRevives: 0,
  totalUltUses: 0,
  flawlessWins: 0,
});

const empty = (): MetaProgress => ({
  lifetimeCoins: 0,
  wallet: 0,
  upgrades: {},
  ultimateUnlocks: [],
  ultimateCdLevels: {},
  bestTime: 0,
  bestKills: 0,
  maxCombo: 0,
  totalKills: 0,
  runs: 0,
  threatPoints: 0,
  threatXpRemainder: 0,
  bossKills: 0,
  wins: 0,
  stats: emptyStats(),
  evolvedWeapons: [],
  achievements: [],
  achievementLevels: {},
  weaponEvolveCounts: {},
  weaponDamage: {},
  totalHeal: 0,
});

/** 局外升级等级表：只接受正整数等级，其余键静默丢弃 */
function readUpgrades(v: unknown): Record<string, number> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const lv = Math.floor(num(raw));
    if (lv > 0) out[k] = lv;
  }
  return out;
}

/** 旧存档没有 stats：逐字段兜底为 0，不做破坏性迁移 */
function readStats(v: unknown): MetaStats {
  const base = emptyStats();
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return base;
  const o = v as Record<string, unknown>;
  return {
    bestLevel: num(o.bestLevel),
    bestEvolutions: num(o.bestEvolutions),
    bestCurses: num(o.bestCurses),
    bestNoHitTime: num(o.bestNoHitTime),
    totalRevives: num(o.totalRevives),
    totalUltUses: num(o.totalUltUses),
    flawlessWins: num(o.flawlessWins),
  };
}

function readIds(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((a): a is string => typeof a === 'string') : [];
}

export function loadMeta(): MetaProgress {
  const base = empty();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    // 旧存档只有 coins：迁移为累计金币，钱包从 0 开始
    const data = JSON.parse(raw) as Partial<MetaProgress> & { coins?: unknown; threatRuns?: unknown };
    const lifetime = data.lifetimeCoins !== undefined ? num(data.lifetimeCoins) : num(data.coins);
    return {
      lifetimeCoins: lifetime,
      wallet: num(data.wallet),
      upgrades: readUpgrades(data.upgrades),
      ultimateUnlocks: readIds(data.ultimateUnlocks),
      ultimateCdLevels: readUpgrades(data.ultimateCdLevels),
      bestTime: num(data.bestTime),
      bestKills: num(data.bestKills),
      maxCombo: num(data.maxCombo),
      totalKills: num(data.totalKills),
      runs: num(data.runs),
      // 旧存档兼容：threatRuns 是「按整局计」的旧字段，换算成点数；更老的存档按累计局数补齐
      threatPoints:
        data.threatPoints !== undefined
          ? num(data.threatPoints)
          : data.threatRuns !== undefined
            ? num(data.threatRuns) * THREAT_POINTS_PER_RUN
            : num(data.runs) * THREAT_POINTS_PER_RUN,
      threatXpRemainder: Math.min(
        THREAT_XP_PER_POINT - 1,
        Math.max(0, Math.floor(num(data.threatXpRemainder)))
      ),
      bossKills: num(data.bossKills),
      wins: num(data.wins),
      stats: readStats(data.stats),
      evolvedWeapons: readIds(data.evolvedWeapons),
      achievements: readIds(data.achievements),
      // 旧存档没有层级表：已解锁成就按满级补齐，未解锁保持 0
      achievementLevels: data.achievementLevels !== undefined
        ? readUpgrades(data.achievementLevels)
        : {},
      // 武器累计表与等级表同为「正整数计数」结构，复用同一套清洗
      weaponEvolveCounts: readUpgrades(data.weaponEvolveCounts),
      weaponDamage: readUpgrades(data.weaponDamage),
      totalHeal: num(data.totalHeal),
    };
  } catch {
    return base;
  }
}

export function saveMeta(meta: MetaProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(meta));
  } catch {
    // 隐私模式 / 配额不足时静默忽略
  }
}

/** 局末结转比例：本局剩余金币的一半进入钱包 */
export const WALLET_CARRY_RATE = 0.5;

/**
 * 局内实时成就：把本局「已经发生」的进度叠加到存档视图上判定，达成即解锁并发奖。
 * 只回写成就与奖励，累计字段仍等局末 recordRun 一次性结算；
 * 局数 / 胜场 / 无伤通关这类需要整局结束的口径不会在这里提前解锁。
 */
export {
  achievementEarned,
  achievementGoalAt,
  achievementLevel,
  achievementMaxedCount,
  achievementMaxLevel,
  achievementMetricAt,
  achievementNextGoal,
  achievementNextReward,
  achievementNextValue,
  achievementProgress,
  achievementRewardAt,
  achievementTotalReward,
} from './metaAchievements';

export function checkLiveAchievements(r: RunResult): AchievementDef[] {
  const meta = loadMeta();
  const evolved = [...new Set([...meta.evolvedWeapons, ...r.evolvedWeaponIds])];
  const view: MetaProgress = {
    ...meta,
    bestTime: Math.max(meta.bestTime, r.time),
    bestKills: Math.max(meta.bestKills, Math.round(r.kills)),
    totalKills: meta.totalKills + Math.max(0, Math.round(r.kills)),
    maxCombo: Math.max(meta.maxCombo, Math.round(r.maxCombo)),
    bossKills: meta.bossKills + Math.max(0, Math.round(r.bossKills)),
    lifetimeCoins: meta.lifetimeCoins + Math.max(0, Math.round(r.coins)),
    evolvedWeapons: evolved,
    stats: {
      ...meta.stats,
      bestLevel: Math.max(meta.stats.bestLevel, Math.round(r.level)),
      bestEvolutions: Math.max(meta.stats.bestEvolutions, evolved.length),
      bestCurses: Math.max(meta.stats.bestCurses, Math.max(0, Math.round(r.curses))),
      bestNoHitTime: Math.max(meta.stats.bestNoHitTime, Math.max(0, r.noHitTime)),
      totalRevives: meta.stats.totalRevives + Math.max(0, Math.round(r.revives)),
      totalUltUses: meta.stats.totalUltUses + Math.max(0, Math.round(r.ultUses)),
    },
    totalHeal: meta.totalHeal + Math.max(0, Math.round(r.healed)),
    weaponDamage: mergeWeaponDamage(meta.weaponDamage, r.weaponDamage),
    weaponEvolveCounts: bumpWeaponEvolves(meta.weaponEvolveCounts, r.evolvedWeaponIds),
  };

  const unlocked = claimAchievements(meta, view);
  if (unlocked.length === 0) return [];

  saveMeta(meta);
  return unlocked;
}

/**
 * 局末结算：累计数据、结转钱包、检测成就并发奖，返回更新后的进度与新解锁成就。
 * lifetimeCoins 只增不减；钱包收本局剩余金币的 50% 与成就奖励。
 */
export function recordRun(r: RunResult): {
  meta: MetaProgress;
  unlocked: AchievementDef[];
  carry: number;
} {
  const meta = loadMeta();
  const earned = Math.max(0, Math.round(r.coins));
  const carry = Math.floor(earned * WALLET_CARRY_RATE);
  const bossKills = Math.max(0, Math.round(r.bossKills));
  meta.runs += 1;
  // 威胁进度按本局原始经验折算，余数跨局累计，单局获取量不设上限
  const threatGain = threatPointGain(r.xp, r.time, meta.threatXpRemainder);
  meta.threatPoints += threatGain.points;
  meta.threatXpRemainder = threatGain.remainder;
  meta.lifetimeCoins += earned;
  meta.wallet += carry;
  meta.totalKills += Math.max(0, Math.round(r.kills));
  meta.bossKills += bossKills;
  meta.maxCombo = Math.max(meta.maxCombo, Math.round(r.maxCombo));
  meta.bestTime = Math.max(meta.bestTime, r.time);
  meta.bestKills = Math.max(meta.bestKills, r.kills);
  if (r.victory) meta.wins += 1;

  // 单局统计：最佳值取最大，累计值直接累加
  const evolved = [...new Set(r.evolvedWeaponIds)];
  const stats = meta.stats;
  stats.bestLevel = Math.max(stats.bestLevel, Math.round(r.level));
  stats.bestEvolutions = Math.max(stats.bestEvolutions, evolved.length);
  stats.bestCurses = Math.max(stats.bestCurses, Math.max(0, Math.round(r.curses)));
  stats.bestNoHitTime = Math.max(stats.bestNoHitTime, Math.max(0, r.noHitTime));
  stats.totalRevives += Math.max(0, Math.round(r.revives));
  stats.totalUltUses += Math.max(0, Math.round(r.ultUses));
  // 无伤通关：整局没有受过伤且拿到胜利
  if (r.victory && r.time > 0 && r.noHitTime >= r.time) stats.flawlessWins += 1;
  for (const id of evolved) {
    if (!meta.evolvedWeapons.includes(id)) meta.evolvedWeapons.push(id);
  }

  // 单把武器统计与回血：跨局累加，供武器 / 回血类成就读取
  meta.totalHeal += Math.max(0, Math.round(r.healed));
  meta.weaponDamage = mergeWeaponDamage(meta.weaponDamage, r.weaponDamage);
  meta.weaponEvolveCounts = bumpWeaponEvolves(meta.weaponEvolveCounts, evolved);

  const unlocked = claimAchievements(meta, meta);
  saveMeta(meta);
  return { meta, unlocked, carry };
}
