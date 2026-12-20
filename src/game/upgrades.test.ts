import { describe, expect, it } from 'vitest';
import { CURSE_PARTS, UPGRADES, WEAPON_BY_ID, WEAPONS } from './config';
import type { UpgradeState, WeaponView } from './upgrades';
import {
  COMPOSED_CURSES,
  availableCurses,
  buildUpgradePool,
  composeCurses,
  drawSingleOption,
  drawUpgradeOptions,
  findCurse,
  isAutoFlip,
  pickCardCount,
} from './upgrades';

function state(overrides: Partial<UpgradeState> = {}): UpgradeState {
  return {
    weapons: [],
    statStacks: new Map<string, number>(),
    curseStacks: new Map<string, number>(),
    leechStacks: 0,
    elapsed: 0,
    threat: 0,
    rareStacks: new Map<string, number>(),
    ...overrides,
  };
}

const maxed = (id: string): number[] => WEAPON_BY_ID.get(id)!.tracks.map((t) => t.levels.length);
const weapon = (id: string, tracks: number[]): WeaponView => ({ id, tracks });

describe('局外多选换算候选数量', () => {
  it('未升级时固定 4 张', () => {
    expect(pickCardCount(0, () => 0)).toBe(4);
    expect(pickCardCount(0, () => 0.99)).toBe(4);
  });

  it('每满 10 级折 1 张保底', () => {
    expect(pickCardCount(1, () => 0)).toBe(5);
    expect(pickCardCount(2, () => 0)).toBe(6);
    expect(pickCardCount(3, () => 0)).toBe(7);
  });

  it('余数按 10% 一档折算概率', () => {
    expect(pickCardCount(1.1, () => 0.05)).toBe(6);
    expect(pickCardCount(1.1, () => 0.5)).toBe(5);
    expect(pickCardCount(2.9, () => 0.85)).toBe(7);
    expect(pickCardCount(2.9, () => 0.95)).toBe(6);
  });
});

