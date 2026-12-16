import { describe, expect, it } from 'vitest';
import { loadMeta } from './meta';
import type { MetaProgress } from './meta';
import { metaBonusTotals, metaStatText } from './metaUpgrades';

/** 干净的存档：清空升级等级与钱包，避免环境里的 localStorage 干扰 */
const freshMeta = (): MetaProgress => {
  const meta = loadMeta();
  meta.upgrades = {};
  meta.wallet = 0;
  return meta;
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
    expect(metaStatText('loot', 1, 100)).toBe('累计 宝物掉率 +100%');
    expect(metaStatText('loot', 0.15, 15)).toBe('累计 宝物掉率 +15%');
  });
});

describe('局外升级文案', () => {
  it('百分比类按四舍五入显示', () => {
    expect(metaStatText('hp', 0.06, 3)).toBe('累计 生命上限 +6%');
    expect(metaStatText('cd', 0.05, 5)).toBe('累计 攻击间隔 −5%');
    expect(metaStatText('dmgTaken', 0.03, 3)).toBe('累计 受伤 −3%');
  });

  it('整张类显示整数', () => {
    expect(metaStatText('card', 3, 3)).toBe('累计 开局属性卡 +3 张');
    expect(metaStatText('revive', 2, 2)).toBe('累计 每局免死 2 次');
  });

  it('开局抽卡按等级拆成张数与概率', () => {
    expect(metaStatText('startCard', 12, 12)).toBe('累计 开局抽卡 1 张 + 20% 概率');
    expect(metaStatText('startCard', 7, 7)).toBe('累计 开局抽卡 0 张 + 70% 概率');
  });

  it('再生按累计值保留两位小数', () => {
    expect(metaStatText('regen', 0.45, 3)).toBe('累计 每 4 秒回复 0.45 点生命');
  });
});
