import { describe, expect, it } from 'vitest';
import {
  AURA_TIER_MAX,
  OVER_TIER_MAX,
  auraTier,
  formDotCount,
  overTier,
  playerFormTexBase,
  playerFormTier,
} from './playerAura';

describe('playerFormTier', () => {
  it('前 3 级停留在 0 档', () => {
    expect(playerFormTier(1)).toBe(0);
    expect(playerFormTier(2)).toBe(0);
    expect(playerFormTier(3)).toBe(0);
  });

  it('4 / 7 / 10 / 13 / 17 级依次跨档', () => {
    expect(playerFormTier(4)).toBe(1);
    expect(playerFormTier(6)).toBe(1);
    expect(playerFormTier(7)).toBe(2);
    expect(playerFormTier(9)).toBe(2);
    expect(playerFormTier(10)).toBe(3);
    expect(playerFormTier(12)).toBe(3);
    expect(playerFormTier(13)).toBe(4);
    expect(playerFormTier(16)).toBe(4);
    expect(playerFormTier(17)).toBe(5);
  });

  it('最高档封顶后不再增长', () => {
    expect(playerFormTier(18)).toBe(AURA_TIER_MAX);
    expect(playerFormTier(99)).toBe(AURA_TIER_MAX);
  });

  it('非法等级按 0 档处理', () => {
    expect(playerFormTier(0)).toBe(0);
    expect(playerFormTier(-5)).toBe(0);
    expect(playerFormTier(Number.NaN)).toBe(0);
    expect(playerFormTier(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('旧光环映射保持同档', () => {
    for (const level of [1, 3, 4, 9, 13, 17, 40]) {
      expect(auraTier(level)).toBe(playerFormTier(level));
    }
  });
});

describe('overTier', () => {
  it('17 级前没有超限层', () => {
    expect(overTier(1)).toBe(0);
    expect(overTier(16)).toBe(0);
    expect(overTier(Number.NaN)).toBe(0);
  });

  it('17 级起每 3 级叠一层并封顶', () => {
    expect(overTier(17)).toBe(0);
    expect(overTier(19)).toBe(0);
    expect(overTier(20)).toBe(1);
    expect(overTier(23)).toBe(2);
    expect(overTier(29)).toBe(OVER_TIER_MAX);
    expect(overTier(999)).toBe(OVER_TIER_MAX);
  });
});

describe('playerFormTexBase', () => {
  it('按形态档位返回对应贴图基名', () => {
    expect(playerFormTexBase(1)).toBe('player');
    expect(playerFormTexBase(3)).toBe('player');
    expect(playerFormTexBase(4)).toBe('player_1');
    expect(playerFormTexBase(7)).toBe('player_2');
    expect(playerFormTexBase(10)).toBe('player_3');
    expect(playerFormTexBase(13)).toBe('player_4');
    expect(playerFormTexBase(17)).toBe('player_5');
    expect(playerFormTexBase(99)).toBe('player_5');
  });
});

describe('formDotCount', () => {
  it('各档基础数量逐级增加，超限层追加并封顶 8 颗', () => {
    expect(formDotCount(0)).toBe(0);
    expect(formDotCount(1)).toBe(1);
    expect(formDotCount(2)).toBe(2);
    expect(formDotCount(3)).toBe(3);
    expect(formDotCount(4)).toBe(4);
    expect(formDotCount(5)).toBe(6);
    expect(formDotCount(5, 1)).toBe(7);
    expect(formDotCount(5, 2)).toBe(8);
    expect(formDotCount(5, 99)).toBe(8);
  });

  it('档位入参越界被夹回合法范围', () => {
    expect(formDotCount(-1)).toBe(0);
    expect(formDotCount(99)).toBe(6);
  });
});
