import { describe, expect, it } from 'vitest';
import {
  bossTerrainDamageMul,
  bossTerrainScaleMul,
  flameHit,
  flameRotateAngle,
  pickEventCandidate,
  pointSegmentDistance,
  poisonRadius,
  ringRadius,
  scatterMarks,
  specialEventAlertSeconds,
  specialEventPool,
  spreadGap,
  spreadMarks,
  stochasticRound,
  terrainEventCount,
  terrainSizeMul,
} from './threatEvents';
import type { EventKindId } from './rules';
import type { ThreatEventDef } from './types';

function def(id: string, unlockThreat = 2, weight = 1): ThreatEventDef {
  return {
    id,
    label: id,
    sub: id,
    icon: '火',
    color: 0xffffff,
    unlockThreat,
    weight,
    cooldown: 150,
    pattern: 'flame_vent',
    params: {
      count: 5,
      length: 130,
      width: 40,
      warn: 1,
      duration: 2,
      tickDmg: 8,
      tickInterval: 0.5,
    },
  };
}

describe('威胁特殊事件调度', () => {
  it('普通事件与地形事件同池等概率抽取', () => {
    const a = def('a', 2, 3);
    const b = def('b', 2, 1);
    const normal: EventKindId[] = ['surround', 'treasure'];
    expect(pickEventCandidate([], [], () => 0)).toBeNull();
    // 4 个条目各占 25%，地形事件的 weight 字段不再影响抽取
    expect(pickEventCandidate(normal, [a, b], () => 0)).toEqual({ type: 'normal', kind: 'surround' });
    expect(pickEventCandidate(normal, [a, b], () => 0.26)).toEqual({ type: 'normal', kind: 'treasure' });
    expect(pickEventCandidate(normal, [a, b], () => 0.51)).toEqual({ type: 'special', def: a });
    expect(pickEventCandidate(normal, [a, b], () => 0.99)).toEqual({ type: 'special', def: b });
  });

  it('事件卡时长覆盖地形事件本身：地火 / 火墙取预警，落雷取全部波次', () => {
    expect(specialEventAlertSeconds(def('a'))).toBe(1);
    const storm: ThreatEventDef = {
      id: 'storm',
      label: 'storm',
      sub: 'storm',
      icon: '雷',
      color: 0xffffff,
      unlockThreat: 3,
      weight: 1,
      cooldown: 10,
      pattern: 'lightning',
      params: {
        waves: 3,
        count: 4,
        radius: 56,
        warn: 0.6,
        interval: 1,
        tickDmg: 12,
      },
    };
    expect(specialEventAlertSeconds(storm)).toBeCloseTo(2.6);
    const wall: ThreatEventDef = {
      id: 'wall',
      label: 'wall',
      sub: 'wall',
      icon: '墙',
      color: 0xffffff,
      unlockThreat: 4,
      weight: 1,
      cooldown: 10,
      pattern: 'lava_wall',
      params: {
        length: 760,
        width: 64,
        widthMax: 120,
        warn: 1.2,
        duration: 3.5,
        tickDmg: 10,
        tickInterval: 0.5,
        drift: 70,
        count: 3,
      },
    };
    expect(specialEventAlertSeconds(wall)).toBeCloseTo(1.2);
    const fog: ThreatEventDef = {
      id: 'fog',
      label: 'fog',
      sub: 'fog',
      icon: '毒',
      color: 0xffffff,
      unlockThreat: 5,
      weight: 1,
      cooldown: 10,
      pattern: 'poison_fog',
      params: {
        count: 3,
        radius: 80,
        warn: 1,
        duration: 4,
        tickDmg: 5,
        tickInterval: 0.5,
        radiusMax: 120,
      },
    };
    expect(specialEventAlertSeconds(fog)).toBeCloseTo(1);
    const rock: ThreatEventDef = {
      id: 'rock',
      label: 'rock',
      sub: 'rock',
      icon: '岩',
      color: 0xffffff,
      unlockThreat: 6,
      weight: 1,
      cooldown: 10,
      pattern: 'boulder',
      params: {
        count: 2,
        radius: 46,
        speed: 230,
        warn: 1.2,
        tickDmg: 16,
        tickInterval: 0.5,
      },
    };
    expect(specialEventAlertSeconds(rock)).toBeCloseTo(1.2);
    const rain: ThreatEventDef = {
      id: 'rain',
      label: 'rain',
      sub: 'rain',
      icon: '陨',
      color: 0xffffff,
      unlockThreat: 6,
      weight: 1,
      cooldown: 10,
      pattern: 'meteor_rain',
      params: {
        waves: 3,
        count: 6,
        radius: 68,
        warn: 0.65,
        waveGap: 1,
        tickDmg: 18,
      },
    };
    // 陨石雨要覆盖全部波次：0.65 + 2 × 1 = 2.65 秒
    expect(specialEventAlertSeconds(rain)).toBeCloseTo(2.65);
  });

  it('Boss 地形大招按首领序号成长：伤害每只 +10%，尺寸 / 数量每只 +5%', () => {
    expect(bossTerrainScaleMul(1)).toBeCloseTo(1);
    expect(bossTerrainScaleMul(3)).toBeCloseTo(1.1);
    expect(bossTerrainDamageMul(1)).toBeCloseTo(1);
    expect(bossTerrainDamageMul(3)).toBeCloseTo(1.2);
    expect(bossTerrainDamageMul(6)).toBeCloseTo(1.5);
    // 序号缺失时按第 1 只处理，不出现负倍率
    expect(bossTerrainScaleMul(0)).toBeCloseTo(1);
    expect(bossTerrainDamageMul(0)).toBeCloseTo(1);
  });

  it('只返回当前威胁已解锁的事件', () => {
    const all = [def('a', 2), def('b', 3), def('c', 4)];
    expect(specialEventPool(1, all).map((d) => d.id)).toEqual([]);
    expect(specialEventPool(2, all).map((d) => d.id)).toEqual(['a']);
    expect(specialEventPool(3, all).map((d) => d.id)).toEqual(['a', 'b']);
  });

});

