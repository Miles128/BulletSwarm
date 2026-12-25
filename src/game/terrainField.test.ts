import { describe, expect, it, vi } from 'vitest';
import { TERRAIN_FEATURE_GLOBAL_GAP } from './constants';
import { TERRAIN_FEATURE_BY_ID } from './config';
import type { PillarFeatureDef, RollerFeatureDef, SpikeFeatureDef, WallFeatureDef } from './types';
import type { BossHazard, Enemy } from './entities';
import { SpatialHash } from './spatial';
import { TerrainFieldSystem } from './terrainField';
import type { TerrainFieldHost } from './terrainField';
import { fakeEnemy, fakeFx, fakeScene } from './headlessTest';
import { terrainDamageMul } from './threatEvents';
import {
  planRollerSpawns,
  pointBlocked,
  pointBlockedByWalls,
  resolveCircleInto,
  resolveWallInto,
  terrainFeatureCount,
  terrainFeatureDamage,
  terrainFeatureFirstAt,
  terrainFeatureInterval,
  terrainFeatureRadius,
  terrainFeatureSpawnChance,
  terrainFeatureUnlocked,
  terrainPillarDuration,
  terrainPillarMaxActive,
  terrainRollerSpeed,
  terrainSpikeActive,
  terrainWallDuration,
  terrainWallLength,
  terrainWallMaxActive,
  terrainWallSpeed,
} from './rules/terrain';

const PILLAR = TERRAIN_FEATURE_BY_ID.get('rock_pillar') as PillarFeatureDef;
const WALL = TERRAIN_FEATURE_BY_ID.get('slow_wall') as WallFeatureDef;
const ROLLER = TERRAIN_FEATURE_BY_ID.get('rolling_boulder') as RollerFeatureDef;
const SPIKE = TERRAIN_FEATURE_BY_ID.get('spike_trap') as SpikeFeatureDef;

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function advance(sys: TerrainFieldSystem, seconds: number, step = 0.1): void {
  const n = Math.max(1, Math.round(seconds / step));
  for (let i = 0; i < n; i++) sys.update(step);
}

/** 只把下一次全局判定强制为成功，其余随机仍交给固定种子序列，避免影响散布与冷却抖动 */
function forceNextSpawn(seed = 7): ReturnType<typeof vi.spyOn> {
  const rnd = seeded(seed);
  let first = true;
  return vi.spyOn(Math, 'random').mockImplementation(() => {
    if (first) {
      first = false;
      return 0;
    }
    return rnd();
  });
}

function advanceForced(sys: TerrainFieldSystem, seconds: number): void {
  const spy = forceNextSpawn();
  advance(sys, seconds);
  spy.mockRestore();
}

function makeRig(threat = 0) {
  const rig = fakeScene();
  const player = { x: 0, y: 0 };
  const enemies: Enemy[] = [];
  const hash = new SpatialHash<Enemy>(72);
  const hazards: BossHazard[] = [];
  let invulnerable = false;
  const damagePlayer = vi.fn();
  const dealDamage = vi.fn((e: Enemy, base: number) => {
    e.hp -= base;
    return base;
  });
  const host: TerrainFieldHost = {
    playerPos: () => player,
    playerInvulnerable: () => invulnerable,
    damagePlayer,
    hash: () => hash,
    dealDamage,
    hazards,
    threat: () => threat,
    fx: fakeFx(),
    banner: vi.fn(),
    width: () => 800,
    height: () => 600,
  };
  const sys = new TerrainFieldSystem(rig.scene, host);
  return {
    sys,
    player,
    enemies,
    hash,
    hazards,
    damagePlayer,
    dealDamage,
    host,
    setInvulnerable: (v: boolean) => {
      invulnerable = v;
    },
  };
}

