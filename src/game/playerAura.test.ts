import { describe, expect, it } from 'vitest';
import { AURA_TIER_MAX, auraTier } from './playerAura';

describe('auraTier', () => {
  it('前 3 级停留在 0 档', () => {
    expect(auraTier(1)).toBe(0);
    expect(auraTier(2)).toBe(0);
    expect(auraTier(3)).toBe(0);
  });

  it('4 级起每 3 级升一档', () => {
    expect(auraTier(4)).toBe(1);
    expect(auraTier(6)).toBe(1);
    expect(auraTier(7)).toBe(2);
    expect(auraTier(9)).toBe(2);
    expect(auraTier(10)).toBe(3);
    expect(auraTier(12)).toBe(3);
    expect(auraTier(13)).toBe(4);
  });

  it('档位封顶后不再增长', () => {
    expect(auraTier(16)).toBe(AURA_TIER_MAX);
    expect(auraTier(99)).toBe(AURA_TIER_MAX);
  });

  it('非法等级按 0 档处理', () => {
    expect(auraTier(0)).toBe(0);
    expect(auraTier(-5)).toBe(0);
    expect(auraTier(Number.NaN)).toBe(0);
    expect(auraTier(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