describe('地火喷口命中', () => {
  it('点到线段的距离在端点外会截断', () => {
    expect(pointSegmentDistance(5, 5, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(pointSegmentDistance(-5, 0, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(pointSegmentDistance(15, 0, 0, 0, 10, 0)).toBeCloseTo(5);
  });

  it('火柱判定是「到中轴线段距离 ≤ 半宽」，不是圆形范围', () => {
    // 喷口在原点，朝右，长 130 宽 40
    expect(flameHit(60, 0, 0, 0, 0, 130, 40)).toBe(true);
    expect(flameHit(60, 19.9, 0, 0, 0, 130, 40)).toBe(true);
    expect(flameHit(60, 20.1, 0, 0, 0, 130, 40)).toBe(false);
    // 末端是半圆帽：130 后 20px 内仍算命中，再远则出界
    expect(flameHit(140, 0, 0, 0, 0, 130, 40)).toBe(true);
    expect(flameHit(160, 0, 0, 0, 0, 130, 40)).toBe(false);
    expect(flameHit(-30, 0, 0, 0, 0, 130, 40)).toBe(false);
    // 朝下时判定跟着方向走
    expect(flameHit(0, 60, 0, 0, Math.PI / 2, 130, 40)).toBe(true);
    expect(flameHit(60, 0, 0, 0, Math.PI / 2, 130, 40)).toBe(false);
  });
});

describe('多落点事件的错开摆放', () => {
  it('落点间距以自身半径为单位的 1~3 倍随机取值', () => {
    expect(spreadGap(120, () => 0)).toBeCloseTo(120);
    expect(spreadGap(120, () => 0.5)).toBeCloseTo(240);
    expect(spreadGap(120, () => 1)).toBeCloseTo(360);
    expect(spreadGap(-10, () => 0.5)).toBe(0);
  });

  it('落点两两中心距不小于给定间距', () => {
    const marks = spreadMarks({
      cx: 0,
      cy: 0,
      count: 4,
      gap: () => 160,
      minDist: 40,
      maxDist: 220,
      baseAngle: 0.3,
      rand: () => 0.5,
    });
    expect(marks).toHaveLength(4);
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        const d = Math.hypot(marks[i].x - marks[j].x, marks[i].y - marks[j].y);
        expect(d).toBeGreaterThanOrEqual(160 - 1e-6);
      }
    }
  });

  it('首点固定在圆心时，其余落点与圆心保持间距', () => {
    const marks = spreadMarks({
      cx: 10,
      cy: 20,
      count: 4,
      gap: () => 180,
      minDist: 40,
      maxDist: 220,
      baseAngle: 0,
      rand: () => 0.5,
      pinned: true,
    });
    expect(marks[0]).toEqual({ x: 10, y: 20 });
    for (let i = 1; i < marks.length; i++) {
      const d = Math.hypot(marks[i].x - 10, marks[i].y - 20);
      expect(d).toBeGreaterThanOrEqual(180 - 1e-6);
    }
  });

  it('指定方位角时按给定角度摆放', () => {
    const angles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
    const marks = spreadMarks({
      cx: 0,
      cy: 0,
      count: 4,
      gap: () => 100,
      minDist: 100,
      maxDist: 100,
      angles,
      rand: () => 0,
    });
    expect(marks[0].x).toBeCloseTo(100);
    expect(marks[0].y).toBeCloseTo(0);
    expect(marks[1].y).toBeCloseTo(100);
    expect(marks[2].x).toBeCloseTo(-100);
  });

  it('间距放不下时退回最远候选且不越出半径区间', () => {
    const marks = spreadMarks({
      cx: 0,
      cy: 0,
      count: 3,
      gap: () => 500,
      minDist: 40,
      maxDist: 120,
      baseAngle: 0,
      rand: () => 0.9,
    });
    expect(marks).toHaveLength(3);
    for (const m of marks) {
      const d = Math.hypot(m.x, m.y);
      expect(d).toBeGreaterThanOrEqual(40 - 1e-6);
      expect(d).toBeLessThanOrEqual(120 + 1e-6);
    }
  });

  it('数量为 0 时不产生落点', () => {
    expect(
      spreadMarks({ cx: 0, cy: 0, count: 0, gap: () => 100, minDist: 10, maxDist: 20 })
    ).toEqual([]);
  });
});

describe('地形事件随威胁等级成长', () => {
  it('尺寸从解锁等级起每多 1 级威胁增大 5%', () => {
    expect(terrainSizeMul(5, 5)).toBeCloseTo(1);
    expect(terrainSizeMul(7, 5)).toBeCloseTo(1.1);
    expect(terrainSizeMul(10, 5)).toBeCloseTo(1.25);
    // 低于解锁等级不会倒扣
    expect(terrainSizeMul(3, 5)).toBeCloseTo(1);
  });

  it('数量按期望值随机取整：小数部分作为进位概率', () => {
    // 4 × (1 + 3 × 5%) = 4.6：60% 概率取 5
    expect(terrainEventCount(4, 8, 5, () => 0.5)).toBe(5);
    expect(terrainEventCount(4, 8, 5, () => 0.9)).toBe(4);
    // 整数倍率不额外进位
    expect(terrainEventCount(4, 5, 5, () => 0)).toBe(4);
    expect(stochasticRound(4.25, () => 0.3)).toBe(4);
    expect(stochasticRound(4.25, () => 0.2)).toBe(5);
    // 低于解锁等级不倒扣
    expect(terrainEventCount(6, 2, 3, () => 0)).toBe(6);
  });

  it('落点半径由点数与间距反推：相邻弦长恰好等于间距', () => {
    for (const n of [4, 6, 11]) {
      const gap = 100;
      const r = ringRadius(n, gap);
      expect(2 * r * Math.sin(Math.PI / n)).toBeCloseTo(gap, 6);
    }
    // 点数不足 2 时按 2 处理，避免除零
    expect(ringRadius(0, 100)).toBeCloseTo(50);
    expect(ringRadius(1, 100)).toBeCloseTo(50);
  });

  it('环带撒点全部落在给定半径内，首点可钉在中心', () => {
    let s = 1;
    const rand = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
    const marks = scatterMarks({
      cx: 10,
      cy: 20,
      count: 6,
      minR: 50,
      maxR: 80,
      gap: 60,
      pinned: true,
      rand,
    });
    expect(marks).toHaveLength(6);
    expect(marks[0]).toEqual({ x: 10, y: 20 });
    for (const m of marks.slice(1)) {
      const d = Math.hypot(m.x - 10, m.y - 20);
      expect(d).toBeGreaterThanOrEqual(50 - 1e-6);
      expect(d).toBeLessThanOrEqual(80 + 1e-6);
    }
  });
});

describe('地形形态曲线', () => {
  it('地火从锁定角单向匀速转满 180°', () => {
    expect(flameRotateAngle(0, 1, 0, 2)).toBeCloseTo(0);
    expect(flameRotateAngle(1, 0, 0, 2)).toBeCloseTo(1);
    // 顺时针转到一半时正好 +90°
    expect(flameRotateAngle(0, 1, 1, 2)).toBeCloseTo(Math.PI / 2, 5);
    // 逆时针转满时正好 -180°
    expect(flameRotateAngle(0, -1, 2, 2)).toBeCloseTo(-Math.PI, 5);
    // 超出持续时间按转满处理，不会继续转
    expect(flameRotateAngle(0, 1, 9, 2)).toBeCloseTo(Math.PI, 5);
    // 负时间按 0 处理
    expect(flameRotateAngle(0.5, 1, -1, 2)).toBeCloseTo(0.5);
  });

  it('毒雾按激活进度线性扩张并夹在 0~1', () => {
    expect(poisonRadius(80, 120, 0)).toBe(80);
    expect(poisonRadius(80, 120, 0.5)).toBe(100);
    expect(poisonRadius(80, 120, 1)).toBe(120);
    expect(poisonRadius(80, 120, 2)).toBe(120);
    expect(poisonRadius(80, 120, -1)).toBe(80);
  });
});