describe('随机地形纯规则', () => {
  it('解锁门槛：岩柱开局可用，缓行石墙威胁 1、滚石威胁 2、地刺威胁 3 才出现', () => {
    expect(terrainFeatureUnlocked(PILLAR, 0)).toBe(true);
    expect(terrainFeatureUnlocked(WALL, 0)).toBe(false);
    expect(terrainFeatureUnlocked(WALL, 1)).toBe(true);
    expect(terrainFeatureUnlocked(ROLLER, 0)).toBe(false);
    expect(terrainFeatureUnlocked(ROLLER, 2)).toBe(true);
    expect(terrainFeatureUnlocked(SPIKE, 2)).toBe(false);
    expect(terrainFeatureUnlocked(SPIKE, 3)).toBe(true);
  });

  it('数量、频率、尺寸、速度、持续与伤害随威胁等级逐步成长并封顶', () => {
    for (const def of [PILLAR, WALL, ROLLER, SPIKE]) {
      expect(terrainFeatureCount(def, def.unlockThreat + 40)).toBe(def.countMax);
      expect(terrainFeatureInterval(def, def.unlockThreat + 40)).toBe(def.intervalMin);
      expect(terrainFeatureRadius(def, def.unlockThreat + 40)).toBe(def.radiusMax);
      expect(terrainFeatureFirstAt(def, def.unlockThreat + 100)).toBe(4);
      expect(terrainFeatureCount(def, def.unlockThreat)).toBe(def.count);
      expect(terrainFeatureInterval(def, def.unlockThreat)).toBe(def.interval);
    }
    expect(terrainFeatureCount(PILLAR, 4)).toBeGreaterThan(terrainFeatureCount(PILLAR, 0));
    expect(terrainFeatureInterval(ROLLER, 4)).toBeLessThan(terrainFeatureInterval(ROLLER, 2));
    expect(terrainFeatureRadius(SPIKE, 5)).toBeGreaterThan(terrainFeatureRadius(SPIKE, 3));
    expect(terrainPillarDuration(PILLAR, 30)).toBe(PILLAR.durationMax);
    expect(terrainPillarMaxActive(PILLAR, 30)).toBe(PILLAR.maxActiveMax);
    expect(terrainWallLength(WALL, 40)).toBe(WALL.lengthMax);
    expect(terrainWallSpeed(WALL, 40)).toBe(WALL.speedMax);
    expect(terrainWallDuration(WALL, 40)).toBe(WALL.durationMax);
    expect(terrainWallMaxActive(WALL, 40)).toBe(WALL.maxActiveMax);
    expect(terrainRollerSpeed(ROLLER, 30)).toBe(ROLLER.speedMax);
    expect(terrainSpikeActive(SPIKE, 30)).toBe(SPIKE.cycleActiveMax);
    expect(terrainFeatureDamage(ROLLER, 100)).toBe(Math.round(ROLLER.tickDmg * terrainDamageMul(100)));
    expect(terrainFeatureDamage(ROLLER, 100)).toBe(Math.round(ROLLER.tickDmg * 1.5));
    expect(terrainFeatureDamage(PILLAR, 10)).toBe(0);
    expect(terrainFeatureDamage(WALL, 10)).toBe(0);
  });

  it('低威胁出现概率极低并随威胁缓慢提升封顶，单个与全局间隔均不少于 25 秒', () => {
    for (const def of [PILLAR, WALL, ROLLER, SPIKE]) {
      expect(def.intervalMin).toBeGreaterThanOrEqual(25);
    }
    expect(TERRAIN_FEATURE_GLOBAL_GAP).toBeGreaterThanOrEqual(25);
    expect(terrainFeatureSpawnChance(0)).toBeCloseTo(0.35);
    expect(terrainFeatureSpawnChance(3)).toBeLessThan(0.5);
    expect(terrainFeatureSpawnChance(10)).toBeGreaterThan(terrainFeatureSpawnChance(1));
    expect(terrainFeatureSpawnChance(100)).toBeCloseTo(0.9);
    // 威胁 0 每 25 秒判定一次，2 分钟至多 4 次判定，期望出现次数保持在 1-2 次之间
    expect(4 * terrainFeatureSpawnChance(0)).toBeLessThanOrEqual(1.5);
  });

  it('缓行石墙胶囊碰撞：推离墙面、端头可绕过，弹道拦截覆盖整段墙', () => {
    const walls = [{ x: 100, y: 0, angle: Math.PI / 2, halfLen: 100, radius: 18 }];
    const body = { x: 75, y: 0 };
    expect(resolveWallInto(body, 10, walls)).toBe(true);
    expect(body.x).toBeCloseTo(72);
    expect(body.y).toBeCloseTo(0);
    // 端头外侧：接近端点时按圆形推离
    const nearEnd = { x: 100, y: 125 };
    expect(resolveWallInto(nearEnd, 10, walls)).toBe(true);
    expect(Math.hypot(nearEnd.x - 100, nearEnd.y - 100)).toBeCloseTo(28);
    const far = { x: 150, y: 0 };
    expect(resolveWallInto(far, 10, walls)).toBe(false);
    expect(pointBlockedByWalls(100, 50, 2, walls)).toBe(true);
    expect(pointBlockedByWalls(100, 150, 2, walls)).toBe(false);
  });

  it('圆形阻挡把碰撞体推出障碍并保留切向滑动，点拦截用于弹道', () => {
    const obstacles = [{ x: 100, y: 0, radius: 30 }];
    const body = { x: 75, y: 0 };
    expect(resolveCircleInto(body, 10, obstacles)).toBe(true);
    expect(body.x).toBeCloseTo(60);
    expect(body.y).toBeCloseTo(0);
    // 斜向撞入：推离到最小间距，同时保留 y 方向分量（沿边滑动）
    const slant = { x: 75, y: 12 };
    expect(resolveCircleInto(slant, 10, obstacles)).toBe(true);
    expect(Math.hypot(slant.x - 100, slant.y)).toBeCloseTo(40);
    expect(slant.y).toBeGreaterThan(12);
    expect(pointBlocked(100, 0, 2, obstacles)).toBe(true);
    expect(pointBlocked(69, 0, 2, obstacles)).toBe(true);
    expect(pointBlocked(68, 0, 2, obstacles)).toBe(false);
  });

  it('滚石生成规划保持数量并从瞄准点外侧随机方向切入', () => {
    const plans = planRollerSpawns(0, 0, 4, 42, 500, seeded(7));
    expect(plans).toHaveLength(4);
    for (const p of plans) {
      const dx = p.aimX - p.x;
      const dy = p.aimY - p.y;
      expect(Math.hypot(dx, dy)).toBeCloseTo(500);
      expect(Math.atan2(dy, dx)).toBeCloseTo(p.angle);
    }
  });
});

