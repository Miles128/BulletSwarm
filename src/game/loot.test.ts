import { describe, expect, it, vi } from 'vitest';
import { LootSystem } from './loot';
import type { LootHost } from './loot';
import { createRunState } from './runState';
import { fakeFx, fakeScene } from './headlessTest';

function makeLoot() {
  const rig = fakeScene();
  const run = createRunState(0);
  const mocks = {
    gainXp: vi.fn(),
    openChest: vi.fn(),
    queueExtraPick: vi.fn(),
    applyStatUpgrade: vi.fn(),
    updateHud: vi.fn(),
  };
  const player = { x: 0, y: 0 };
  const host: LootHost = {
    tex: (key) => `t_${key}`,
    playerPos: () => player,
    run: () => run,
    fx: fakeFx(),
    ...mocks,
  };
  const loot = new LootSystem(rig.scene, host);
  return { loot, run, mocks, player };
}

describe('LootSystem 无头集成', () => {
  it('金币被磁吸拾取：金币入账、原始经验累计并按倍率结算经验', () => {
    const { loot, run, mocks } = makeLoot();
    loot.dropCoins(0, 0, 5, 10);
    loot.updateCoins(0.05);
    expect(run.coins).toBeGreaterThan(0);
    expect(run.totalXp).toBe(10);
    expect(mocks.gainXp).toHaveBeenCalledWith(10);
    expect(mocks.updateHud).not.toHaveBeenCalled();
  });

  it('收集待结算掉落：金币与经验直接入账但不触发升级判定', () => {
    const { loot, run, mocks } = makeLoot();
    loot.dropCoins(0, 0, 5, 10);
    loot.collectPendingLoot();
    expect(run.coins).toBeGreaterThan(0);
    expect(run.totalXp).toBe(10);
    expect(run.xp).toBe(10);
    expect(mocks.gainXp).not.toHaveBeenCalled();
  });

  it('空投补给被拾取后：回血、属性宝石、额外抽卡各自结算', () => {
    const { loot, run, mocks } = makeLoot();
    run.hp = 20;
    loot.dropSupply(0, 0);
    for (let i = 0; i < 120; i++) loot.updatePickups(0.05);
    expect(run.hp).toBeGreaterThan(20);
    expect(mocks.applyStatUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.queueExtraPick).toHaveBeenCalledTimes(1);
    expect(mocks.updateHud).toHaveBeenCalled();
  });

  it('首领掉落的抽卡券带 bossReward 标记，拾取后透传给四选一面板；普通抽卡券不带', () => {
    const { loot, mocks } = makeLoot();
    loot.dropPickup(0, 0, 'draw', 0, true);
    loot.dropPickup(0, 0, 'draw');
    for (let i = 0; i < 120; i++) loot.updatePickups(0.05);
    expect(mocks.queueExtraPick).toHaveBeenCalledWith(true);
    expect(mocks.queueExtraPick).toHaveBeenCalledWith(false);
  });

  it('首领击杀实际掉落的 1 张抽卡券均标记为首领奖励', () => {
    const { loot, mocks } = makeLoot();
    const fakeBoss = { kind: 'boss', x: 0, y: 0 } as Parameters<typeof loot.dropSpecial>[0];
    loot.dropSpecial(fakeBoss);
    for (let i = 0; i < 120; i++) loot.updatePickups(0.05);
    expect(mocks.queueExtraPick).toHaveBeenCalledWith(true);
    expect(mocks.queueExtraPick).toHaveBeenCalledTimes(1);
  });

  it('掉落物池上限溢出：额外金币直接入账，不堆实体', () => {
    const { loot, run, mocks } = makeLoot();
    loot.dropPickup(0, 0, 'coins', 5);
    // 连续生成超过 40 个掉落物上限后，后续金币直接入账
    for (let i = 0; i < 45; i++) loot.dropPickup(10, 10, 'heal');
    const before = run.coins;
    loot.dropPickup(10, 10, 'coins', 5);
    expect(run.coins).toBeGreaterThan(before);
    expect(mocks.applyStatUpgrade).not.toHaveBeenCalled();
  });

  it('宝箱落地不磁吸，玩家走近才开启', () => {
    const { loot, mocks, player } = makeLoot();
    loot.dropPickup(200, 0, 'chest');
    for (let i = 0; i < 120; i++) loot.updatePickups(0.05);
    expect(mocks.openChest).not.toHaveBeenCalled();
    player.x = 190;
    loot.updatePickups(0.05);
    expect(mocks.openChest).toHaveBeenCalledTimes(1);
  });

  it('回血包落地不磁吸，玩家走近才回血', () => {
    const { loot, run, player } = makeLoot();
    run.hp = 20;
    loot.dropPickup(200, 0, 'heal');
    for (let i = 0; i < 120; i++) loot.updatePickups(0.05);
    expect(run.hp).toBe(20);
    player.x = 190;
    loot.updatePickups(0.05);
    expect(run.hp).toBeGreaterThan(20);
  });

  it('属性宝石仍会被磁吸拾取', () => {
    const { loot, mocks } = makeLoot();
    loot.dropPickup(200, 0, 'gem');
    for (let i = 0; i < 120; i++) loot.updatePickups(0.05);
    expect(mocks.applyStatUpgrade).toHaveBeenCalledTimes(1);
  });
});
