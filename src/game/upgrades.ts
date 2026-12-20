import { CURSE_PARTS, RARE_CARDS, UPGRADES, WEAPON_BY_ID, WEAPONS } from './config';
import { rareAvailable, rareWeight } from './rareCards';
import { newWeaponShare } from './rules';
import {
  CURSE_MAX_STACK,
  CURSE_REGEN_INTERVAL,
  HEAL_MIN,
  HEAL_RATIO,
  LEECH_BOSS_MULT,
  LEECH_CAP_PER_STACK,
  LEECH_ELITE_MULT,
  LEECH_KILL_RATIO,
  LEECH_MAX,
} from './constants';
import type { CurseDef, CurseEffect, UpgradeOption } from './types';

export interface WeaponView {
  id: string;
  /** 三条升级轨各自已投入的等级数 */
  tracks: number[];
}

/** 构建升级卡池所需的只读状态快照 */
export interface UpgradeState {
  weapons: readonly WeaponView[];
  statStacks: ReadonlyMap<string, number>;
  curseStacks: ReadonlyMap<string, number>;
  leechStacks: number;
  /** 局内已进行时间（秒），用于控制新武器卡的目标占比 */
  elapsed: number;
  /** 跨局威胁等级：稀有卡按解锁门槛进入卡池 */
  threat: number;
  /** 本局已持有的稀有卡叠层：达到叠层上限后移出卡池 */
  rareStacks: ReadonlyMap<string, number>;
  /** 首次抽卡保底：候选里恰好有一张新武器卡（没有可解锁的新武器时退回普通抽取） */
  guaranteeNewWeapon?: boolean;
}

export interface WeightedOption {
  opt: UpgradeOption;
  w: number;
}

/** 当前还能抽到的诅咒（未达层数上限） */
export function availableCurses(curseStacks: ReadonlyMap<string, number>): CurseDef[] {
  return COMPOSED_CURSES.filter((c) => (curseStacks.get(c.id) ?? 0) < c.max);
}

const EFFECT_KEYS = [
  'enemyHp',
  'enemySpeed',
  'bossSpeed',
  'enemyDmg',
  'playerHp',
  'playerDmg',
  'playerAtkSpeed',
  'playerCrit',
  'playerSpeed',
  'playerRegen',
  'coin',
  'xp',
] as const;

const ZERO_EFFECT: CurseEffect = {
  enemyHp: 0,
  enemySpeed: 0,
  bossSpeed: 0,
  enemyDmg: 0,
  playerHp: 0,
  playerDmg: 0,
  playerAtkSpeed: 0,
  playerCrit: 0,
  playerSpeed: 0,
  playerRegen: 0,
  coin: 0,
  xp: 0,
};

