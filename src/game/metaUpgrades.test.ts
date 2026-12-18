import { describe, expect, it } from 'vitest';
import { META_UPGRADE_BY_ID } from './config';
import { loadMeta } from './meta';
import type { MetaProgress } from './meta';
import { metaBonusTotals, metaUpgradeText } from './metaUpgrades';

/** 干净存档：清空升级等级与钱包，避免环境里的 localStorage 干扰 */
const freshMeta = (): MetaProgress => {
  const meta = loadMeta();
  meta.upgrades = {};
  meta.wallet = 0;
  return meta;
};

const textOf = (id: string, lv: number): string => {
  const def = META_UPGRADE_BY_ID.get(id);
  if (!def) throw new Error(`unknown meta upgrade: ${id}`);
  return metaUpgradeText(def, lv);
};

describe('局外升级累计加成', () => {
  it('未购买时为全 0', () => {
    const totals = metaBonusTotals(freshMeta());
    expect(Object.values(totals).every((v) => v === 0)).toBe(true);
  });

  it('按 等级 × 每级数值 累加到对应 stat', () => {
    const meta = freshMeta();
    meta.upgrades.vitality = 3;
    meta.upgrades.edge = 2;
    const totals = metaBonusTotals(meta);
    expect(totals.hp).toBeCloseTo(0.06, 8);
    expect(totals.dmg).toBeCloseTo(0.02, 8);
    expect(totals.speed).toBe(0);
  });

  it('未购买的项保持 0', () => {
    const meta = freshMeta();
    meta.upgrades.vitality = 2;
    const totals = metaBonusTotals(meta);
    expect(totals.hp).toBeCloseTo(0.04, 8);
    expect(totals.dmg).toBe(0);
    expect(totals.dmgTaken).toBe(0);
  });

  it('鉴宝按每级 1% 累加宝物掉率', () => {
    const meta = freshMeta();
    meta.upgrades.loot = 100;
    expect(metaBonusTotals(meta).loot).toBeCloseTo(1, 8);
  });

  it('鉴宝文案按满级显示 +100%', () => {
    expect(textOf('loot', 100)).toBe('宝物掉率 +100% · 每级 +1%（首领固定掉落不变）');
    expect(textOf('loot', 15)).toBe('宝物掉率 +15% · 每级 +1%（首领固定掉落不变）');
  });
});

describe('局外升级文案', () => {
  it('百分比类按四舍五入显示', () => {
    expect(textOf('vitality', 3)).toBe('生命上限 +6% · 每级 +2%');
    expect(textOf('haste', 5)).toBe('攻击间隔 −5% · 每级 −1%（下限 40%）');
    expect(textOf('resist', 3)).toBe('受伤 −3% · 每级 −1%（上限 90%）');
  });

  it('0 级只显示每级效果，不出现 +0%', () => {
    expect(textOf('vitality', 0)).toBe('生命上限 每级 +2%');
  });

  it('整张类显示整数', () => {
    expect(textOf('legacy', 3)).toBe('开局属性卡 +3 张 · 每级 +1 张（卡池满后回血）');
    expect(textOf('undying', 2)).toBe('每局免死 2 次 · 每级 +1 次（回血 35%）');
  });

  it('开局抽卡按等级拆成张数与概率', () => {
    expect(textOf('headstart', 12)).toBe('开局抽卡 1 张 + 20% · 每级 10%（10 级必得 1 张）');
    expect(textOf('headstart', 7)).toBe('开局抽卡 70% · 每级 10%（10 级必得 1 张）');
  });

  it('多选按等级折算保底与概率', () => {
    expect(textOf('multipick', 0)).toBe('升级 4 选一 · 每级 10% 多抽 1 张（10 级保底）');
    expect(textOf('multipick', 2)).toBe('升级 4 选一 + 20% 多抽 1 张 · 每级 10%（10 级保底）');
  });

  it('再生按累计值保留两位小数', () => {
    expect(textOf('regen', 3)).toBe('每 4 秒回血 0.45 点 · 每级 +0.15 点');
  });
});
