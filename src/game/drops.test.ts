import { describe, expect, it } from 'vitest';
import type { DropBody } from './drops';
import {
  COIN_SPLIT_THRESHOLD,
  chestHitChance,
  coinDropPlan,
  dropChanceMul,
  rollChest,
  specialDrops,
  stepDrop,
} from './drops';

const body = (overrides: Partial<DropBody> = {}): DropBody => ({
  x: 100,
  y: 0,
  vx: 10,
  vy: 0,
  t: 0,
  ...overrides,
});

const baseCfg = {
  magnetAfter: 2.5,
  radius: 80,
  baseSpeed: 220,
  speedGain: 6,
  pickRadius: 16,
};

describe('掉落物运动', () => {
  it('前 magnetAfter 秒内自由漂移并阻尼', () => {
    const item = body();
    const picked = stepDrop(item, 0.1, { x: 0, y: 0 }, baseCfg);
    expect(picked).toBe(false);
    expect(item.t).toBeCloseTo(0.1);
    expect(item.x).toBeCloseTo(101);
    expect(item.vx).toBeCloseTo(7);
  });

  it('超时后自动飞向目标', () => {
    const item = body({ t: 2.4 });
    stepDrop(item, 0.2, { x: 0, y: 0 }, baseCfg);
    expect(item.t).toBeCloseTo(2.6);
    expect(item.x).toBeCloseTo(56);
  });

  it('进入磁吸范围后立刻被吸引', () => {
    const item = body({ x: 50 });
    stepDrop(item, 0.1, { x: 0, y: 0 }, baseCfg);
    // 速度 = 220 + (80-50)*6 = 400，向左移动 40
    expect(item.x).toBeCloseTo(10);
  });

  it('进入拾取距离时返回 true', () => {
    expect(stepDrop(body({ x: 10 }), 0.1, { x: 0, y: 0 }, baseCfg)).toBe(true);
  });

  it('speedMul 放大磁吸速度', () => {
    const item = body({ x: 1000, t: 3 });
    stepDrop(item, 0.1, { x: 0, y: 0 }, { ...baseCfg, speedMul: 2 });
    expect(item.x).toBeCloseTo(1000 - 44);
  });
});

describe('掉落构成', () => {
  it('宝箱虫必掉 4 件：首件固定宝石 + 固定宝箱 + 两次独立抽取', () => {
    expect(specialDrops('treasure', seq([0.1, 0.2])).map((d) => d.kind)).toEqual([
      'gem',
      'chest',
      'gem',
      'gem',
    ]);
    expect(specialDrops('treasure', seq([0.5, 0.5])).map((d) => d.kind)).toEqual([
      'gem',
      'chest',
      'coins',
      'coins',
    ]);
  });

  it('首领必掉 6 件固定组合', () => {
    expect(specialDrops('boss').map((d) => d.kind)).toEqual([
      'gem',
      'gem',
      'gem',
      'coins',
      'chest',
      'draw',
    ]);
  });

  it('威胁让非首领宝物掉率每级累乘下降 4%', () => {
    expect(dropChanceMul(0)).toBe(1);
    expect(dropChanceMul(10)).toBeCloseTo(Math.pow(0.96, 10), 6);
    // 普通怪：0.006 在威胁 0 命中，威胁 10 时掉率 0.008×0.96^10 ≈ 0.0053 落空
    expect(specialDrops('slime', () => 0.006, 0)).toHaveLength(1);
    expect(specialDrops('slime', () => 0.006, 10)).toEqual([]);
    // 精英：0.25 在威胁 0 命中，威胁 10 时掉率 0.3×0.96^10 ≈ 0.199 落空
    expect(specialDrops('elite', () => 0.25, 0)).toHaveLength(1);
    expect(specialDrops('elite', () => 0.25, 10)).toEqual([]);
    // 宝箱虫整包按概率落空
    expect(specialDrops('treasure', seq([0.7]), 10)).toEqual([]);
    // 首领不受威胁影响
    expect(specialDrops('boss', () => 0.99, 10)).toHaveLength(6);
  });
});

describe('抽奖宝箱', () => {
  it('抽中概率按开箱次数减半，首箱必中', () => {
    expect(chestHitChance(0)).toBe(1);
    expect(chestHitChance(1)).toBe(0.5);
    expect(chestHitChance(2)).toBe(0.25);
    expect(chestHitChance(3)).toBe(0.125);
  });

  it('8% 分支直接给属性卡，不再抽卡', () => {
    expect(rollChest(0, seq([0.05]))).toEqual({ upgrade: true, cards: 0 });
  });

  it('首箱非属性分支必定抽中', () => {
    expect(rollChest(0, seq([0.5, 0.5, 0.1]))).toEqual({ upgrade: false, cards: 1 });
    expect(rollChest(0, seq([0.5, 0.5, 0.8]))).toEqual({ upgrade: false, cards: 2 });
    expect(rollChest(0, seq([0.5, 0.5, 0.97]))).toEqual({ upgrade: false, cards: 3 });
  });

  it('第二箱起按 50% 递减，落空返回 0 张', () => {
    expect(rollChest(1, seq([0.5, 0.49, 0.1]))).toEqual({ upgrade: false, cards: 1 });
    expect(rollChest(1, seq([0.5, 0.5]))).toEqual({ upgrade: false, cards: 0 });
    expect(rollChest(2, seq([0.5, 0.3]))).toEqual({ upgrade: false, cards: 0 });
  });

  it('宝箱掉率随怪物档位提高，精英另计', () => {
    // 普通宝物判定落空，但宝箱判定命中（0.0004 < 0.0005）
    expect(specialDrops('slime', seq([0.009, 0.0004]), 0)).toEqual([{ kind: 'chest', dx: 0, dy: 0 }]);
    expect(specialDrops('elite', seq([0.5, 0.03]), 0)).toEqual([{ kind: 'chest', dx: 0, dy: 0 }]);
  });

  it('鉴宝的掉率倍率同时作用于普通宝物与宝箱，首领不变', () => {
    // 0.015 超过基准总掉率 0.008，乘 2 后才命中
    expect(specialDrops('slime', seq([0.015, 0.1, 0.5]), 0, 2)).toHaveLength(1);
    expect(specialDrops('slime', seq([0.015, 0.1, 0.5]), 0, 1)).toHaveLength(0);
    // 精英：普通宝物判定落空（0.7 > 0.6），宝箱判定命中（0.05 < 0.084）
    expect(specialDrops('elite', seq([0.7, 0.05]), 0, 2)).toEqual([{ kind: 'chest', dx: 0, dy: 0 }]);
    expect(specialDrops('boss', Math.random, 0, 2)).toHaveLength(6);
  });
});

describe('金币掉落拆分', () => {
  it('小额（普通怪 1 金币）整份装进一枚', () => {
    expect(coinDropPlan(1)).toEqual({ merged: 1, mergedValue: 1, extra: 0 });
  });

  it('达到阈值后本体留 1 枚，其余拆成单枚散落', () => {
    expect(coinDropPlan(COIN_SPLIT_THRESHOLD)).toEqual({ merged: 1, mergedValue: 1, extra: 2 });
    expect(coinDropPlan(8)).toEqual({ merged: 1, mergedValue: 1, extra: 7 });
  });

  it('大额拆分后的金币总数与怪物面额一致', () => {
    for (const n of [3, 4, 8, 12, 400]) {
      const plan = coinDropPlan(n);
      expect(plan.merged * plan.mergedValue + plan.extra).toBe(n);
    }
  });
});

function seq(values: number[]): () => number {
  let i = 0;
  return () => values[i++] ?? 0;
}
