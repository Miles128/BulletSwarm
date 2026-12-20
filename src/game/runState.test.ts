import { describe, expect, it } from 'vitest';
import { BASE_HP } from './constants';
import { METER_WINDOW, createMeters, createRunState, tickMeters } from './runState';

describe('createRunState', () => {
  it('给出完整的初始值', () => {
    const run = createRunState(0);
    expect(run.hp).toBe(BASE_HP);
    expect(run.maxHp).toBe(BASE_HP);
    expect(run.level).toBe(1);
    expect(run.xp).toBe(0);
    expect(run.totalXp).toBe(0);
    expect(run.over).toBe(false);
    expect(run.firstPickDone).toBe(false);
    expect(run.threat).toBe(0);
    expect(run.statStacks.size).toBe(0);
    expect(run.curseStacks.size).toBe(0);
  });

  it('每次返回独立容器，重开不会共享上一局的数组与集合', () => {
    const a = createRunState(3);
    a.killsByMinute.push(99);
    a.statStacks.set('dmg', 5);
    a.curseStacks.set('glass', 1);
    a.baseStats.dmgMul = 9;

    const b = createRunState(3);
    expect(b.killsByMinute).toEqual([]);
    expect(b.statStacks.size).toBe(0);
    expect(b.curseStacks.size).toBe(0);
    expect(b.baseStats.dmgMul).toBe(1);
  });

  it('威胁等级随累计局数提升，并带回敌人强度倍率', () => {
    const low = createRunState(0);
    // 60 点跨过 0→1（20 点）与 1→2（28 点），升级经验需求进入 1.05^2 档
    const high = createRunState(60);
    expect(high.threat).toBeGreaterThan(low.threat);
    expect(high.enemyHpMul).toBeGreaterThan(low.enemyHpMul);
    expect(high.enemyDmgMul).toBeGreaterThan(low.enemyDmgMul);
    // 威胁不提供金币与经验加成，但会抬高局内升级经验需求
    expect(high.coinMul).toBe(1);
    expect(high.xpMul).toBe(1);
    expect(high.xpNext).toBeGreaterThan(low.xpNext);
  });
});

describe('实时 DPS / HPS 采样', () => {
  it('不足 1 秒时展示值保持 0，满 1 秒后等于该秒总量', () => {
    const m = createMeters(100);
    tickMeters(m, 0.5, 30, 5);
    expect(m.dpsValue).toBe(0);
    expect(m.hpsValue).toBe(0);
    tickMeters(m, 0.5, 30, 5);
    expect(m.dpsValue).toBe(60);
    expect(m.hpsValue).toBe(10);
  });

  it('窗口未满时按已填充的秒数取平均', () => {
    const m = createMeters(100);
    tickMeters(m, 1, 100, 0);
    expect(m.dpsValue).toBe(100);
    tickMeters(m, 1, 0, 0);
    expect(m.dpsValue).toBe(50);
  });

  it('超过窗口长度后滚动淘汰最早的秒', () => {
    const m = createMeters(100);
    for (let i = 0; i < METER_WINDOW; i++) tickMeters(m, 1, 100, 0);
    expect(m.dpsValue).toBe(100);
    tickMeters(m, 1, 0, 0);
    expect(m.dpsValue).toBe(80);
  });

  it('每局重置时采样归零', () => {
    const run = createRunState(0);
    expect(run.meters.dpsValue).toBe(0);
    expect(run.meters.hpsValue).toBe(0);
    expect(run.meters.lastHp).toBe(BASE_HP);
  });
});
