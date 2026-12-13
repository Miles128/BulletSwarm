import { describe, expect, it } from 'vitest';
import type { DropBody } from './drops';
import { coinPouchValue, pickDropKind, pickGemStat, specialDrops, stepDrop } from './drops';
import { LEVEL_DROP_WEIGHTS } from './constants';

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

describe('怪物等级掉落', () => {
  it('Lv1 总掉率 0.8%，Lv4 总掉率 3.5%：大怪掉得更多', () => {
    expect(specialDrops('slime', seq([0.0079, 0]))).toHaveLength(1);
    expect(specialDrops('slime', seq([0.0081, 0]))).toEqual([]);
    expect(specialDrops('brute', seq([0.034, 0]))).toHaveLength(1);
    expect(specialDrops('brute', seq([0.036, 0]))).toEqual([]);
  });

  it('Lv1 五类掉落分布按权重抽取', () => {
    const kindAt = (r: number) => specialDrops('slime', seq([0, r]))[0].kind;
    expect(kindAt(0)).toBe('heal');
    expect(kindAt(0.3129)).toBe('heal');
    expect(kindAt(0.313)).toBe('gem');
    expect(kindAt(0.6879)).toBe('gem');
    expect(kindAt(0.688)).toBe('coins');
    expect(kindAt(0.9129)).toBe('coins');
    expect(kindAt(0.913)).toBe('card');
    expect(kindAt(0.9879)).toBe('card');
    expect(kindAt(0.988)).toBe('draw');
  });

  it('宝石权重已按 75% 折算，其余四类等比补足', () => {
    const w = LEVEL_DROP_WEIGHTS[0];
    expect(w.gem).toBeCloseTo(37.5);
    // Lv1 实际宝石掉率 = 0.8% × 37.5% = 0.3%
    expect(pickDropKind(w, () => 0.4)).toBe('gem');
    expect(pickDropKind(w, () => 0.25)).toBe('heal');
    expect(w.heal + w.gem + w.coin + w.card + w.draw).toBeCloseTo(100);
  });

  it('精英 30% 掉一件，高等级更偏向卡牌与抽卡', () => {
    expect(specialDrops('elite', seq([0.31]))).toEqual([]);
    expect(specialDrops('elite', seq([0.29, 0.4])).map((d) => d.kind)).toEqual(['gem']);
    expect(specialDrops('elite', seq([0.29, 0.7])).map((d) => d.kind)).toEqual(['coins']);
    expect(specialDrops('elite', seq([0.29, 0.85])).map((d) => d.kind)).toEqual(['card']);
    expect(specialDrops('elite', seq([0.29, 0.95])).map((d) => d.kind)).toEqual(['draw']);
  });

  it('宝箱虫必掉 3 件：首件固定宝石，后两件独立抽取', () => {
    expect(specialDrops('treasure', seq([0.1, 0.2])).map((d) => d.kind)).toEqual([
      'gem',
      'gem',
      'gem',
    ]);
    expect(specialDrops('treasure', seq([0.5, 0.5])).map((d) => d.kind)).toEqual([
      'gem',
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
      'card',
      'draw',
    ]);
  });
});

describe('额外金币面额', () => {
  it('按怪物档次给基础值并随时间成长', () => {
    expect(coinPouchValue('slime', 0)).toBe(12);
    expect(coinPouchValue('slime', 600)).toBe(42);
    expect(coinPouchValue('brute', 300)).toBe(45);
    expect(coinPouchValue('elite', 600)).toBe(120);
    expect(coinPouchValue('treasure', 0)).toBe(30);
    expect(coinPouchValue('boss', 600)).toBe(320);
  });
});

describe('属性宝石', () => {
  it('只加单一属性，按权重抽取', () => {
    expect(pickGemStat(() => 0).id).toBe('dmg');
    expect(pickGemStat(() => 0.26).id).toBe('atkSpeed');
    expect(pickGemStat(() => 0.55).id).toBe('hp');
    expect(pickGemStat(() => 0.7).id).toBe('critDmg');
    expect(pickGemStat(() => 0.85).id).toBe('area');
    expect(pickGemStat(() => 0.99).id).toBe('crit');
  });
});

function seq(values: number[]): () => number {
  let i = 0;
  return () => values[i++] ?? 0;
}
