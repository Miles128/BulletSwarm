import { CURSES, UPGRADES, WEAPON_BY_ID, WEAPONS } from './config';
import { newWeaponShare } from './rules';
import { LEECH_MAX, LEECH_RATE, REGEN_INTERVAL, REGEN_MAX } from './constants';
import type { CurseDef, UpgradeOption } from './types';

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
  regenStacks: number;
  leechStacks: number;
  /** 局内已进行时间（秒），用于控制新武器卡的目标占比 */
  elapsed: number;
}

export interface WeightedOption {
  opt: UpgradeOption;
  w: number;
}

/** 当前还能抽到的诅咒（未达层数上限） */
export function availableCurses(curseStacks: ReadonlyMap<string, number>): CurseDef[] {
  return CURSES.filter((c) => (curseStacks.get(c.id) ?? 0) < c.max);
}

/** 已关闭的武器：保留数据与代码，仅不再进入升级 / 开局卡池 */
export const DISABLED_WEAPONS: ReadonlySet<string> = new Set(['sword', 'laser']);

/** 每把武器一条升级轨一张卡；三张合计权重 2.16（旧值 0.6 的 1.2 倍） */
const TRACK_WEIGHT = 0.72;

/** 属性卡权重：从 1.0 降到 0.85，把卡位让给武器轨与新武器 */
const STAT_WEIGHT = 0.85;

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

  // 满级特效由武器升级时自动触发，不再占用卡牌位

  // 再生：每张卡每 4 秒回 1 点血
  if (state.regenStacks < REGEN_MAX) {
    pool.push({
      opt: {
        kind: 'regen',
        id: 'regen',
        name: '再生',
        icon: '心',
        tag: '成长',
        desc: `每 ${REGEN_INTERVAL} 秒恢复 ${state.regenStacks + 1} 点生命`,
        meta: `${state.regenStacks} / ${REGEN_MAX}`,
        pips: state.regenStacks,
        total: REGEN_MAX,
      },
      w: 1.0,
    });
  }

  // 吸血：造成伤害的 0.5% / 层转化为生命
  if (state.leechStacks < LEECH_MAX) {
    const pct = Number((((state.leechStacks + 1) * LEECH_RATE) * 100).toFixed(1));
    pool.push({
      opt: {
        kind: 'leech',
        id: 'leech',
        name: '吸血',
        icon: '血',
        tag: '成长',
        desc: `造成伤害的 ${pct}% 转化为生命`,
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
    const candidates = WEAPONS.filter((def) => !owned.has(def.id) && !DISABLED_WEAPONS.has(def.id));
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

  return pool;
}

function healOption(index: number): UpgradeOption {
  return {
    kind: 'heal',
    id: `heal${index}`,
    name: '恢复',
    icon: '心',
    tag: '补给',
    desc: '恢复 30 点生命',
    meta: '',
    pips: 0,
    total: 1,
  };
}

/** 每次升级提供的候选卡数量 */
export const OPTION_COUNT = 4;

/** 掉落卡牌抽到诅咒的概率 */
export const INSTANT_CURSE_CHANCE = 0.05;

/** 升级面板把一张普通卡替换为诅咒的概率 */
export const PANEL_CURSE_CHANCE = 0.05;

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

/** 抽取 4 张不重复的升级卡，并按概率混入诅咒 */
export function drawUpgradeOptions(
  state: UpgradeState,
  roll: () => number = Math.random
): UpgradeOption[] {
  const pool = buildUpgradePool(state);
  const picks: UpgradeOption[] = [];

  for (let k = 0; k < OPTION_COUNT && pool.length > 0; k++) picks.push(takeWeighted(pool, roll));
  while (picks.length < OPTION_COUNT) picks.push(healOption(picks.length));

  // 保底：四张卡里至少一张武器相关卡（新武器或升级轨），否则用池中剩余武器卡替换末位
  if (!picks.some((p) => p.kind === 'weapon' || p.kind === 'new')) {
    const weapons = pool.filter((p) => p.opt.kind === 'weapon' || p.opt.kind === 'new');
    if (weapons.length > 0) picks[picks.length - 1] = takeWeighted(weapons, roll);
  }

  // 5% 概率把一张普通卡替换为诅咒卡（每种最多 max 层）
  if (roll() < PANEL_CURSE_CHANCE) {
    const avail = availableCurses(state.curseStacks);
    if (avail.length > 0) {
      const c = avail[Math.floor(roll() * avail.length)];
      picks[Math.floor(roll() * picks.length)] = curseOption(c, state.curseStacks);
    }
  }

  return picks;
}
