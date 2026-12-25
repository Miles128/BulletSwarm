import {
  TERRAIN_FEATURE_CHANCE_BASE,
  TERRAIN_FEATURE_CHANCE_MAX,
  TERRAIN_FEATURE_CHANCE_STEP,
  TERRAIN_FEATURE_FIRST_MIN,
  TERRAIN_FEATURE_FIRST_STEP,
} from '../constants';
import { terrainDamageMul, scatterMarks } from '../threatEvents';
import type { TerrainFeatureDef } from '../types';

/** 距离解锁等级的威胁级差：低于解锁等级按 0 处理 */
function threatStep(def: TerrainFeatureDef, threat: number): number {
  return Math.max(0, Math.floor(threat) - def.unlockThreat);
}

export function terrainFeatureUnlocked(def: TerrainFeatureDef, threat: number): boolean {
  return Math.floor(threat) >= def.unlockThreat;
}

/** 首次出现延迟：解锁后每多 1 级威胁提前 0.5 秒，最低 4 秒 */
export function terrainFeatureFirstAt(def: TerrainFeatureDef, threat: number): number {
  return Math.max(TERRAIN_FEATURE_FIRST_MIN, def.firstAt - threatStep(def, threat) * TERRAIN_FEATURE_FIRST_STEP);
}

/** 每次全局判定触发随机地形的概率：低威胁非常低，随威胁缓慢提升并封顶 */
export function terrainFeatureSpawnChance(threat: number): number {
  const t = Math.max(0, Math.floor(threat));
  return Math.min(TERRAIN_FEATURE_CHANCE_MAX, TERRAIN_FEATURE_CHANCE_BASE + t * TERRAIN_FEATURE_CHANCE_STEP);
}

/** 每波数量：随威胁逐级增加，封顶 countMax */
export function terrainFeatureCount(def: TerrainFeatureDef, threat: number): number {
  return Math.min(def.countMax, Math.floor(def.count + threatStep(def, threat) * def.countStep + 1e-9));
}

/** 触发间隔：随威胁逐级缩短，不低于 intervalMin */
export function terrainFeatureInterval(def: TerrainFeatureDef, threat: number): number {
  return Math.max(def.intervalMin, def.interval - threatStep(def, threat) * def.intervalStep);
}

/** 地形尺寸：随威胁逐级放大，封顶 radiusMax */
export function terrainFeatureRadius(def: TerrainFeatureDef, threat: number): number {
  return Math.min(def.radiusMax, def.radius + threatStep(def, threat) * def.radiusStep);
}

/** 岩柱持续秒数：随威胁逐级延长，封顶 durationMax */
export function terrainPillarDuration(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'pillar') return 0;
  return Math.min(def.durationMax, def.duration + threatStep(def, threat) * def.durationStep);
}

/** 岩柱同时存在上限：随威胁逐级增加，封顶 maxActiveMax */
export function terrainPillarMaxActive(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'pillar') return 0;
  return Math.min(def.maxActiveMax, def.maxActive + threatStep(def, threat) * def.maxActiveStep);
}

/** 缓行石墙的长度：随威胁逐级加长，封顶 lengthMax */
export function terrainWallLength(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'wall') return 0;
  return Math.min(def.lengthMax, def.length + threatStep(def, threat) * def.lengthStep);
}

/** 缓行石墙的漂移速度：随威胁逐级提高，封顶 speedMax */
export function terrainWallSpeed(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'wall') return 0;
  return Math.min(def.speedMax, def.speed + threatStep(def, threat) * def.speedStep);
}

/** 缓行石墙的持续秒数：随威胁逐级延长，封顶 durationMax */
export function terrainWallDuration(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'wall') return 0;
  return Math.min(def.durationMax, def.duration + threatStep(def, threat) * def.durationStep);
}

/** 缓行石墙同时存在上限：随威胁逐级增加，封顶 maxActiveMax */
export function terrainWallMaxActive(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'wall') return 0;
  return Math.min(def.maxActiveMax, def.maxActive + threatStep(def, threat) * def.maxActiveStep);
}

/** 滚石速度：随威胁逐级提高，封顶 speedMax */
export function terrainRollerSpeed(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'roller') return 0;
  return Math.min(def.speedMax, def.speed + threatStep(def, threat) * def.speedStep);
}

/** 地刺单轮弹出时长：随威胁逐级延长，封顶 cycleActiveMax */
export function terrainSpikeActive(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'spike') return 0;
  return Math.min(def.cycleActiveMax, def.cycleActive + threatStep(def, threat) * def.cycleActiveStep);
}