describe('TerrainFieldSystem 无头集成', () => {
  it('威胁 0 先刷出阻挡岩柱：拦截弹道并阻挡玩家碰撞体', () => {
    const { sys, host } = makeRig(0);
    advanceForced(sys, PILLAR.firstAt + 0.2);
    expect(sys.pillars.length).toBeGreaterThan(0);
    const pillar = sys.pillars[0];
    expect(host.banner).toHaveBeenCalledWith('随机地形 · 岩柱', PILLAR.sub);
    expect(sys.blockedAt(pillar.x, pillar.y, 4)).toBe(true);
    expect(sys.blockedAt(pillar.x + pillar.radius + 20, pillar.y, 4)).toBe(false);
    const body = { x: pillar.x + 2, y: pillar.y };
    sys.collidePoint(body, 12);
    expect(Math.hypot(body.x - pillar.x, body.y - pillar.y)).toBeCloseTo(pillar.radius + 12);
  });

  it('缓行石墙在威胁 1 解锁：随机方向缓慢漂移并阻挡移动与弹道', () => {
    const locked = makeRig(0);
    advance(locked.sys, 60);
    expect(locked.sys.walls).toHaveLength(0);

    const { sys, host } = makeRig(1);
    // 第一次全局判定先轮到岩柱，下一轮（全局间隔后）轮到石墙
    advanceForced(sys, PILLAR.firstAt + 0.2);
    advanceForced(sys, TERRAIN_FEATURE_GLOBAL_GAP);
    expect(sys.walls.length).toBeGreaterThan(0);
    const wall = sys.walls[0];
    expect(host.banner).toHaveBeenCalledWith('随机地形 · 缓行石墙', WALL.sub);
    expect(sys.blockedAt(wall.x, wall.y, 4)).toBe(true);
    const body = { x: wall.x, y: wall.y };
    sys.collidePoint(body, 10);
    expect(Math.hypot(body.x - wall.x, body.y - wall.y)).toBeCloseTo(wall.radius + 10);
    const x0 = wall.x;
    const y0 = wall.y;
    advance(sys, 1);
    expect(Math.hypot(wall.x - x0, wall.y - y0)).toBeCloseTo(terrainWallSpeed(WALL, 1), 1);
  });

  it('滚石在威胁 2 解锁：生成 boulder 危险区，尺寸与伤害按威胁缩放', () => {
    const locked = makeRig(1);
    advance(locked.sys, 80);
    expect(locked.hazards.some((h) => h.kind === 'boulder')).toBe(false);
    expect(locked.sys.traps).toHaveLength(0);

    const { sys, hazards, host } = makeRig(2);
    advanceForced(sys, PILLAR.firstAt + 0.2);
    advanceForced(sys, TERRAIN_FEATURE_GLOBAL_GAP);
    const rocks = hazards.filter((h) => h.kind === 'boulder');
    expect(rocks.length).toBeGreaterThan(0);
    expect(rocks[0].radius).toBeCloseTo(terrainFeatureRadius(ROLLER, 2));
    expect(rocks[0].dmg).toBe(terrainFeatureDamage(ROLLER, 2));
    expect(Math.hypot(rocks[0].vx ?? 0, rocks[0].vy ?? 0)).toBeCloseTo(terrainRollerSpeed(ROLLER, 2));
    expect(host.banner).toHaveBeenCalledWith('随机地形 · 随机滚石', ROLLER.sub);
  });

  it('任意两次随机地形出现至少间隔 25 秒', () => {
    const { sys, hazards } = makeRig(2);
    advanceForced(sys, PILLAR.firstAt + 0.2); // 首次判定：岩柱
    advanceForced(sys, TERRAIN_FEATURE_GLOBAL_GAP); // 第二轮判定：滚石
    const rocks = hazards.filter((h) => h.kind === 'boulder').length;
    expect(rocks).toBeGreaterThan(0);
    const pillars = sys.pillars.length;
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    // 不到 25 秒：即使概率判定必然通过也不会生成新地形
    advance(sys, 24);
    expect(hazards.filter((h) => h.kind === 'boulder').length).toBe(rocks);
    expect(sys.pillars.length).toBeLessThanOrEqual(pillars);
    expect(sys.walls).toHaveLength(0);
    expect(sys.traps).toHaveLength(0);
    // 满 25 秒后下一轮判定生效，会出现新的随机地形
    advance(sys, 2);
    spy.mockRestore();
    expect(
      hazards.filter((h) => h.kind === 'boulder').length > rocks || sys.pillars.length > 0 || sys.walls.length > 0
    ).toBe(true);
  });

  it('地刺机关在威胁 3 解锁：预警后弹刺同时伤害玩家与敌人，轮数用尽后消失', () => {
    const { sys, player, enemies, hash, damagePlayer, dealDamage, host } = makeRig(3);
    // 前三轮全局判定依次轮到岩柱、滚石、地刺，再推进到地刺预警结束进入弹刺
    advanceForced(sys, PILLAR.firstAt + 0.2);
    advanceForced(sys, TERRAIN_FEATURE_GLOBAL_GAP);
    advanceForced(sys, TERRAIN_FEATURE_GLOBAL_GAP);
    advance(sys, 0.8);
    expect(sys.traps.length).toBeGreaterThan(0);
    expect(host.banner).toHaveBeenCalledWith('随机地形 · 地刺机关', SPIKE.sub);
    const trap = sys.traps[0];
    // 玩家与一只敌人同时站进机关范围
    player.x = trap.x;
    player.y = trap.y;
    const victim = fakeEnemy({ x: trap.x, y: trap.y, hp: 500, maxHp: 500 });
    enemies.push(victim);
    hash.insert(victim);
    damagePlayer.mockClear();
    dealDamage.mockClear();
    // 等下一次弹刺 tick
    advance(sys, trap.tickInterval + 0.2, 0.05);
    expect(damagePlayer).toHaveBeenCalledWith(trap.dmg);
    expect(dealDamage).toHaveBeenCalledWith(victim, trap.dmg, SPIKE.color, 0.8);
    expect(victim.hp).toBeLessThan(500);

    // 轮数结束后机关移除（此时还没到下一波生成时间）
    advance(sys, 8);
    expect(sys.traps).toHaveLength(0);
  });

  it('地刺在无敌帧内不伤害玩家，但照常伤害敌人', () => {
    const { sys, player, enemies, hash, damagePlayer, dealDamage, setInvulnerable } = makeRig(3);
    setInvulnerable(true);
    advanceForced(sys, PILLAR.firstAt + 0.2);
    advanceForced(sys, TERRAIN_FEATURE_GLOBAL_GAP);
    advanceForced(sys, TERRAIN_FEATURE_GLOBAL_GAP);
    advance(sys, 0.8);
    const trap = sys.traps[0];
    player.x = trap.x;
    player.y = trap.y;
    const victim = fakeEnemy({ x: trap.x, y: trap.y, hp: 500, maxHp: 500 });
    enemies.push(victim);
    hash.insert(victim);
    damagePlayer.mockClear();
    dealDamage.mockClear();
    advance(sys, trap.tickInterval + 0.2, 0.05);
    expect(damagePlayer).not.toHaveBeenCalled();
    expect(dealDamage).toHaveBeenCalled();
  });

  it('高威胁等级提升首批岩柱数量，reset 清空全部随机地形并重置计时', () => {
    const low = makeRig(0);
    advanceForced(low.sys, PILLAR.firstAt + 0.2);
    const high = makeRig(10);
    advanceForced(high.sys, terrainFeatureFirstAt(PILLAR, 10) + 0.2);
    expect(high.sys.pillars.length).toBeGreaterThan(low.sys.pillars.length);

    high.sys.reset();
    expect(high.sys.pillars).toHaveLength(0);
    expect(high.sys.traps).toHaveLength(0);
    expect(high.hazards).toHaveLength(0);
    // 重置后计时回到首次出现延迟，不会立刻刷出
    advance(high.sys, terrainFeatureFirstAt(PILLAR, 10) * 0.5, 0.1);
    expect(high.sys.pillars).toHaveLength(0);
  });
});