function addEffect(a: CurseEffect, b: CurseEffect): CurseEffect {
  const out: CurseEffect = { ...ZERO_EFFECT };
  for (const key of EFFECT_KEYS) out[key] = a[key] + b[key];
  return out;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** 描述用固定字段顺序：敌方代价 → 我方惩罚 → 我方收益 → 经济 */
const EFFECT_LABELS: ReadonlyArray<readonly [keyof CurseEffect, (v: number) => string]> = [
  ['enemyHp', (v) => `敌人生命 +${pct(v)}`],
  ['enemySpeed', (v) => `敌人移速 +${pct(v)}`],
  ['bossSpeed', (v) => `首领移速 +${pct(v)}`],
  ['enemyDmg', (v) => `敌人伤害 +${pct(v)}`],
  ['playerHp', (v) => `生命上限 -${pct(v)}`],
  ['playerAtkSpeed', (v) => `攻速 ${v > 0 ? '+' : '-'}${pct(Math.abs(v))}`],
  ['playerSpeed', (v) => `移速 ${v > 0 ? '+' : '-'}${pct(Math.abs(v))}`],
  ['playerDmg', (v) => `伤害 +${pct(v)}`],
  ['playerCrit', (v) => `暴击率 +${pct(v)}`],
  ['playerRegen', (v) => `每 ${CURSE_REGEN_INTERVAL} 秒回 ${v} 血`],
  ['coin', (v) => `金币 +${pct(v)}`],
  ['xp', (v) => `经验 +${pct(v)}`],
];

function composeDesc(effect: CurseEffect): string {
  const parts: string[] = [];
  for (const [key, fmt] of EFFECT_LABELS) {
    const v = effect[key];
    if (v !== 0) parts.push(fmt(v));
  }
  return parts.join(' · ');
}

/**
 * 交叉组合：每张诅咒 = 1 条代价词条 + 1 条收益词条。
 * 攻击类、速度类、血量类同组互相冲突（效果一致或接近），不组合；其他分组不做限制。
 */
export function composeCurses(): CurseDef[] {
  const list: CurseDef[] = [];
  for (const cost of CURSE_PARTS.costs) {
    for (const gain of CURSE_PARTS.gains) {
      if (cost.type !== 'other' && cost.type === gain.type) continue;
      const effect = addEffect(cost.effect, gain.effect);
      list.push({
        id: `${cost.id}.${gain.id}`,
        name: `${cost.name}的${gain.name}`,
        icon: gain.icon,
        desc: composeDesc(effect),
        max: CURSE_MAX_STACK,
        ...effect,
      });
    }
  }
  return list;
}

/** 组合结果只依赖静态数据，抽卡时直接查表 */
export const COMPOSED_CURSES: readonly CurseDef[] = composeCurses();

/** 按 id 找回诅咒定义：组合 id 形如 cost.gain */
export function findCurse(id: string): CurseDef | undefined {
  return COMPOSED_CURSES.find((c) => c.id === id);
}

/** 每把武器一条升级轨一张卡；三张合计权重 2.16（旧值 0.6 的 1.2 倍） */
const TRACK_WEIGHT = 0.72;

/** 属性卡权重：从 1.0 降到 0.85，把卡位让给武器轨与新武器 */
const STAT_WEIGHT = 0.85;

/** 吸血卡每秒回血上限说明：上限 = 层数 × 最大生命的 1%，与 lifestealCap 共用同一组常量 */
const leechCapDesc = (stacks: number): string =>
  `每秒最多 ${Number((stacks * LEECH_CAP_PER_STACK * 100).toFixed(0))}% 生命`;

/** 汇总所有可出现的升级选项与权重；即时卡牌单抽会关闭新武器 */
export function buildUpgradePool(state: UpgradeState, includeNewWeapons = true): WeightedOption[] {
  const pool: WeightedOption[] = [];

  for (const w of state.weapons) {
    const def = WEAPON_BY_ID.get(w.id);
    if (!def) continue;
    def.tracks.forEach((track, i) => {
      const lv = w.tracks[i] ?? 0;
      if (lv >= track.levels.length) return;
      pool.push({
        opt: {
          kind: 'weapon',
          id: `${w.id}:${track.id}`,
          name: track.name,
          icon: def.icon,
          tag: def.name,
          desc: track.levels[lv].desc,
          meta: `${lv} / ${track.levels.length}`,
          pips: lv,
          total: track.levels.length,
        },
        w: TRACK_WEIGHT,
      });
    });
  }

  for (const up of UPGRADES) {
    const st = state.statStacks.get(up.id) ?? 0;
    if (st >= up.max) continue;
    pool.push({
      opt: {
        kind: 'stat',
        id: up.id,
        name: up.name,
        icon: '+',
        tag: '属性',
        desc: up.desc,
        meta: `${st} / ${up.max}`,
        pips: st,
        total: up.max,
      },
      w: STAT_WEIGHT,
    });
  }

  // 吸血：击杀敌人回复「初始生命」的 0.2% / 层，精英 / 首领击杀有倍率，每秒回血另有上限
  if (state.leechStacks < LEECH_MAX) {
    const pct = Number((((state.leechStacks + 1) * LEECH_KILL_RATIO) * 100).toFixed(3));
    pool.push({
      opt: {
        kind: 'leech',
        id: 'leech',
        name: '吸血',
        icon: '血',
        tag: '成长',
        desc: `击杀回复 ${pct}% 初始生命（精英 ×${LEECH_ELITE_MULT}、首领 ×${LEECH_BOSS_MULT}；${leechCapDesc(state.leechStacks + 1)}）`,
        meta: `${state.leechStacks} / ${LEECH_MAX}`,
        pips: state.leechStacks,
        total: LEECH_MAX,
      },
      w: 1.0,
    });
  }

  // 新武器：按目标占比反推每张卡权重，后期不会被升级轨与属性卡稀释到几乎不可见
  if (includeNewWeapons) {
    const owned = new Set(state.weapons.map((w) => w.id));
    // 新武器按跨局威胁等级解锁：初始 5 把，每提升 1 级威胁再解锁 1 把
    const candidates = WEAPONS.filter(
      (def) => !owned.has(def.id) && def.unlockThreat <= state.threat
    );
    if (candidates.length > 0) {
      const base = pool.reduce((n, p) => n + p.w, 0);
      const share = newWeaponShare(state.elapsed);
      const total = base > 0 ? (base * share) / (1 - share) : candidates.length;
      for (const def of candidates) {
        pool.push({
          opt: {
            kind: 'new',
            id: def.id,
            name: def.name,
            icon: def.icon,
            tag: def.tag,
            desc: def.desc,
            meta: '获得新武器',
            pips: 0,
            total: def.tracks.reduce((n, t) => n + t.levels.length, 0),
          },
          w: total / candidates.length,
        });
      }
    }
  }

  // 稀有卡：按跨局威胁等级解锁；每张固定 0.1% 出现概率，移出一张不影响其他卡
  const rarePool = RARE_CARDS.filter(
    (card) =>
      state.threat >= card.unlockThreat && rareAvailable(card, state.rareStacks.get(card.id) ?? 0)
  );
  if (rarePool.length > 0) {
    const base = pool.reduce((n, p) => n + p.w, 0);
    const w = rareWeight(base, rarePool.length);
    for (const card of rarePool) {
      const st = state.rareStacks.get(card.id) ?? 0;
      pool.push({
        opt: {
          kind: 'rare',
          id: card.id,
          name: card.name,
          icon: card.icon,
          tag: '稀有',
          desc: card.desc,
          meta: card.maxStacks > 1 ? `${st} / ${card.maxStacks}` : `威胁 Lv.${card.unlockThreat}`,
          pips: st,
          total: card.maxStacks,
        },
        w,
      });
    }
  }

  return pool;
}

/** 恢复卡的文案与结算共用同一组常量，避免数值调整后文案漂移 */
const HEAL_DESC = `恢复 ${Math.round(HEAL_RATIO * 100)}% 生命（至少 ${HEAL_MIN} 点）`;

function healOption(index: number): UpgradeOption {
  return {
    kind: 'heal',
    id: `heal${index}`,
    name: '恢复',
    icon: '心',
    tag: '补给',
    desc: HEAL_DESC,
    meta: '',
    pips: 0,
    total: 1,
  };
}

/** 每次升级提供的候选卡数量 */
export const OPTION_COUNT = 4;

/**
 * 局外「多选」换算本次升级的候选数量：
 * 每级 10% 概率多 1 张，满 10 级折成 1 张保底。
 * 10 级 = 保底 5 张，11 级 = 5 张 + 10% 概率 6 张，20 级 = 6 张，30 级 = 7 张。
 */
export function pickCardCount(bonus: number, roll: () => number = Math.random): number {
  const levels = Math.max(0, bonus);
  const whole = Math.floor(levels);
  const frac = levels - whole;
  return OPTION_COUNT + whole + (frac > 0 && roll() < frac ? 1 : 0);
}

/** 掉落卡牌抽到诅咒的概率 */
export const INSTANT_CURSE_CHANCE = 0.05;

/** 升级面板把一张普通卡替换为诅咒的概率 */
export const PANEL_CURSE_CHANCE = 0.05;

/** 卡牌翻面时自动分配（不用玩家选）的概率：其余为玩家自选 */
export const FLIP_AUTO_CHANCE = 0.8;

/** 卡牌翻面是否自动分配：80% 自动选 1 张，20% 弹出候选面板让玩家选 */
export function isAutoFlip(roll: () => number = Math.random): boolean {
  return roll() < FLIP_AUTO_CHANCE;
}

/** 按权重从卡池取走一张 */
function takeWeighted(pool: WeightedOption[], roll: () => number): UpgradeOption {
  let total = 0;
  for (const p of pool) total += p.w;
  let r = roll() * total;
  let idx = 0;
  for (; idx < pool.length - 1; idx++) {
    r -= pool[idx].w;
    if (r <= 0) break;
  }
  const picked = pool[idx].opt;
  pool.splice(idx, 1);
  return picked;
}

function curseOption(curse: CurseDef, curseStacks: ReadonlyMap<string, number>): UpgradeOption {
  const st = curseStacks.get(curse.id) ?? 0;
  return {
    kind: 'curse',
    id: curse.id,
    name: curse.name,
    icon: curse.icon,
    tag: '诅咒',
    desc: curse.desc,
    meta: `${st} / ${curse.max}`,
    pips: st,
    total: curse.max,
  };
}

/** 掉落卡牌：只出一张、拾取即生效，5% 概率是诅咒 */
export function drawSingleOption(
  state: UpgradeState,
  roll: () => number = Math.random
): UpgradeOption {
  if (roll() < INSTANT_CURSE_CHANCE) {
    const avail = availableCurses(state.curseStacks);
    if (avail.length > 0) {
      return curseOption(avail[Math.floor(roll() * avail.length)], state.curseStacks);
    }
  }
  const pool = buildUpgradePool(state, false);
  return pool.length > 0 ? takeWeighted(pool, roll) : healOption(0);
}

/** 抽取不重复的升级卡（默认 4 张，局外「多选」最多 7 张），并按概率混入诅咒；allowCurse=false 时彻底剔除诅咒规则 */
export function drawUpgradeOptions(
  state: UpgradeState,
  roll: () => number = Math.random,
  count = OPTION_COUNT,
  allowCurse = true
): UpgradeOption[] {
  const pool = buildUpgradePool(state);
  // 首次抽卡：先从新武器里定下一张，再把所有新武器移出卡池，确保恰好一张新武器
  let guaranteed: UpgradeOption | null = null;
  if (state.guaranteeNewWeapon) {
    const newPool = pool.filter((p) => p.opt.kind === 'new');
    if (newPool.length > 0) {
      guaranteed = takeWeighted(newPool, roll);
      for (let i = pool.length - 1; i >= 0; i--) {
        if (pool[i].opt.kind === 'new') pool.splice(i, 1);
      }
    }
  }
  const regularCount = guaranteed ? Math.max(0, count - 1) : count;
  const picks: UpgradeOption[] = [];

  for (let k = 0; k < regularCount && pool.length > 0; k++) {
    const pick = takeWeighted(pool, roll);
    picks.push(pick);
    // 一次抽卡最多出现一张稀有卡
    if (pick.kind === 'rare') {
      for (let i = pool.length - 1; i >= 0; i--) {
        if (pool[i].opt.kind === 'rare') pool.splice(i, 1);
      }
    }
  }
  while (picks.length < regularCount) picks.push(healOption(picks.length));
  if (guaranteed) {
    const at = Math.min(picks.length, Math.max(0, Math.floor(roll() * (picks.length + 1))));
    picks.splice(at, 0, guaranteed);
  }

  // 保底：候选里至少一张武器相关卡（新武器或升级轨），否则用池中剩余武器卡替换末位
  if (!picks.some((p) => p.kind === 'weapon' || p.kind === 'new')) {
    const weapons = pool.filter((p) => p.opt.kind === 'weapon' || p.opt.kind === 'new');
    if (weapons.length > 0) picks[picks.length - 1] = takeWeighted(weapons, roll);
  }

  // 5% 概率把一张普通卡替换为诅咒卡；跳过武器卡
  if (allowCurse && roll() < PANEL_CURSE_CHANCE) {
    const avail = availableCurses(state.curseStacks);
    const slots = picks.filter((p) => p.kind !== 'weapon' && p.kind !== 'new');
    if (avail.length > 0 && slots.length > 0) {
      const c = avail[Math.floor(roll() * avail.length)];
      const target = slots[Math.floor(roll() * slots.length)];
      const index = picks.indexOf(target);
      if (index >= 0) picks[index] = curseOption(c, state.curseStacks);
    }
  }

  return picks;
}
