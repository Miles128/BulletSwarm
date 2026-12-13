import { describe, expect, it } from 'vitest';
import { CURSES, UPGRADES, WEAPON_BY_ID, WEAPONS } from './config';
import type { UpgradeState, WeaponView } from './upgrades';
import {
  DISABLED_WEAPONS,
  availableCurses,
  buildUpgradePool,
  drawSingleOption,
  drawUpgradeOptions,
} from './upgrades';

function state(overrides: Partial<UpgradeState> = {}): UpgradeState {
  return {
    weapons: [],
    statStacks: new Map<string, number>(),
    curseStacks: new Map<string, number>(),
    regenStacks: 0,
    leechStacks: 0,
    elapsed: 0,
    ...overrides,
  };
}

const maxed = (id: string): number[] => WEAPON_BY_ID.get(id)!.tracks.map((t) => t.levels.length);
const weapon = (id: string, tracks: number[]): WeaponView => ({ id, tracks });

describe('升级卡池', () => {
  it('初始状态包含所有未持有武器、属性与再生', () => {
    const pool = buildUpgradePool(state());
    const kinds = pool.map((p) => p.opt.kind);
    expect(kinds.filter((k) => k === 'new')).toHaveLength(
      WEAPONS.filter((w) => !DISABLED_WEAPONS.has(w.id)).length
    );
    expect(kinds.filter((k) => k === 'stat')).toHaveLength(UPGRADES.length);
    expect(kinds).toContain('regen');
    expect(kinds).toContain('leech');
    expect(kinds.every((k) => k === 'new' || k === 'stat' || k === 'regen' || k === 'leech')).toBe(
      true
    );
  });

  it('吸血 8 层封顶后不再出现，卡面显示下一层的转化比例', () => {
    const first = buildUpgradePool(state()).filter((p) => p.opt.kind === 'leech');
    expect(first).toHaveLength(1);
    expect(first[0].opt.desc).toContain('0.2%');
    expect(first[0].opt.total).toBe(8);
    expect(buildUpgradePool(state({ leechStacks: 8 })).some((p) => p.opt.kind === 'leech')).toBe(
      false
    );
  });

  it('每把武器只按升级轨出卡，一条轨一张', () => {
    const def = WEAPONS[0];
    const cards = buildUpgradePool(state({ weapons: [weapon(def.id, [0, 0, 0])] })).filter(
      (p) => p.opt.kind === 'weapon'
    );
    expect(cards.map((c) => c.opt.id)).toEqual(def.tracks.map((t) => `${def.id}:${t.id}`));
    expect(cards.every((c) => c.opt.total === 4)).toBe(true);
  });

  it('轨道满级后不再出现该轨的卡，也不会重复出现新武器', () => {
    const def = WEAPONS[0];
    const pool = buildUpgradePool(state({ weapons: [weapon(def.id, maxed(def.id))] }));
    expect(pool.some((p) => p.opt.kind === 'weapon')).toBe(false);
    expect(pool.filter((p) => p.opt.kind === 'new').some((p) => p.opt.id === def.id)).toBe(false);
  });

  it('武器没有持有上限，持有 5 把后仍会出现未拥有的新武器', () => {
    const weapons = WEAPONS.slice(0, 5).map((w) => weapon(w.id, [0, 0, 0]));
    const pool = buildUpgradePool(state({ weapons }));
    const newIds = pool.filter((p) => p.opt.kind === 'new').map((p) => p.opt.id);
    expect(newIds.length).toBeGreaterThan(0);
    // 已拥有的武器不会重复出现
    expect(newIds.some((id) => weapons.some((w) => w.id === id))).toBe(false);
  });

  it('新武器卡开局占总权重 25%，按 2 次方衰减到 1%，前快后慢', () => {
    const shareAt = (elapsed: number): number => {
      const pool = buildUpgradePool(state({ elapsed }));
      const total = pool.reduce((n, p) => n + p.w, 0);
      const newW = pool.filter((p) => p.opt.kind === 'new').reduce((n, p) => n + p.w, 0);
      return newW / total;
    };
    expect(shareAt(0)).toBeCloseTo(0.25);
    expect(shareAt(600)).toBeCloseTo(0.01);
    expect(shareAt(120)).toBeLessThan(shareAt(0));
    expect(shareAt(300)).toBeGreaterThan(shareAt(600));
    // 2 次方曲线：开局 60 秒的跌幅应明显大于最后 60 秒
    expect(shareAt(0) - shareAt(60)).toBeGreaterThan(shareAt(540) - shareAt(600));
  });

  it('即时卡牌单抽不会再给出新武器', () => {
    expect(buildUpgradePool(state(), false).some((p) => p.opt.kind === 'new')).toBe(false);
    expect(drawSingleOption(state(), seq([0.06, 0])).kind).not.toBe('new');
  });

  it('属性达到上限后不再出现', () => {
    const up = UPGRADES[0];
    const pool = buildUpgradePool(state({ statStacks: new Map([[up.id, up.max]]) }));
    expect(pool.some((p) => p.opt.kind === 'stat' && p.opt.id === up.id)).toBe(false);
  });

  it('两条升级轨满级后只剩最后一条轨的卡，特效卡不再进入池子', () => {
    const def = WEAPONS[0];
    const [a, b] = maxed(def.id);
    const pool = buildUpgradePool(state({ weapons: [weapon(def.id, [a, b, 0])] }));
    const cards = pool.filter((p) => p.opt.kind === 'weapon');
    expect(cards.map((c) => c.opt.id)).toEqual([`${def.id}:${def.tracks[2].id}`]);
    const kinds = new Set(pool.map((p) => p.opt.kind));
    expect(kinds).toEqual(new Set(['weapon', 'new', 'stat', 'regen', 'leech']));
  });

  it('池为空时用恢复卡补足 4 张', () => {
    const weapons = WEAPONS.filter((w) => !DISABLED_WEAPONS.has(w.id)).map((w) =>
      weapon(w.id, maxed(w.id))
    );
    const statStacks = new Map(UPGRADES.map((u) => [u.id, u.max]));
    const picks = drawUpgradeOptions(
      state({ weapons, statStacks, regenStacks: 5, leechStacks: 8 }),
      () => 0.5
    );
    expect(picks).toHaveLength(4);
    expect(picks.every((p) => p.kind === 'heal')).toBe(true);
  });
});

