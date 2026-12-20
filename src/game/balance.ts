/**
 * 局末平衡分析：把每把武器的总伤害 ÷ 使用时间折算成 DPS，
 * 统计每分钟击杀速率，并把历史记录落盘到 localStorage。
 * 全部为纯函数（除读写存档外），便于单测覆盖。
 */

/** 本地最多保留的局数 */
export const MAX_LOG_ENTRIES = 20;

const KEY = 'bulletswarm.balance.v1';

/** 结算时传入的原始武器数据：伤害、持有时间与升级投入都来自运行时统计 */
export interface WeaponSample {
  id: string;
  name: string;
  icon: string;
  /** 本局造成的实际伤害（含暴击与全部倍率） */
  dmg: number;
  /** 本局持有时间（秒），DPS 的分母 */
  time: number;
  /** 有效升级分数：初始 4，每张升级卡 +1，进化 +2 */
  score: number;
  /** 本局投入该武器的升级卡层数（三条轨等级合计） */
  cards: number;
  /** 是否已进化 */
  evolved: boolean;
}

export interface WeaponDps extends WeaponSample {
  /** 每秒伤害，四舍五入后的整数 */
  dps: number;
  /** 武器强度：DPS ÷ 有效升级评分，越高说明每点评分换来的输出越多 */
  strength: number;
}

/** 武器强度 = DPS ÷ 评分（评分至少按 1 兜底避免除零） */
export function weaponStrength(dps: number, score: number): number {
  return dps / Math.max(1, score);
}

/** 武器统计排序口径 */
export type WeaponSort = 'dmg' | 'dps' | 'strength' | 'cards';

/** 按指定口径从高到低排序，同值用总伤害兜底保证顺序稳定 */
export function sortWeapons(list: readonly WeaponDps[], mode: WeaponSort): WeaponDps[] {
  const pick: Record<WeaponSort, (w: WeaponDps) => number> = {
    dmg: (w) => w.dmg,
    dps: (w) => w.dps,
    strength: (w) => w.strength,
    cards: (w) => w.cards,
  };
  const get = pick[mode];
  return [...list].sort((a, b) => get(b) - get(a) || b.dmg - a.dmg);
}

/** 有效升级分数：初始 4 分，每条升级轨投入 1 级 +1 分，完成进化再 +2 分 */
export function weaponScore(trackLv: readonly number[], evolved: boolean): number {
  const levels = trackLv.reduce((n, lv) => n + Math.max(0, lv), 0);
  return 4 + levels + (evolved ? 2 : 0);
}

/** 单局平衡记录：每次结算追加一条，供后续局做横向对比 */
export interface BalanceEntry {
  /** 记录时间戳（毫秒） */
  at: number;
  /** 本局时长（秒） */
  time: number;
  kills: number;
  /** 每分钟击杀数 */
  killRate: number;
  /** 每分钟击杀分段：索引 0 为第 1 分钟 */
  killTimeline: number[];
  weapons: WeaponDps[];
}

export interface RunBalanceInput {
  time: number;
  kills: number;
  /** 运行时按分钟累计的击杀数，长度可能缺少末尾无击杀的分钟 */
  killsByMinute: readonly number[];
  weapons: readonly WeaponSample[];
}

export interface RunBalanceReport {
  weapons: WeaponDps[];
  killRate: number;
  killTimeline: number[];
}

/** 运行时武器状态供统计换算的结构子集：与 WeaponState 结构兼容，不反向依赖武器系统 */
export interface WeaponSampleSource {
  def: { id: string; icon: string; name: string };
  evoName?: string;
  dealt: number;
  time: number;
  trackLv: readonly number[];
}

/**
 * 把本局武器运行状态统一换算成统计样本：
 * 评分、升级总量与进化展示名只在这一处计算，暂停页与结算页共用同一口径。
 */
export function weaponSamples(list: readonly WeaponSampleSource[]): WeaponSample[] {
  return list.map((w) => ({
    id: w.def.id,
    icon: w.def.icon,
    name: w.evoName ?? w.def.name,
    dmg: w.dealt,
    time: w.time,
    score: weaponScore(w.trackLv, w.evoName !== undefined),
    cards: w.trackLv.reduce((n, lv) => n + lv, 0),
    evolved: w.evoName !== undefined,
  }));
}

/** 伤害 ÷ 使用时间得到 DPS，并补上强度（DPS ÷ 评分），默认按 DPS 从高到低 */
export function weaponDpsList(list: readonly WeaponSample[]): WeaponDps[] {
  const rows = list.map((w) => {
    const dmg = Math.max(0, Math.round(w.dmg));
    const time = Math.max(0, w.time);
    const score = Math.max(0, w.score);
    const dps = Math.round(dmg / Math.max(1, time));
    return { ...w, dmg, time, score, dps, strength: weaponStrength(dps, score) };
  });
  return rows.sort((a, b) => b.dps - a.dps || b.dmg - a.dmg);
}

/** 每分钟击杀速率：时长过短时不做外推，直接返回 0 */
export function killRate(kills: number, time: number): number {
  if (!(time > 0) || !(kills > 0)) return 0;
  return Math.round(kills / (time / 60));
}

/** 补齐缺失的分钟：末尾没有击杀的分钟也要展示为 0，避免曲线被截断 */
export function killTimeline(byMinute: readonly number[], time: number): number[] {
  const minutes = Math.max(1, Math.ceil(time / 60));
  return Array.from({ length: minutes }, (_, i) => {
    const v = byMinute[i];
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
  });
}

/** 汇总一局的武器 DPS 与清怪曲线 */
export function analyzeRun(input: RunBalanceInput): RunBalanceReport {
  return {
    weapons: weaponDpsList(input.weapons),
    killRate: killRate(input.kills, input.time),
    killTimeline: killTimeline(input.killsByMinute, input.time),
  };
}

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const isWeaponRow = (v: unknown): boolean => {
  if (typeof v !== 'object' || v === null) return false;
  const w = v as Partial<WeaponDps>;
  return (
    typeof w.id === 'string' &&
    typeof w.name === 'string' &&
    isFiniteNum(w.dmg) &&
    isFiniteNum(w.time) &&
    isFiniteNum(w.dps) &&
    isFiniteNum(w.score) &&
    isFiniteNum(w.cards)
  );
};

const isEntry = (v: unknown): v is BalanceEntry => {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Partial<BalanceEntry>;
  return (
    isFiniteNum(e.at) &&
    isFiniteNum(e.time) &&
    isFiniteNum(e.kills) &&
    isFiniteNum(e.killRate) &&
    Array.isArray(e.killTimeline) &&
    e.killTimeline.every(isFiniteNum) &&
    Array.isArray(e.weapons) &&
    e.weapons.every(isWeaponRow)
  );
};

/** 读取历史平衡记录：损坏或隐私模式下静默返回空数组 */
export function loadBalanceLog(): BalanceEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(isEntry).slice(-MAX_LOG_ENTRIES);
  } catch {
    return [];
  }
}

/** 追加一条记录并返回最新的记录列表（旧记录超出上限时丢弃） */
export function saveBalanceEntry(entry: BalanceEntry): BalanceEntry[] {
  const log = [...loadBalanceLog(), entry].slice(-MAX_LOG_ENTRIES);
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // 配额不足 / 隐私模式：不影响本局结算
  }
  return log;
}
