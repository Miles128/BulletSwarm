import { describe, expect, it } from 'vitest';
import { threatUnlocks } from './threatUnlocks';

const flat = (groups: ReturnType<typeof threatUnlocks>): string[] => groups.flatMap((g) => g.items);

describe('威胁升级解锁', () => {
  it('没有跨级时返回空数组', () => {
    expect(threatUnlocks(3, 3)).toEqual([]);
    expect(threatUnlocks(5, 2)).toEqual([]);
  });

  it('Lv0 → Lv1 解锁随身无人机，并固定附带 1 种首领大招', () => {
    const groups = threatUnlocks(0, 1);
    expect(groups).toHaveLength(1);
    expect(groups[0].level).toBe(1);
    expect(groups[0].items).toContain('新武器 · 随身无人机');
    expect(groups[0].items).toContain('首领专属大招 +1 种');
  });

  it('连续升级按等级分组，高威胁武器逐级解锁', () => {
    const groups = threatUnlocks(5, 7);
    expect(groups.map((g) => g.level)).toEqual([6, 7]);
    expect(groups[0].items).toContain('新武器 · 冰霜新星');
    expect(groups[0].items).not.toContain('新武器 · 环形刀刃');
    expect(groups[1].items).toContain('新武器 · 环形刀刃');
  });

  it('每一级都至少列出首领大招，不会出现空组', () => {
    for (const g of threatUnlocks(0, 10)) {
      expect(g.items.length).toBeGreaterThan(0);
      expect(g.items).toContain('首领专属大招 +1 种');
    }
  });

  it('地形事件与稀有卡随威胁等级一并列出', () => {
    const items = flat(threatUnlocks(0, 10));
    expect(items.some((s) => s.startsWith('地形事件 · '))).toBe(true);
    expect(items.some((s) => s.startsWith('稀有卡 · '))).toBe(true);
  });

  it('随机地形随威胁等级解锁并在升级提示中列出', () => {
    expect(flat(threatUnlocks(0, 1))).toContain('随机地形 · 缓行石墙');
    expect(flat(threatUnlocks(1, 2))).toContain('随机地形 · 随机滚石');
    expect(flat(threatUnlocks(2, 3))).toContain('随机地形 · 地刺机关');
  });
});
