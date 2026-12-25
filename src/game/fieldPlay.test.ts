import { describe, expect, it, vi } from 'vitest';
import { FieldPlaySystem } from './fieldPlay';
import type { FieldPlayHost } from './fieldPlay';
import { SpatialHash } from './spatial';
import { fakeEnemy, fakeFx, fakeScene } from './headlessTest';
import {
  barrelDamage,
  createFieldTimers,
  nextGap,
  ringSpot,
  rollSupplyLoot,
  stepBeaconProgress,
  stepFleePosition,
} from './rules/fieldPlay';
import { BARREL_BLAST_BASE_DMG, BARREL_BLAST_DMG_PER_MIN, HUNT_FIRST_AT } from './constants';
import type { Enemy, Proj } from './entities';
import type { EnemySystem } from './enemies';
import type { LootSystem } from './loot';

function makeFieldRig() {
  const rig = fakeScene();
  const player = { x: 0, y: 0 };
  const enemies: Enemy[] = [];
  const hash = new SpatialHash<Enemy>(72);
  const projs: Proj[] = [];
  const dropPickup = vi.fn();
  const loot: Pick<LootSystem, 'dropPickup'> = { dropPickup };
  let spawnedId = 0;
  const spawnEnemy = vi.fn((_kind: string, _elite?: boolean, at?: { x: number; y: number }) => {
    spawnedId += 1;
    const e = fakeEnemy({
      x: at?.x ?? 100,
      y: at?.y ?? 0,
      hp: 100,
      maxHp: 100,
      spr: rig.scene.add.image(at?.x ?? 100, at?.y ?? 0, 'runner'),
    });
    enemies.push(e);
    hash.insert(e);
    void spawnedId;
    return e;
  });
  const enemySystem: Pick<EnemySystem, 'spawnEnemy'> = {
    spawnEnemy: spawnEnemy as unknown as EnemySystem['spawnEnemy'],
  };
  const host: FieldPlayHost = {
    tex: (key) => `t_${key}`,
    playerPos: () => player,
    playerSpeed: () => 200,
    dashActive: () => false,
    elapsed: () => 120,
    threat: () => 0,
    enemies: () => enemies,
    hash: () => hash,
    projs: () => projs,
    bossAlive: () => false,
    enemySystem,
    loot,
    fx: fakeFx(),
    banner: vi.fn(),
    toast: vi.fn(),
    eventAlert: vi.fn(),
    dealDamage: (e, base) => {
      e.hp -= base;
      return base;
    },
    addHitstop: vi.fn(),
  };
  const sys = new FieldPlaySystem(rig.scene, host);
  return { sys, host, player, enemies, projs, dropPickup, spawnEnemy };
}

