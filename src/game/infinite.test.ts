import { describe, expect, it } from 'vitest';
import { META_UPGRADES, ULTIMATES } from './config';
import { infiniteMeta, INFINITE_THREAT_LEVEL, INFINITE_UNCAPPED_LEVEL, metaMaxLevel } from './infinite';
import { loadMeta } from './meta';
import { metaBonusTotals } from './metaUpgrades';
import { threatLevel, threatTotalXp, ultimateCooldown, threatXpForLevel } from './rules';
import { ultimateCdLevel } from './ultimates';

describe('无限模式', () => {
  it('威胁等级固定按 Lv.20 折算', () => {
    expect(INFINITE_THREAT_LEVEL).toBe(20);
    expect(threatLevel(threatXpForLevel(20))).toBe(20);
    expect(threatLevel(threatXpForLevel(20) - 1)).toBe(19);
  });

  it('派生全满存档：所有局外升级满级、大招全解锁满冷却、不修改原存档', () => {
    const base = loadMeta();
    base.upgrades = { legacy: 2 };
    base.ultimateUnlocks = [];
    base.ultimateCdLevels = {};
    const view = infiniteMeta(base);
    expect(base.upgrades).toEqual({ legacy: 2 });
    expect(base.ultimateUnlocks).toEqual([]);
    for (const def of META_UPGRADES) {
      expect(view.upgrades[def.id]).toBe(metaMaxLevel(def));
      expect(metaMaxLevel(def)).toBe(Number.isFinite(def.max) ? def.max : INFINITE_UNCAPPED_LEVEL);
    }
    for (const ult of ULTIMATES) {
      expect(view.ultimateUnlocks).toContain(ult.id);
      expect(ultimateCdLevel(view, ult.id)).toBeGreaterThan(0);
      expect(ultimateCooldown(ultimateCdLevel(view, ult.id))).toBe(60);
    }
    expect(threatLevel(threatTotalXp(view.threatPoints, view.threatXpRemainder))).toBe(INFINITE_THREAT_LEVEL);
  });

  it('全满加成汇总与数据一致', () => {
    const view = infiniteMeta(loadMeta());
    const bonus = metaBonusTotals(view);
    expect(bonus.loot).toBeCloseTo(1, 8);
    expect(bonus.dmgTaken).toBeCloseTo(0.9, 8);
    expect(bonus.cd).toBeCloseTo(0.6, 8);
    expect(bonus.revive).toBe(5);
    expect(bonus.card).toBe(46);
    expect(bonus.pick5).toBeCloseTo(3, 8);
    expect(bonus.startCard).toBe(30);
    expect(bonus.hp).toBeCloseTo(0.6, 8);
    expect(bonus.dmg).toBeCloseTo(0.3, 8);
    expect(bonus.speed).toBeCloseTo(0.25, 8);
    expect(bonus.xp).toBeCloseTo(0.3, 8);
  });
});
