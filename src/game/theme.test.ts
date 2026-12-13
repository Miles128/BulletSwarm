import { describe, expect, it } from 'vitest';
import { THEMES, THEME_BY_ID, makeRandomTheme, readableTextColor } from './theme';

describe('随机配色主题', () => {
  it('同一种子生成完全一致的配色', () => {
    expect(makeRandomTheme(12345)).toEqual(makeRandomTheme(12345));
  });

  it('随机主题保留完整调色板与预设风格标记', () => {
    const random = makeRandomTheme(7);
    expect(random.id).toBe('random');
    expect(random.name).toBe('随机');
    expect(Object.keys(random.palette).sort()).toEqual(Object.keys(THEME_BY_ID.candy.palette).sort());
    expect(random.bg).toMatch(/^#[0-9a-f]{6}$/);
    for (const color of Object.values(random.palette)) expect(typeof color).toBe('number');
  });

  it('主题列表包含四套预设与随机主题', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['candy', 'neon', 'sticker', 'pixel', 'random']);
  });

  it('浅色主题下飘字自动压暗，深色主题保持原色', () => {
    const dark = readableTextColor('#ffd166', THEME_BY_ID.candy);
    expect(dark).toMatch(/^#[0-9a-f]{6}$/);
    expect(dark).not.toBe('#ffd166');
    const white = readableTextColor('#ffffff', THEME_BY_ID.candy);
    expect(white).toMatch(/^#[0-9a-f]{6}$/);
    expect(white).not.toBe('#ffffff');
    expect(readableTextColor('#ffd166', THEME_BY_ID.neon)).toBe('#ffd166');
  });
});