/** 地形伤害：沿用地形事件的威胁伤害倍率（每级 +5%，最高 +50%） */
export function terrainFeatureDamage(def: TerrainFeatureDef, threat: number): number {
  if (def.kind !== 'roller' && def.kind !== 'spike') return 0;
  return Math.max(1, Math.round(def.tickDmg * terrainDamageMul(threat)));
}

/** 圆形障碍物与可被推开的圆形碰撞体 */
export interface CircleObstacle {
  x: number;
  y: number;
  radius: number;
}

export interface CircleBody {
  x: number;
  y: number;
}

/**
 * 把圆形碰撞体推出所有障碍物（逐轮迭代两次处理夹角重叠），直接原地修改 body，
 * 不分配临时对象，逐帧给成百上千敌人调用也零 GC 压力。返回是否发生过碰撞。
 */
export function resolveCircleInto(body: CircleBody, radius: number, obstacles: readonly CircleObstacle[]): boolean {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const dx = body.x - o.x;
      const dy = body.y - o.y;
      const min = radius + o.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      hit = true;
      const d = Math.sqrt(d2);
      if (d < 1e-6) {
        body.x = o.x + min;
        body.y = o.y;
        continue;
      }
      const push = (min - d) / d;
      body.x += dx * push;
      body.y += dy * push;
    }
  }
  return hit;
}

/** 点（带半径）是否落在任一障碍物内，用于弹道拦截 */
export function pointBlocked(x: number, y: number, radius: number, obstacles: readonly CircleObstacle[]): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const min = radius + o.radius;
    const dx = x - o.x;
    const dy = y - o.y;
    if (dx * dx + dy * dy < min * min) return true;
  }
  return false;
}

/** 缓行石墙：以中心 + 朝向 + 半长 + 半厚描述的胶囊形障碍 */
export interface WallObstacle {
  x: number;
  y: number;
  angle: number;
  halfLen: number;
  radius: number;
}

/** 把圆形碰撞体推出所有缓行石墙，原地修改 body 不分配临时对象 */
export function resolveWallInto(body: CircleBody, radius: number, walls: readonly WallObstacle[]): boolean {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const cos = Math.cos(w.angle);
      const sin = Math.sin(w.angle);
      const rx = body.x - w.x;
      const ry = body.y - w.y;
      const along = Math.max(-w.halfLen, Math.min(w.halfLen, rx * cos + ry * sin));
      const cx = w.x + cos * along;
      const cy = w.y + sin * along;
      const dx = body.x - cx;
      const dy = body.y - cy;
      const min = radius + w.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      hit = true;
      const d = Math.sqrt(d2);
      if (d < 1e-6) {
        // 正好压在墙中心线上：沿墙面法线推开
        body.x = cx - sin * min;
        body.y = cy + cos * min;
        continue;
      }
      const push = (min - d) / d;
      body.x += dx * push;
      body.y += dy * push;
    }
  }
  return hit;
}

/** 点（带半径）是否落在任一缓行石墙内 */
export function pointBlockedByWalls(x: number, y: number, radius: number, walls: readonly WallObstacle[]): boolean {
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const cos = Math.cos(w.angle);
    const sin = Math.sin(w.angle);
    const along = Math.max(-w.halfLen, Math.min(w.halfLen, (x - w.x) * cos + (y - w.y) * sin));
    const dx = x - (w.x + cos * along);
    const dy = y - (w.y + sin * along);
    const min = radius + w.radius;
    if (dx * dx + dy * dy < min * min) return true;
  }
  return false;
}

/** 随机滚石生成计划：从目标点外侧的随机方向滚入，角度指向目标点 */
export interface RollerSpawnPlan {
  /** 出生点（目标点外侧 spawnDist 处） */
  x: number;
  y: number;
  /** 目标瞄准点 */
  aimX: number;
  aimY: number;
  /** 滚动方向（弧度），从出生点指向瞄准点 */
  angle: number;
}

/**
 * 滚石生成规划：先在玩家四周撒下瞄准点（彼此保持 2R 间距），
 * 再给每颗滚石随机一个从外侧切入的方位，保证路径穿过对应瞄准点且方向多变。
 */
export function planRollerSpawns(
  cx: number,
  cy: number,
  count: number,
  radius: number,
  spawnDist: number,
  rand: () => number = Math.random
): RollerSpawnPlan[] {
  const aims = scatterMarks({
    cx,
    cy,
    count,
    minR: 0,
    maxR: radius * 6,
    gap: radius * 2,
    rand,
  });
  const out: RollerSpawnPlan[] = [];
  for (const aim of aims) {
    const from = rand() * Math.PI * 2;
    const x = aim.x + Math.cos(from) * spawnDist;
    const y = aim.y + Math.sin(from) * spawnDist;
    out.push({ x, y, aimX: aim.x, aimY: aim.y, angle: Math.atan2(aim.y - y, aim.x - x) });
  }
  return out;
}