describe('升级卡池', () => {
  it('初始状态只包含威胁 0 解锁的 5 把武器', () => {
    const pool = buildUpgradePool(state());
    const kinds = pool.map((p) => p.opt.kind);
    const unlocked = WEAPONS.filter((w) => w.unlockThreat <= 0);
    expect(unlocked).toHaveLength(5);
    expect(kinds.filter((k) => k === 'new')).toHaveLength(unlocked.length);
    expect(kinds.filter((k) => k === 'stat')).toHaveLength(UPGRADES.length);
    expect(kinds).toContain('leech');
    expect(kinds).toContain('rare');
    expect(kinds.every((k) => k === 'new' || k === 'stat' || k === 'leech' || k === 'rare')).toBe(
      true
    );
  });

  it('威胁每提升 1 级多解锁 1 把武器，未达门槛的武器不进入卡池', () => {
    const newIdsAt = (threat: number): Set<string> =>
      new Set(
        buildUpgradePool(state({ threat }))
          .filter((p) => p.opt.kind === 'new')
          .map((p) => p.opt.id)
      );
    expect(newIdsAt(0).has('drone')).toBe(false);
    expect(newIdsAt(1).has('drone')).toBe(true);
    expect(newIdsAt(1).has('missile')).toBe(false);
    expect(newIdsAt(2).has('missile')).toBe(true);
    expect(newIdsAt(2).has('ballista')).toBe(false);
    expect(newIdsAt(3).has('ballista')).toBe(true);
    expect(newIdsAt(3).has('mine')).toBe(false);
    expect(newIdsAt(4).has('mine')).toBe(true);
    expect(newIdsAt(4).has('machinegun')).toBe(false);
    expect(newIdsAt(5).has('machinegun')).toBe(true);
    expect(newIdsAt(5).has('frost')).toBe(false);
    expect(newIdsAt(6).has('frost')).toBe(true);
    expect(newIdsAt(6).has('orbit')).toBe(false);
    expect(newIdsAt(7).has('orbit')).toBe(true);
    expect(newIdsAt(8).has('vortex')).toBe(true);
  });

  it('吸血 8 层封顶后不再出现，卡面显示下一层的击杀回血比例', () => {
    const first = buildUpgradePool(state()).filter((p) => p.opt.kind === 'leech');
    expect(first).toHaveLength(1);
    expect(first[0].opt.desc).toContain('击杀回复 0.2%');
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

  it('武器没有持有上限，持有初始 5 把后仍会出现未拥有的新武器', () => {
    const weapons = WEAPONS.filter((w) => w.unlockThreat <= 0).map(
      (w) => weapon(w.id, [0, 0, 0])
    );
    const pool = buildUpgradePool(state({ weapons }));
    const newIds = pool.filter((p) => p.opt.kind === 'new').map((p) => p.opt.id);
    // 威胁 0 时的 5 把已全部持有，因此没有新武器卡
    expect(newIds).toHaveLength(0);
    // 提升威胁后同样的持有状态会解锁新武器
    const unlocked = buildUpgradePool(state({ weapons, threat: 1 }))
      .filter((p) => p.opt.kind === 'new')
      .map((p) => p.opt.id);
    expect(unlocked).toEqual(['drone']);
    expect(unlocked.some((id) => weapons.some((w) => w.id === id))).toBe(false);
  });

  it('新武器卡开局占总权重 25%，按指数（半衰期 50 秒）衰减到 3% 下限', () => {
    const shareAt = (elapsed: number): number => {
      const pool = buildUpgradePool(state({ elapsed }));
      const total = pool.reduce((n, p) => n + p.w, 0);
      const newW = pool.filter((p) => p.opt.kind === 'new').reduce((n, p) => n + p.w, 0);
      return newW / total;
    };
    expect(shareAt(0)).toBeCloseTo(0.25);
    // 每过一个半衰期，超出下限的部分减半
    expect(shareAt(50)).toBeCloseTo(0.14);
    expect(shareAt(100)).toBeCloseTo(0.085);
    // 第 10 分钟收敛到 3% 下限
    expect(shareAt(600)).toBeCloseTo(0.03, 3);
    // 中段衰减快于同起点的 2 次方幂曲线；末段因 3% 下限会高于 2 次方的 1% 尾巴
    for (const t of [120, 180]) {
      expect(shareAt(t)).toBeLessThan(0.25 / Math.pow(1 + (4 * t) / 600, 2));
    }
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

  it('两条升级轨满级后只剩其余轨道的卡，特效卡不再进入池子', () => {
    const def = WEAPONS[0];
    const [a, b] = maxed(def.id);
    const pool = buildUpgradePool(state({ weapons: [weapon(def.id, [a, b])] }));
    const cards = pool.filter((p) => p.opt.kind === 'weapon');
    expect(cards.map((c) => c.opt.id)).toEqual(
      def.tracks.slice(2).map((t) => `${def.id}:${t.id}`)
    );
    const kinds = new Set(pool.map((p) => p.opt.kind));
    expect(kinds).toEqual(new Set(['weapon', 'new', 'stat', 'leech', 'rare']));
  });

  it('池为空时用恢复卡补足 4 张', () => {
    const weapons = WEAPONS.map((w) =>
      weapon(w.id, maxed(w.id))
    );
    const statStacks = new Map(UPGRADES.map((u) => [u.id, u.max]));
    // 威胁 0 唯一解锁的稀有卡已拿满，卡池才是真正的空池
    const rareStacks = new Map<string, number>([['scavenger', 1]]);
    const picks = drawUpgradeOptions(
      state({ weapons, statStacks, rareStacks, leechStacks: 8 }),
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

  it('局外「多选」把单次抽卡扩到 5 张且不重复', () => {
    const picks = drawUpgradeOptions(state(), () => 0.5, 5);
    expect(picks).toHaveLength(5);
    expect(new Set(picks.map((p) => p.id)).size).toBe(5);
  });

  it('四张卡里没有武器相关卡时，用剩余武器卡保底替换一张', () => {
    // 除飞刀外全部满级：没有新武器卡，只剩飞刀三条未满的轨
    const owned = WEAPONS.filter((w) => w.id !== 'dagger').map((w) =>
      weapon(w.id, maxed(w.id))
    );
    const picks = drawUpgradeOptions(
      state({ weapons: [...owned, weapon('dagger', [3, 3, 3])] }),
      () => 0.99
    );
    expect(picks.some((p) => p.kind === 'weapon')).toBe(true);
  });

  it('首次抽卡无论随机结果如何都恰好有一张新武器卡', () => {
    for (const r of [0, 0.25, 0.5, 0.75, 0.99]) {
      const picks = drawUpgradeOptions(state({ guaranteeNewWeapon: true }), () => r);
      expect(picks).toHaveLength(4);
      expect(picks.filter((p) => p.kind === 'new')).toHaveLength(1);
      expect(new Set(picks.map((p) => p.id)).size).toBe(4);
    }
  });

  it('首次抽卡多选扩到 7 张时仍只有一张新武器卡', () => {
    const picks = drawUpgradeOptions(state({ guaranteeNewWeapon: true }), () => 0.5, 7);
    expect(picks).toHaveLength(7);
    expect(picks.filter((p) => p.kind === 'new')).toHaveLength(1);
    expect(new Set(picks.map((p) => p.id)).size).toBe(7);
  });

  it('首次抽卡诅咒替换不会顶掉保底的新武器', () => {
    const picks = drawUpgradeOptions(state({ guaranteeNewWeapon: true }), rollWithTail(0.01));
    expect(picks.filter((p) => p.kind === 'new')).toHaveLength(1);
    expect(picks.some((p) => p.kind === 'curse')).toBe(true);
  });

  it('没有可解锁的新武器时首次抽卡退回普通抽取', () => {
    const weapons = WEAPONS.filter((w) => w.unlockThreat <= 0).map((w) => weapon(w.id, [0, 0, 0]));
    const picks = drawUpgradeOptions(state({ weapons, guaranteeNewWeapon: true }), () => 0.5);
    expect(picks).toHaveLength(4);
    expect(picks.some((p) => p.kind === 'new')).toBe(false);
  });

  it('诅咒替换概率为 5%，超过阈值不替换', () => {
    const under = drawUpgradeOptions(state(), rollWithTail(0.04));
    expect(under.some((p) => p.kind === 'curse')).toBe(true);
    const over = drawUpgradeOptions(state(), rollWithTail(0.06));
    expect(over.some((p) => p.kind === 'curse')).toBe(false);
  });

  it('剔除诅咒规则后，即使掷出最低值也不会出现诅咒', () => {
    const picks = drawUpgradeOptions(state(), rollWithTail(0), 4, false);
    expect(picks).toHaveLength(4);
    expect(picks.some((p) => p.kind === 'curse')).toBe(false);
  });

  it('卡牌翻面 80% 自动分配、20% 玩家自选', () => {
    expect(isAutoFlip(() => 0.79)).toBe(true);
    expect(isAutoFlip(() => 0.8)).toBe(false);
    expect(isAutoFlip(() => 0.99)).toBe(false);
  });

  it('诅咒达到层数上限后不再出现在候选里', () => {
    const curse = COMPOSED_CURSES[0];
    const full = new Map(COMPOSED_CURSES.map((c) => [c.id, c.max]));
    expect(availableCurses(full)).toHaveLength(0);

    const partial = new Map([[curse.id, curse.max]]);
    const rest = availableCurses(partial);
    expect(rest.some((c) => c.id === curse.id)).toBe(false);
    expect(rest).toHaveLength(COMPOSED_CURSES.length - 1);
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
    const full = new Map(COMPOSED_CURSES.map((c) => [c.id, c.max]));
    expect(drawSingleOption(state({ curseStacks: full }), seq([0.01, 0.5])).kind).not.toBe('curse');
  });
});

describe('诅咒组合', () => {
  it('6 代价 × 6 收益交叉后得到 27 张合法组合', () => {
    expect(CURSE_PARTS.costs).toHaveLength(6);
    expect(CURSE_PARTS.gains).toHaveLength(6);
    expect(composeCurses()).toHaveLength(27);
  });

  it('攻击、速度、血量三类内部互相冲突，其他分组不冲突', () => {
    for (const cost of CURSE_PARTS.costs) {
      for (const gain of CURSE_PARTS.gains) {
        const conflict = cost.type !== 'other' && cost.type === gain.type;
        const got = COMPOSED_CURSES.some((c) => c.id === `${cost.id}.${gain.id}`);
        expect(got).toBe(!conflict);
      }
    }
    // 敌方加血 × 我方回血按血量类关闭
    expect(COMPOSED_CURSES.some((c) => c.id === 'heavy.spring')).toBe(false);
  });

  it('其他类的代价与收益不算效果接近，全部保留', () => {
    const others = new Set(['other']);
    const costs = CURSE_PARTS.costs.filter((c) => others.has(c.type));
    const gains = CURSE_PARTS.gains.filter((g) => others.has(g.type));
    expect(costs.length).toBeGreaterThan(0);
    expect(gains.length).toBeGreaterThan(0);
    for (const cost of costs) {
      for (const gain of gains) {
        const got = COMPOSED_CURSES.some((c) => c.id === `${cost.id}.${gain.id}`);
        expect(got).toBe(true);
      }
    }
  });

  it('每条词条至少能配到 2 个搭档', () => {
    const count = (parts: readonly { id: string }[], prefix: 'cost' | 'gain'): void => {
      for (const p of parts) {
        const n = COMPOSED_CURSES.filter((c) => {
          const [costId, gainId] = c.id.split('.');
          return prefix === 'cost' ? costId === p.id : gainId === p.id;
        }).length;
        expect(n).toBeGreaterThanOrEqual(2);
      }
    };
    count(CURSE_PARTS.costs, 'cost');
    count(CURSE_PARTS.gains, 'gain');
  });

  it('组合描述同时包含代价与收益，且可按 id 找回', () => {
    const curse = COMPOSED_CURSES.find((c) => c.id === 'heavy.crit');
    expect(curse).toBeDefined();
    expect(curse!.name).toBe('贪婪的锐眼');
    expect(curse!.desc).toContain('敌人生命');
    expect(curse!.desc).toContain('暴击率');
    expect(findCurse('heavy.crit')).toEqual(curse);
    expect(findCurse('missing')).toBeUndefined();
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