describe('升级抽卡', () => {
  it('一次抽取的 4 张卡不重复', () => {
    const picks = drawUpgradeOptions(state(), () => 0.5);
    expect(picks).toHaveLength(4);
    expect(new Set(picks.map((p) => p.id)).size).toBe(4);
  });

  it('四张卡里没有武器相关卡时，用剩余武器卡保底替换一张', () => {
    // 除飞刀外全部满级：没有新武器卡，只剩飞刀三条未满的轨
    const owned = WEAPONS.filter((w) => !DISABLED_WEAPONS.has(w.id) && w.id !== 'dagger').map((w) =>
      weapon(w.id, maxed(w.id))
    );
    const picks = drawUpgradeOptions(
      state({ weapons: [...owned, weapon('dagger', [3, 3, 3])] }),
      () => 0.99
    );
    expect(picks.some((p) => p.kind === 'weapon')).toBe(true);
  });

  it('诅咒替换概率为 5%，超过阈值不替换', () => {
    const under = drawUpgradeOptions(state(), rollWithTail(0.04));
    expect(under.some((p) => p.kind === 'curse')).toBe(true);
    const over = drawUpgradeOptions(state(), rollWithTail(0.06));
    expect(over.some((p) => p.kind === 'curse')).toBe(false);
  });

  it('诅咒达到层数上限后不再出现在候选里', () => {
    const curse = CURSES[0];
    const full = new Map(CURSES.map((c) => [c.id, c.max]));
    expect(availableCurses(full)).toHaveLength(0);

    const partial = new Map([[curse.id, curse.max]]);
    const rest = availableCurses(partial);
    expect(rest.some((c) => c.id === curse.id)).toBe(false);
    expect(rest).toHaveLength(CURSES.length - 1);
  });
});

describe('掉落卡牌单抽', () => {
  it('只出一张卡，且来自当前卡池', () => {
    const opt = drawSingleOption(state(), seq([0.5]));
    expect(buildUpgradePool(state()).some((p) => p.opt.id === opt.id && p.opt.kind === opt.kind)).toBe(
      true
    );
    expect(opt.kind).not.toBe('heal');
  });

  it('5% 概率出诅咒卡', () => {
    expect(drawSingleOption(state(), seq([0.01])).kind).toBe('curse');
    expect(drawSingleOption(state(), seq([0.049])).kind).toBe('curse');
    expect(drawSingleOption(state(), seq([0.06, 0.5])).kind).not.toBe('curse');
  });

  it('诅咒全部满层时退回普通卡池', () => {
    const full = new Map(CURSES.map((c) => [c.id, c.max]));
    expect(drawSingleOption(state({ curseStacks: full }), seq([0.01, 0.5])).kind).not.toBe('curse');
  });
});

function seq(values: number[]): () => number {
  let i = 0;
  return () => values[i++] ?? 0;
}

/** 前 4 次抽普通卡返回 0.5，其余调用固定返回 tail（用于稳定命中诅咒判定） */
function rollWithTail(tail: number): () => number {
  let i = 0;
  return () => (i++ < 4 ? 0.5 : tail);
}