describe('场地玩法纯规则', () => {
  it('能量信标：圈内增长、圈外衰减、夹紧在 0–100', () => {
    expect(stepBeaconProgress(0, true, 1)).toBeCloseTo(12.5);
    expect(stepBeaconProgress(50, false, 2)).toBeCloseTo(50 - 4.4);
    expect(stepBeaconProgress(99, true, 1)).toBe(100);
    expect(stepBeaconProgress(1, false, 5)).toBe(0);
  });

  it('逃跑走位：太近时拉开距离，太远时往玩家附近回绕，不会跑出无限远', () => {
    let pos = { x: 50, y: 0 };
    const near = stepFleePosition(pos, { x: 0, y: 0 }, 180, 1, 0.5);
    expect(Math.hypot(near.x, near.y)).toBeGreaterThan(50);
    pos = { x: 600, y: 0 };
    for (let i = 0; i < 120; i++) {
      pos = stepFleePosition(pos, { x: 0, y: 0 }, 180, 1, 0.05);
    }
    expect(Math.hypot(pos.x, pos.y)).toBeLessThan(600);
  });

  it('补给箱奖励必含金币袋并附 1 件随机宝物，额外判定可给抽奖宝箱', () => {
    const basic = rollSupplyLoot(
      () => 0.5,
      () => 0.99
    );
    expect(basic).toHaveLength(2);
    expect(basic[0]).toBe('coins');
    const withChest = rollSupplyLoot(
      () => 0.1,
      () => 0.01
    );
    expect(withChest).toContain('chest');
    expect(withChest).toContain('gem');
    // 附赠宝箱概率已砍半：原 0.22 档的 0.2 不再命中
    expect(
      rollSupplyLoot(
        () => 0.1,
        () => 0.2
      )
    ).not.toContain('chest');
    // 第二件整数权重：宝石 45% / 回血包 35% / 抽卡券 20%
    expect(
      rollSupplyLoot(
        () => 0.44,
        () => 0.99
      )[1]
    ).toBe('gem');
    expect(
      rollSupplyLoot(
        () => 0.46,
        () => 0.99
      )[1]
    ).toBe('heal');
    expect(
      rollSupplyLoot(
        () => 0.79,
        () => 0.99
      )[1]
    ).toBe('heal');
    expect(
      rollSupplyLoot(
        () => 0.81,
        () => 0.99
      )[1]
    ).toBe('draw');
  });

  it('火药桶伤害随分钟成长，计时器间隔落在区间内', () => {
    expect(barrelDamage(BARREL_BLAST_BASE_DMG, BARREL_BLAST_DMG_PER_MIN, 120)).toBe(
      BARREL_BLAST_BASE_DMG + 2 * BARREL_BLAST_DMG_PER_MIN
    );
    expect(nextGap(10, 20, () => 0.5)).toBe(15);
    const pt = ringSpot(0, 0, 10, 20, () => 0.5);
    expect(Math.hypot(pt.x, pt.y)).toBeGreaterThanOrEqual(10);
    expect(Math.hypot(pt.x, pt.y)).toBeLessThanOrEqual(20);
    expect(createFieldTimers({ beacon: 45, barrel: 25, box: 40, hunt: 70 }).huntIn).toBe(70);
  });
});

