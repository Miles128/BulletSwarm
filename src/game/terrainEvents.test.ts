import { describe, expect, it } from 'vitest';
import { TERRAIN_LEAD_MAX } from './constants';
import { predictedCenter } from './terrainEvents';
import type { TerrainEnv } from './terrainEvents';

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

  it('斜向预判只缩短长度，不改变方向', () => {
    const c = predictedCenter(env({ x: 10, y: 20 }, { x: 1200, y: 1600 }), 1);
    const dx = c.x - 10;
    const dy = c.y - 20;
    expect(Math.hypot(dx, dy)).toBeCloseTo(TERRAIN_LEAD_MAX);
    // 速度方向为 3:4，预判方向必须一致
    expect(dx / dy).toBeCloseTo(0.75, 6);
  });
});
