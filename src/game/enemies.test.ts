import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    BlendModes: { NORMAL: 0, ADD: 1 },
    Math: {
      Clamp: (v: number, min: number, max: number) => Math.min(max, Math.max(min, v)),
      Angle: { Wrap: (rad: number) => rad },
    },
  },
}));

import type Phaser from 'phaser';
import { EnemySystem } from './enemies';
import type { EnemyHost } from './enemies';
import { BS } from './bossSkills';
import { BOSS_FAN_COUNT, BOSS_FAN_WINDUP } from './constants';
import { fakeFx, fakeScene } from './headlessTest';

function makeSystem(overrides: Partial<EnemyHost> = {}) {
  const rig = fakeScene();
  let elapsed = 0;
  const fx = fakeFx();
  const host: EnemyHost = {
    tex: (key) => `t_${key}`,
    blendMode: () => 0 as Phaser.BlendModes,
    playerPos: () => ({ x: 0, y: 0 }),
    playerSpeed: () => 200,
    playerInvulnerable: () => false,
    damagePlayer: () => {},
    tryContactAttack: () => false,
    elapsed: () => elapsed,
    threatLevel: () => 0,
    enemyHpMul: () => 1,
    enemySpeedMul: () => 1,
    bossSpeedMul: () => 1,
    ultSlowMul: () => 1,
    fx,
    addHitstop: () => {},
    banner: () => {},
    eventAlert: () => {},
    supplyDrop: () => {},
    bossWarning: () => {},
    ...overrides,
  };
  const sys = new EnemySystem(rig.scene, host);
  return { sys, rig, fx, host, setElapsed: (v: number) => (elapsed = v) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EnemySystem 无头集成', () => {
  it('update 清理死亡敌人并重建空间哈希', () => {
    const { sys } = makeSystem();
    const dead = sys.spawnEnemy('slime', false, { x: 100, y: 0 });
    const live = sys.spawnEnemy('slime', false, { x: 200, y: 0 });
    dead.hp = 0;
    sys.update(0.001);
    expect(sys.enemies).toContain(live);
    expect(sys.enemies).not.toContain(dead);

    let found = 0;
    sys.hash.forEachNear(200, 0, 80, (e) => {
      if (e === live) found += 1;
    });
    expect(found).toBe(1);
  });

  it('首领生成后进入 boss 引用，击杀清空引用、累计次数并清掉危险区', () => {
    const { sys } = makeSystem();
    const boss = sys.spawnEnemy('boss', false, { x: 200, y: 0 });
    expect(sys.boss).toBe(boss);
    expect(sys.bossKills).toBe(0);
    sys.hazards.push({ x: 0, y: 0, t: 1, dmg: 1, radius: 20, delay: 1, color: 0xff0000 });
    sys.notifyBossKilled();
    expect(sys.boss).toBeNull();
    expect(sys.bossKills).toBe(1);
    expect(sys.hazards).toHaveLength(0);
  });

  it('Boss 技能状态机经 EnemySystem 委派推进：前摇结束释放扇形弹幕并进入冷却', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { sys } = makeSystem();
    const boss = sys.spawnEnemy('boss', false, { x: 200, y: 0 });
    boss.bossAtkT = 999;
    boss.slamT = 999;
    boss.bossCd = 0;
    boss.bossSkill = BS.IDLE;

    // 牌组 [CHARGE, RING, FAN, RIFT] 中随机取到 FAN_WINDUP（Math.random = 0.5 → index 2）
    sys.updateBossAbility(boss, 0.001);
    expect(boss.bossSkill).toBe(BS.FAN_WINDUP);

    sys.updateBossAbility(boss, BOSS_FAN_WINDUP + 0.01);
    expect(boss.bossSkill).toBe(BS.IDLE);
    expect(sys.enemyProjs).toHaveLength(BOSS_FAN_COUNT);
    expect(boss.bossCd).toBeGreaterThan(0);
  });

  it('合围缺口通道：前方敌人被钳在通道两侧，越过玩家后恢复普通追击', () => {
    const { sys } = makeSystem();
    const front = sys.spawnEnemy('runner', false, { x: 30, y: -300 });
    const back = sys.spawnEnemy('runner', false, { x: 30, y: 300 });
    // 缺口朝上：u = (0,-1)，通道半宽 100（含半径）
    const tag = { ux: 0, uy: -1, halfWidth: 100, side: 1 };
    front.surroundGap = { ...tag };
    back.surroundGap = { ...tag };
    sys.update(0.01);
    // 前方通道内的敌人被推到右侧边界，纵向继续逼近玩家
    expect(front.x).toBeCloseTo(100, 4);
    expect(front.y).toBeGreaterThan(-300);
    expect(front.y).toBeLessThan(-250);
    // 身后的敌人不受通道钳制，只做普通直线追击
    expect(back.x).toBeLessThan(30);
    expect(back.x).toBeGreaterThan(20);
    expect(back.surroundGap).toBeUndefined();
    // 前方敌人越过玩家所在横线后清除标签
    front.y = 1;
    front.x = 100;
    sys.update(0.001);
    expect(front.surroundGap).toBeUndefined();
  });

  it('reset 清空敌人、首领与危险区', () => {
    const { sys } = makeSystem();
    sys.spawnEnemy('slime', false, { x: 50, y: 0 });
    sys.spawnEnemy('boss', false, { x: 200, y: 0 });
    sys.hazards.push({ x: 0, y: 0, t: 1, dmg: 1, radius: 20, delay: 1, color: 0xff0000 });
    sys.reset();
    expect(sys.enemies).toHaveLength(0);
    expect(sys.boss).toBeNull();
    expect(sys.bossKills).toBe(0);
    expect(sys.hazards).toHaveLength(0);
  });
});