describe('FieldPlaySystem 无头集成', () => {
  it('能量信标：玩家站入圈内充能满 100 后掉落首领级稀有翻倍抽卡券（bossReward=true）', () => {
    const { sys, player, dropPickup } = makeFieldRig();
    // 推进 45 秒触发信标（每次 1 秒大步长；无敌人时不产生其他掉落）
    for (let i = 0; i < 46; i++) sys.update(1);
    expect(sys.beacon.active).toBe(true);
    player.x = sys.beacon.x;
    player.y = sys.beacon.y;
    // 保持玩家在圈内站满 9 秒（每次 0.5 秒步进）
    for (let i = 0; i < 18; i++) sys.update(0.5);
    expect(sys.beacon.active).toBe(false);
    expect(dropPickup).toHaveBeenCalledWith(sys.beacon.x, sys.beacon.y, 'draw', 0, true);
  });

  it('能量信标：玩家跑出圈外不充能且跑太远会信号丢失', () => {
    const { sys, player } = makeFieldRig();
    for (let i = 0; i < 46; i++) sys.update(1);
    expect(sys.beacon.active).toBe(true);
    // 玩家在 130px 外的原点：圈外位置，进度保持 0（只会缓慢衰减到 0）
    sys.update(1);
    expect(sys.beacon.progress).toBe(0);
    player.x = sys.beacon.x + 600;
    player.y = sys.beacon.y;
    sys.update(0.1);
    expect(sys.beacon.active).toBe(false);
  });

  it('火药桶：玩家投射物命中 2 次引爆并对周边敌人造成范围伤害', () => {
    const { sys, host, projs, enemies } = makeFieldRig();
    // 推进 26 秒到刷出桶（首次 25 秒）
    for (let i = 0; i < 52; i++) sys.update(0.5);
    expect(sys.props.some((p) => p.kind === 'barrel')).toBe(true);
    const barrel = sys.props.find((p) => p.kind === 'barrel')!;
    // 在桶旁放一只怪并塞进空间哈希
    const victim = fakeEnemy({ x: barrel.x + 20, y: barrel.y, hp: 500, maxHp: 500 });
    enemies.push(victim);
    host.hash().insert(victim);
    const fakeProj = (): Proj => ({
      spr: {} as Proj['spr'],
      baseTex: 'dagger',
      x: barrel.x,
      y: barrel.y,
      vx: 0,
      vy: 0,
      dmg: 10,
      pierce: 1,
      radius: 10,
      life: 1,
      aoe: 0,
      hit: new Set(),
      trailT: 0,
      color: 0xffffff,
      boomerang: false,
      maxLife: 1,
      spin: 0,
    });
    projs.push(fakeProj());
    sys.update(0.016);
    expect(sys.props.includes(barrel)).toBe(true); // 第 1 发只扣 1 点耐久
    projs.push(fakeProj());
    sys.update(0.016);
    expect(sys.props.includes(barrel)).toBe(false);
    expect(victim.hp).toBeLessThan(500);
  });

  it('多个相邻爆破桶同帧被打爆或冲刺撞爆：连环引爆不越界、不残留桶', () => {
    const { sys, player, projs } = makeFieldRig();
    for (let i = 0; i < 60; i++) sys.update(0.5);
    const barrels = sys.props.filter((p) => p.kind === 'barrel');
    expect(barrels.length).toBeGreaterThan(0);
    // 人为把桶聚拢到同一位置（连环引爆半径内），同时全部塞满投射物打爆
    for (const b of barrels) {
      b.x = player.x + 260;
      b.y = player.y;
      projs.push({
        spr: {} as Proj['spr'],
        baseTex: 'dagger',
        x: b.x,
        y: b.y,
        vx: 0,
        vy: 0,
        dmg: 10,
        pierce: 1,
        radius: 12,
        life: 1,
        aoe: 0,
        hit: new Set(),
        trailT: 0,
        color: 0xffffff,
        boomerang: false,
        maxLife: 1,
        spin: 0,
      });
    }
    sys.update(0.016);
    expect(sys.props.filter((p) => p.kind === 'barrel').length).toBe(0);
    // 再推进 1 秒确认不会引用已释放桶报错
    sys.update(1);
  });

  it('补给箱：玩家触碰后开箱掉落金币袋等宝物并移除箱子', () => {
    const { sys, player, dropPickup } = makeFieldRig();
    for (let i = 0; i < 42; i++) sys.update(1);
    const box = sys.props.find((p) => p.kind === 'box')!;
    expect(box).toBeDefined();
    player.x = box.x;
    player.y = box.y;
    sys.update(0.016);
    expect(sys.props.includes(box)).toBe(false);
    expect(dropPickup).toHaveBeenCalled();
  });

  it('限时追猎：信使逃跑不咬人；超时逃跑不触发奖励掉落', () => {
    const { sys, dropPickup } = makeFieldRig();
    for (let i = 0; i < HUNT_FIRST_AT; i++) sys.update(1);
    const before = dropPickup.mock.calls.length;
    expect(sys.huntTarget).not.toBeNull();
    // 继续推进 26 秒让信使超时逃跑（玩家固定在原地，信使环绕逃跑不会死）
    for (let i = 0; i < 26; i++) sys.update(1);
    expect(sys.huntTarget).toBeNull();
    expect(dropPickup.mock.calls.length).toBe(before);
  });

  it('限时追猎：25 秒内被击杀时掉落抽奖宝箱与额外宝物', () => {
    const { sys, dropPickup } = makeFieldRig();
    for (let i = 0; i < HUNT_FIRST_AT; i++) sys.update(1);
    const e = sys.huntTarget;
    expect(e).not.toBeNull();
    dropPickup.mockClear();
    e!.hp = 0;
    sys.update(0.05);
    const kinds = dropPickup.mock.calls.map((c) => c[2]);
    expect(kinds).toContain('chest');
    expect(kinds).toContain('gem');
  });
});
