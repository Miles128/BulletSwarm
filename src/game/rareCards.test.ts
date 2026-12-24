import { describe, expect, it } from 'vitest';
import { RARE_CARDS, WEAPONS } from './config';
import {
  RARE_CARD_CHANCE,
  applyRareCardEffects,
  canExecute,
  emptyRareEffects,
  rareAvailable,
  rareWeight,
} from './rareCards';
import { buildUpgradePool } from './upgrades';
import type { UpgradeState } from './upgrades';

const card = (id: string) => {
  const def = RARE_CARDS.find((c) => c.id === id);
  if (!def) throw new Error(`缺少稀有卡 ${id}`);
  return def;
};

const state = (overrides: Partial<UpgradeState> = {}): UpgradeState => ({
  weapons: WEAPONS.map((w) => ({
    id: w.id,
    tracks: w.tracks.map(() => 0),
  })),
  statStacks: new Map<string, number>(),
  curseStacks: new Map<string, number>(),
  leechStacks: 0,
  elapsed: 0,
  threat: 10,
  rareStacks: new Map<string, number>(),
  ...overrides,
});

describe('稀有卡数据', () => {
  it('共 11 张，按威胁 Lv.0 - Lv.10 逐级解锁', () => {
    expect(RARE_CARDS).toHaveLength(11);
    expect(RARE_CARDS.map((c) => c.unlockThreat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(RARE_CARDS.map((c) => c.id)).size).toBe(11);
  });

  it('可叠卡只有荆棘之心（5 层）与相位护盾（3 层）', () => {
    const stackable = RARE_CARDS.filter((c) => c.maxStacks > 1);
    expect(stackable.map((c) => [c.id, c.maxStacks])).toEqual([
      ['thornHeart', 5],
      ['phaseShield', 3],
    ]);
  });
});

describe('稀有卡权重', () => {
  it('每张稀有卡占单次抽卡的概率恒为 0.1%', () => {
    const pool = buildUpgradePool(state());
    const total = pool.reduce((n, p) => n + p.w, 0);
    const rares = pool.filter((p) => p.opt.kind === 'rare');
    expect(rares).toHaveLength(11);
    for (const r of rares) expect(r.w / total).toBeCloseTo(RARE_CARD_CHANCE, 5);
  });

  it('少一张稀有卡不会改变其他稀有卡的概率', () => {
    const full = buildUpgradePool(state());
    const reduced = buildUpgradePool(state({ rareStacks: new Map<string, number>([['executioner', 1]]) }));
    const share = (pool: ReturnType<typeof buildUpgradePool>, id: string): number => {
      const total = pool.reduce((n, p) => n + p.w, 0);
      const hit = pool.find((p) => p.opt.kind === 'rare' && p.opt.id === id);
      return hit ? hit.w / total : 0;
    };
    expect(share(full, 'soulLink')).toBeCloseTo(RARE_CARD_CHANCE, 5);
    expect(share(reduced, 'soulLink')).toBeCloseTo(RARE_CARD_CHANCE, 5);
    expect(share(reduced, 'executioner')).toBe(0);
  });

  it('未被威胁等级解锁的卡不进卡池', () => {
    const pool = buildUpgradePool(state({ threat: 3 }));
    const ids = pool.filter((p) => p.opt.kind === 'rare').map((p) => p.opt.id);
    expect(ids).toEqual(['scavenger', 'stillWater', 'tacticalRetreat', 'dashLeap']);
  });

  it('权重换算后单张概率与卡池规模无关', () => {
    const w = rareWeight(120, 11);
    expect(w / (120 + 11 * w)).toBeCloseTo(RARE_CARD_CHANCE, 6);
  });

  it('概率倍率 ×2 时单张稀有卡概率翻倍为 0.2%', () => {
    const w = rareWeight(120, 11, 2);
    expect(w / (120 + 11 * w)).toBeCloseTo(RARE_CARD_CHANCE * 2, 6);
  });
});

describe('稀有卡叠层', () => {
  it('不可叠卡达到上限后移出卡池', () => {
    expect(rareAvailable(card('scavenger'), 0)).toBe(true);
    expect(rareAvailable(card('scavenger'), 1)).toBe(false);
    expect(rareAvailable(card('thornHeart'), 4)).toBe(true);
    expect(rareAvailable(card('thornHeart'), 5)).toBe(false);
  });

  it('荆棘之心每叠 1 层减 0.5 秒冷却，最低 1 秒', () => {
    let eff = emptyRareEffects();
    const steps = [0, 1, 2, 3, 4].map(() => {
      eff = applyRareCardEffects(eff, card('thornHeart'));
      return eff.thornCd;
    });
    expect(steps).toEqual([3, 2.5, 2, 1.5, 1]);
    eff = applyRareCardEffects(eff, card('thornHeart'));
    expect(eff.thornCd).toBe(1);
  });

  it('相位护盾每叠 1 层 +1 上限、-1 秒充能，充能不低于 5 秒', () => {
    let eff = emptyRareEffects();
    const maxes: number[] = [];
    const intervals: number[] = [];
    for (let i = 0; i < 3; i++) {
      eff = applyRareCardEffects(eff, card('phaseShield'));
      maxes.push(eff.shieldMax);
      intervals.push(eff.shieldRecharge);
    }
    expect(maxes).toEqual([3, 4, 5]);
    expect(intervals).toEqual([15, 14, 13]);
    // 充能间隔下限由配置给死，反复叠加也不会低于 5 秒
    expect(eff.shieldRechargeMin).toBe(5);
  });

  it('拾荒者与冲刺类卡的倍率按乘区叠进本局参数', () => {
    let eff = emptyRareEffects();
    eff = applyRareCardEffects(eff, card('scavenger'));
    eff = applyRareCardEffects(eff, card('backupDash'));
    eff = applyRareCardEffects(eff, card('dashLeap'));
    expect(eff.pickupRangeMul).toBeCloseTo(1.6);
    expect(eff.dashCharges).toBe(2);
    expect(eff.dashCdMul).toBeCloseTo(1.6);
    expect(eff.dashDistanceMul).toBeCloseTo(1.8);
  });
});

describe('处决者', () => {
  it('生命低于阈值才可斩杀，阈值 0 表示未持有', () => {
    expect(canExecute(11, 100, 0.12)).toBe(true);
    expect(canExecute(12, 100, 0.12)).toBe(false);
    expect(canExecute(11, 100, 0)).toBe(false);
    expect(canExecute(0, 100, 0.12)).toBe(false);
  });
});
