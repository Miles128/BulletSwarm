import { describe, expect, it } from 'vitest';
import { SPECIAL_LAVA_RING_MUL, SPECIAL_MARK_GAP_MUL, TERRAIN_LEAD_MAX } from './constants';
import { planSpecialMarks, predictedCenter } from './terrainEvents';
import { ringRadius } from './threatEvents';
import type { TerrainContext, TerrainEnv } from './terrainEvents';
import type { FlameVentDef, LavaWallDef } from './types';

const LAVA: LavaWallDef = {
  id: 'lava_wall',
  label: '熔岩 · 火墙',
  sub: '火墙横贯战场，侧移离开',
  icon: '墙',
  color: 0xff5a6e,
  unlockThreat: 4,
  weight: 1,
  cooldown: 170,
  pattern: 'lava_wall',
  params: {
    length: 320,
    width: 120,
    widthMax: 200,
    warn: 0.65,
    duration: 4.5,
    tickDmg: 12,
    tickInterval: 0.5,
    drift: 140,
    count: 4,
  },
};

const FLAME: FlameVentDef = {
  id: 'flame_vent',
  label: '地火 · 喷口',
  sub: '火柱方向已标出，侧移离开',
  icon: '火',
  color: 0xff8fbd,
  unlockThreat: 2,
  weight: 1,
  cooldown: 150,
  pattern: 'flame_vent',
  params: { count: 11, length: 210, width: 32, warn: 0.75, duration: 3, tickDmg: 7, tickInterval: 0.5 },
};

const CTX: TerrainContext = { sizeMul: 1, countMul: 1, dmgMul: 1 };

function env(pos: { x: number; y: number }, vel: { x: number; y: number }): TerrainEnv {
  return {
    hazards: [],
    waves: [],
    playerPos: () => pos,
    playerVel: () => vel,
    banner: () => {},
    width: () => 1280,
    height: () => 720,
  };
}

describe('地形事件前摇预判', () => {
  it('按速度 × 前摇时长把落点提前到玩家将到达的位置', () => {
    const c = predictedCenter(env({ x: 100, y: 100 }, { x: 200, y: 0 }), 0.5);
    expect(c.x).toBeCloseTo(200);
    expect(c.y).toBeCloseTo(100);
  });

  it('静止时落点就是当前位置', () => {
    const c = predictedCenter(env({ x: 30, y: 40 }, { x: 0, y: 0 }), 0.75);
    expect(c).toEqual({ x: 30, y: 40 });
  });

  it('提前量封顶，冲刺瞬间不会把落点甩出战场', () => {
    const c = predictedCenter(env({ x: 0, y: 0 }, { x: 2000, y: 0 }), 0.75);
    expect(Math.hypot(c.x, c.y)).toBeCloseTo(TERRAIN_LEAD_MAX);
    expect(c.y).toBe(0);
  });

  it('地火喷口铺在距玩家 0.5L ~ 2.1L 的环形带内', () => {
    const e = env({ x: 1000, y: 1000 }, { x: 0, y: 0 });
    const len = FLAME.params.length;
    let nearest = Infinity;
    for (let i = 0; i < 30; i++) {
      const marks = planSpecialMarks(e, FLAME, CTX);
      expect(marks).toHaveLength(FLAME.params.count);
      for (const m of marks) {
        const r = Math.hypot(m.x - 1000, m.y - 1000);
        expect(r).toBeGreaterThanOrEqual(len * 0.5 - 1e-6);
        expect(r).toBeLessThanOrEqual(len * 2.1 + 1e-6);
        nearest = Math.min(nearest, r);
      }
    }
    // 内圈必须真的被用上：多次规划里至少有一根火柱落在 1L 以内
    expect(nearest).toBeLessThan(len);
  });

  it('熔岩火墙的落点环收到反推半径的 67%，贴到玩家近身', () => {
    const e = env({ x: 0, y: 0 }, { x: 0, y: 0 });
    const gap = LAVA.params.length * SPECIAL_MARK_GAP_MUL;
    const ringR = ringRadius(LAVA.params.count, gap) * SPECIAL_LAVA_RING_MUL;
    const marks = planSpecialMarks(e, LAVA, CTX);
    expect(marks).toHaveLength(LAVA.params.count);
    for (const m of marks) {
      const r = Math.hypot(m.x, m.y);
      expect(r).toBeGreaterThanOrEqual(ringR - 1e-6);
      expect(r).toBeLessThanOrEqual(ringR * 1.3 + 1e-6);
    }
  });

  it('斜向预判只缩短长度，不改变方向', () => {
    const c = predictedCenter(env({ x: 10, y: 20 }, { x: 1200, y: 1600 }), 1);
    const dx = c.x - 10;
    const dy = c.y - 20;
    expect(Math.hypot(dx, dy)).toBeCloseTo(TERRAIN_LEAD_MAX);
    // 速度方向为 3:4，预判方向必须一致
    expect(dx / dy).toBeCloseTo(0.75, 6);
  });
});
