import { describe, expect, it } from 'vitest';
import { buildMotes, moteState } from './backdropMotes';
import { THEME_BY_ID, makeRandomTheme } from './theme';

const PRESETS = ['candy', 'neon', 'sticker', 'pixel'] as const;

describe('背景浮尘', () => {
  it('每套主题生成固定数量、确定性布局且参数在合理范围', () => {
    for (const id of PRESETS) {
      const theme = THEME_BY_ID[id];
      const a = buildMotes(theme);
      expect(a, id).toEqual(buildMotes(theme));
      expect(a.length, id).toBe(12);
      for (const m of a) {
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.x).toBeLessThan(1);
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(m.y).toBeLessThan(1);
        expect(m.alpha).toBeGreaterThan(0.02);
        expect(m.alpha).toBeLessThanOrEqual(0.3);
        expect(m.size).toBeGreaterThanOrEqual(8);
        expect(m.breathe).toBeGreaterThan(0);
        expect(m.breathe).toBeLessThanOrEqual(0.8);
        expect(Number.isFinite(m.color)).toBe(true);
      }
      if (theme.pixel) {
        // 像素主题：缓慢自转的四角星
        expect(
          a.every((m) => m.star && m.spin !== 0),
          id
        ).toBe(true);
      } else {
        // 绘画主题：只飘柔光圆点，不带星形与自转
        expect(
          a.every((m) => !m.star && m.spin === 0),
          id
        ).toBe(true);
      }
    }
  });

  it('随机主题沿用同样的浮尘布局且旋转后的颜色仍有效', () => {
    const theme = makeRandomTheme(2024);
    expect(buildMotes(theme).length).toBe(12);
    for (const m of buildMotes(theme)) {
      expect(Number.isFinite(m.color)).toBe(true);
      expect(m.color).toBeGreaterThanOrEqual(0);
      expect(m.color).toBeLessThanOrEqual(0xffffff);
    }
  });

  it('moteState 始终归一化在视野内，透明度随时间呼吸且不会为负', () => {
    for (const m of buildMotes(THEME_BY_ID.neon)) {
      let minA = Infinity;
      let maxA = -Infinity;
      let moved = false;
      const start = moteState(m, 0);
      for (let i = 0; i < 40; i++) {
        const st = moteState(m, i * 0.75);
        expect(st.x).toBeGreaterThanOrEqual(0);
        expect(st.x).toBeLessThan(1);
        expect(st.y).toBeGreaterThanOrEqual(0);
        expect(st.y).toBeLessThan(1);
        expect(st.alpha).toBeGreaterThanOrEqual(0);
        expect(st.alpha).toBeLessThanOrEqual(m.alpha);
        minA = Math.min(minA, st.alpha);
        maxA = Math.max(maxA, st.alpha);
        if (Math.abs(st.x - start.x) + Math.abs(st.y - start.y) > 1e-4) moved = true;
      }
      expect(moved).toBe(true);
      expect(maxA - minA).toBeGreaterThan(m.alpha * 0.1);
      expect(moteState(m, 3)).toEqual(moteState(m, 3));
    }
  });

  it('像素主题星点带自转，转角随相位与时间变化', () => {
    const stars = buildMotes(THEME_BY_ID.pixel);
    expect(stars.every((m) => m.star)).toBe(true);
    for (const m of stars) {
      expect(moteState(m, 2).rotation).not.toBe(moteState(m, 0).rotation);
    }
  });
});
