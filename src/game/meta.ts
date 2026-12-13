/** 本地元进度：累计金币、钱包、局外升级、最佳纪录、成就。localStorage 异常时静默降级。 */

export interface MetaProgress {
  /** 累计获得的总金币：只增不减，仅用于角色 / 内容解锁 */
  lifetimeCoins: number;
  /** 可消费余额：只用于局外升级 */
  wallet: number;
  /** 局外升级等级：id -> 等级 */
  upgrades: Record<string, number>;
  bestTime: number;
  bestKills: number;
  maxCombo: number;
  totalKills: number;
  runs: number;
  bossKills: number;
  wins: number;
  achievements: string[];
}

export interface RunResult {
  time: number;
  kills: number;
  coins: number;
  maxCombo: number;
  bossKills: number;
  victory: boolean;
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
}

const KEY = 'bulletswarm.meta.v1';

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_run', name: '初次上阵', desc: '完成一局游戏' },
  { id: 'survive_3m', name: '站稳脚跟', desc: '单局存活 3 分钟' },
  { id: 'victory', name: '幸存者', desc: '坚持 10 分钟取得胜利' },
  { id: 'kills_300', name: '清道夫', desc: '累计击杀 300 个敌人' },
  { id: 'combo_100', name: '连杀大师', desc: '单局达成 100 连杀' },
  { id: 'boss_slayer', name: '屠龙者', desc: '击杀一名首领' },
];

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

const empty = (): MetaProgress => ({
  lifetimeCoins: 0,
  wallet: 0,
  upgrades: {},
  bestTime: 0,
  bestKills: 0,
  maxCombo: 0,
  totalKills: 0,
  runs: 0,
  bossKills: 0,
  wins: 0,
  achievements: [],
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

export function loadMeta(): MetaProgress {
  const base = empty();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    // 旧存档只有 coins：迁移为累计金币，钱包从 0 开始
    const data = JSON.parse(raw) as Partial<MetaProgress> & { coins?: unknown };
    const lifetime = data.lifetimeCoins !== undefined ? num(data.lifetimeCoins) : num(data.coins);
    return {
      lifetimeCoins: lifetime,
      wallet: num(data.wallet),
      upgrades: readUpgrades(data.upgrades),
      bestTime: num(data.bestTime),
      bestKills: num(data.bestKills),
      maxCombo: num(data.maxCombo),
      totalKills: num(data.totalKills),
      runs: num(data.runs),
      bossKills: num(data.bossKills),
      wins: num(data.wins),
      achievements: Array.isArray(data.achievements)
        ? data.achievements.filter((a): a is string => typeof a === 'string')
        : [],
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
 * 局末结算：累计数据、结转钱包、检测成就，返回更新后的进度与新解锁成就。
 * lifetimeCoins 只增不减；钱包只加本局剩余金币的 50%。
 */
export function recordRun(r: RunResult): {
  meta: MetaProgress;
  unlocked: AchievementDef[];
  carry: number;
} {
  const meta = loadMeta();
  const earned = Math.max(0, Math.round(r.coins));
  const carry = Math.floor(earned * WALLET_CARRY_RATE);
  meta.runs += 1;
  meta.lifetimeCoins += earned;
  meta.wallet += carry;
  meta.totalKills += Math.max(0, Math.round(r.kills));
  meta.bossKills += Math.max(0, Math.round(r.bossKills));
  meta.maxCombo = Math.max(meta.maxCombo, Math.round(r.maxCombo));
  meta.bestTime = Math.max(meta.bestTime, r.time);
  meta.bestKills = Math.max(meta.bestKills, r.kills);
  if (r.victory) meta.wins += 1;

  const has = new Set(meta.achievements);
  const unlocked: AchievementDef[] = [];
  const check = (id: string, cond: boolean): void => {
    if (!cond || has.has(id)) return;
    has.add(id);
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (def) unlocked.push(def);
  };
  check('first_run', meta.runs >= 1);
  check('survive_3m', r.time >= 180);
  check('victory', r.victory);
  check('kills_300', meta.totalKills >= 300);
  check('combo_100', meta.maxCombo >= 100);
  check('boss_slayer', meta.bossKills >= 1);

  meta.achievements = Array.from(has);
  saveMeta(meta);
  return { meta, unlocked, carry };
}
