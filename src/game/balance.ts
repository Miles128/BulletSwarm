/**
 * 局末平衡分析：把每把武器的总伤害 ÷ 使用时间折算成 DPS，
 * 结合每分钟击杀速率与历史记录给出可执行的平衡建议，并把结果落盘到 localStorage。
 * 全部为纯函数（除读写存档外），便于单测覆盖。
 */

/** 参与 DPS 评估的最短持有时间（秒）：样本太短噪声过大 */
export const MIN_SAMPLE_TIME = 20;
/** DPS 明显偏强的相对倍数 */
const STRONG_RATIO = 1.4;
/** DPS 明显偏弱的相对倍数 */
const WEAK_RATIO = 0.7;
/** 清怪速率相对历史均值的显著偏差 */
const PACE_RATIO = 0.35;
/** 武器覆盖率低于该比例时提示登场偏晚 */
const LOW_UPTIME_RATIO = 0.3;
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

/** 建议语气：决定结算页的配色，也用于区分「削弱 / 加强 / 节奏 / 提示」 */
export type AdviceTone = 'nerf' | 'buff' | 'pace' | 'info' | 'ok';

export interface BalanceAdvice {
  tone: AdviceTone;
  text: string;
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
  advices: BalanceAdvice[];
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
  advices: BalanceAdvice[];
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

/** 相对倍数转成百分比差值：1.35 → 35 */
const pct = (ratio: number): number => Math.round((ratio - 1) * 100);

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

/** 武器间横向对比：DPS 明显高于 / 低于队伍平均时给出调整方向 */
function weaponAdvices(list: readonly WeaponDps[]): BalanceAdvice[] {
  const samples = list.filter((w) => w.time >= MIN_SAMPLE_TIME && w.dps > 0);
  if (samples.length < 2) return [];
  const avg = samples.reduce((n, w) => n + w.dps, 0) / samples.length;
  if (avg <= 0) return [];

  const out: BalanceAdvice[] = [];
  const strong = samples
    .filter((w) => w.dps >= avg * STRONG_RATIO)
    .sort((a, b) => b.dps - a.dps)
    .slice(0, 2);
  for (const w of strong) {
    out.push({
      tone: 'nerf',
      text: `${w.name} DPS ${w.dps}，高出队伍平均 ${pct(w.dps / avg)}%，建议下调 10%~15% 伤害或延长冷却`,
    });
  }

  const weak = samples
    .filter((w) => w.dps <= avg * WEAK_RATIO)
    .sort((a, b) => a.dps - b.dps)
    .slice(0, 2);
  for (const w of weak) {
    out.push({
      tone: 'buff',
      text: `${w.name} DPS ${w.dps}，低于队伍平均 ${pct(avg / w.dps)}%，建议提升 10%~20% 伤害或缩短冷却`,
    });
  }
  return out;
}

/** 覆盖率：上场时间过短的武器 DPS 样本不可靠，顺带提示出现权重 */
function coverageAdvices(list: readonly WeaponDps[], time: number): BalanceAdvice[] {
  if (time < 60) return [];
  const late = list
    .filter((w) => w.time > 0 && w.time < time * LOW_UPTIME_RATIO && w.dmg > 0)
    .sort((a, b) => a.time - b.time)
    .slice(0, 1);
  return late.map((w) => ({
    tone: 'info',
    text: `${w.name} 本局仅上场 ${Math.round(w.time)} 秒（占总时长 ${Math.round(
      (w.time / time) * 100
    )}%），DPS 样本偏短，可考虑提高其出现权重`,
  }));
}

/** 清怪节奏：与历史局均速率对比，并检查开局到收尾的速率衰减 */
function paceAdvices(
  rate: number,
  timeline: readonly number[],
  time: number,
  history: readonly BalanceEntry[]
): BalanceAdvice[] {
  const out: BalanceAdvice[] = [];
  const rates = history.map((h) => h.killRate).filter((r) => r > 0);
  if (rates.length >= 2 && rate > 0) {
    const avg = Math.round(rates.reduce((n, r) => n + r, 0) / rates.length);
    if (avg > 0 && rate >= avg * (1 + PACE_RATIO)) {
      out.push({
        tone: 'pace',
        text: `清怪 ${rate} 个/分，高于近 ${rates.length} 局均值 ${avg} 个/分 ${pct(rate / avg)}%，可适度提高刷怪上限或敌人血量`,
      });
    } else if (avg > 0 && rate <= avg * (1 - PACE_RATIO)) {
      out.push({
        tone: 'pace',
        text: `清怪 ${rate} 个/分，低于近 ${rates.length} 局均值 ${avg} 个/分 ${pct(avg / rate)}%，可考虑降低刷怪压力或加强主力武器`,
      });
    }
  }

  if (time >= 180 && timeline.length >= 3) {
    const span = Math.max(1, Math.floor(timeline.length / 3));
    const avgOf = (arr: readonly number[]): number =>
      arr.length > 0 ? Math.round(arr.reduce((n, v) => n + v, 0) / arr.length) : 0;
    const head = avgOf(timeline.slice(0, span));
    const tail = avgOf(timeline.slice(-span));
    if (head > 0 && tail > 0 && tail <= head * 0.6) {
      out.push({
        tone: 'pace',
        text: `清怪速率从开局 ${head} 个/分 降到收尾 ${tail} 个/分，后期压力偏高，可检查敌人成长曲线`,
      });
    }
  }
  return out;
}

/** 汇总一局的平衡数据与建议：history 传本局之前的记录 */
export function analyzeRun(input: RunBalanceInput, history: readonly BalanceEntry[] = []): RunBalanceReport {
  const weapons = weaponDpsList(input.weapons);
  const rate = killRate(input.kills, input.time);
  const timeline = killTimeline(input.killsByMinute, input.time);
  const advices = [
    ...weaponAdvices(weapons),
    ...coverageAdvices(weapons, input.time),
    ...paceAdvices(rate, timeline, input.time, history),
  ];
  if (advices.length === 0) {
    advices.push({ tone: 'ok', text: '各武器输出与清怪节奏均衡，暂不需要调整' });
  }
  return { weapons, killRate: rate, killTimeline: timeline, advices };
}

/** 历史记录里有效局的平均清怪速率，供结算页展示 */
export function averageKillRate(log: readonly BalanceEntry[]): number {
  const rates = log.map((h) => h.killRate).filter((r) => r > 0);
  if (rates.length === 0) return 0;
  return Math.round(rates.reduce((n, r) => n + r, 0) / rates.length);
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

const isAdviceRow = (v: unknown): boolean => {
  if (typeof v !== 'object' || v === null) return false;
  const a = v as Partial<BalanceAdvice>;
  return typeof a.tone === 'string' && typeof a.text === 'string';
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
    e.weapons.every(isWeaponRow) &&
    Array.isArray(e.advices) &&
    e.advices.every(isAdviceRow)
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
