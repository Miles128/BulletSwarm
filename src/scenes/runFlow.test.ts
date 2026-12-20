import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));

import type Phaser from 'phaser';
import type { Ui } from '../ui/ui';
import type { EnemySystem } from '../game/enemies';
import type { WeaponsSystem } from '../game/weapons';
import type { LootSystem } from '../game/loot';
import type { AchievementDef, UltimateKindId } from '../game/types';
import type { MetaProgress } from '../game/meta';
import type { RunState } from '../game/runState';
import { CHARACTERS } from '../game/config';
import { createRunState } from '../game/runState';
import { loadMeta } from '../game/meta';
import { REVIVE_HEAL } from '../game/constants';
import { fakeFx, fakeImage, fakeScene } from '../game/headlessTest';
import type { RunFlowHost } from './runFlow';
import { askSettle, endRun, finishRun, resetRun } from './runFlow';

function makeHost() {
  const rig = fakeScene();
  const fx = fakeFx();
  const uiMocks = {
    hideOverlay: vi.fn(),
    hideEventAlert: vi.fn(),
    hideBossWarning: vi.fn(),
    setLowHp: vi.fn(),
    setPaused: vi.fn(),
    showBanner: vi.fn(),
    toast: vi.fn(),
    showRevive: vi.fn(),
    showSettle: vi.fn(),
    showGameOver: vi.fn(),
    showThreatUp: vi.fn(),
  };
  const enemyMocks = { reset: vi.fn(), clearThreats: vi.fn() };
  const enemySystem = {
    ...enemyMocks,
    bossKills: 0,
  };
  const weaponMocks = { reset: vi.fn(), add: vi.fn(), list: vi.fn(() => []) };
  const lootMocks = { reset: vi.fn(), collectPendingLoot: vi.fn() };
  const hostMocks = {
    resetRunCounters: vi.fn(),
    clearRunLayers: vi.fn(),
    resumeScene: vi.fn(),
    clearTouchInput: vi.fn(),
    applyRandomStatBuff: vi.fn(),
    updateHud: vi.fn(),
    quitToMenu: vi.fn(),
  };
  const player = fakeImage({ x: 0, y: 0 });
  let run = createRunState(0);
  let meta = loadMeta();
  let running = false;
  let infinite = false;
  const live: AchievementDef[] = [];
  const host: RunFlowHost = {
    hostScene: rig.scene,
    ui: uiMocks as unknown as Ui,
    fx,
    enemySystem: enemySystem as unknown as EnemySystem,
    weapons: weaponMocks as unknown as WeaponsSystem,
    loot: lootMocks as unknown as LootSystem,
    player: player as unknown as Phaser.GameObjects.Image,
    getRun: () => run,
    setRun: (next: RunState) => (run = next),
    getMeta: () => meta,
    setMeta: (next: MetaProgress) => (meta = next),
    getRunning: () => running,
    setRunning: (v: boolean) => (running = v),
    getInfinite: () => infinite,
    getCharacterId: () => CHARACTERS[0].id,
    getUltimateId: () => null as UltimateKindId | null,
    getLiveUnlocked: () => live,
    resetRunCounters: hostMocks.resetRunCounters,
    clearRunLayers: hostMocks.clearRunLayers,
    resumeScene: hostMocks.resumeScene,
    clearTouchInput: hostMocks.clearTouchInput,
    applyRandomStatBuff: hostMocks.applyRandomStatBuff,
    updateHud: hostMocks.updateHud,
    quitToMenu: hostMocks.quitToMenu,
  };
  return {
    host,
    rig,
    uiMocks,
    enemySystem,
    enemyMocks,
    weaponMocks,
    lootMocks,
    hostMocks,
    player,
    getMeta: () => meta,
    isRunning: () => running,
    setInfinite: (v: boolean) => (infinite = v),
  };
}

describe('runFlow 单局生命周期', () => {
  it('resetRun 按清场 → 状态重建 → 局外加成顺序执行，并装备角色初始武器', () => {
    const { host, uiMocks, enemyMocks, weaponMocks, lootMocks, hostMocks, rig } = makeHost();
    const before = host.getRun();
    resetRun(host);
    expect(host.getRun()).not.toBe(before);
    expect(enemyMocks.reset).toHaveBeenCalledTimes(1);
    expect(uiMocks.hideEventAlert).toHaveBeenCalledTimes(1);
    expect(uiMocks.hideBossWarning).toHaveBeenCalledTimes(1);
    expect(lootMocks.reset).toHaveBeenCalledTimes(1);
    expect(fxClear(host)).toBeGreaterThan(0);
    expect(weaponMocks.reset).toHaveBeenCalledTimes(1);
    expect(hostMocks.clearRunLayers).toHaveBeenCalledTimes(1);
    expect(hostMocks.resetRunCounters).toHaveBeenCalledTimes(1);
    expect(uiMocks.setPaused).toHaveBeenCalledWith(false);
    expect(rig.centerOn).toHaveBeenCalledWith(0, 0);
    expect(weaponMocks.add).toHaveBeenCalledWith(CHARACTERS[0].weapon);
    const run = host.getRun();
    expect(run.hp).toBe(run.maxHp);
    expect(hostMocks.updateHud).toHaveBeenCalled();
  });

  it('阵亡且还有复活次数：展示复活询问，确认后原地复活并清空威胁', () => {
    const { host, uiMocks, enemyMocks, hostMocks, player, isRunning } = makeHost();
    host.setRunning(true);
    const run = host.getRun();
    run.coins = 500;
    run.reviveCount = 0;
    endRun(host);
    expect(run.over).toBe(true);
    expect(isRunning()).toBe(false);
    expect(player.visible).toBe(false);
    expect(uiMocks.showRevive).toHaveBeenCalledTimes(1);
    const [info, onRevive] = uiMocks.showRevive.mock.calls[0];
    expect(info.cost).toBeGreaterThan(0);
    expect(info.coins).toBe(500);

    onRevive();
    expect(run.reviveCount).toBe(1);
    expect(run.coins).toBe(500 - info.cost);
    expect(run.hp).toBe(Math.round(run.maxHp * REVIVE_HEAL));
    expect(run.over).toBe(false);
    expect(isRunning()).toBe(true);
    expect(player.visible).toBe(true);
    expect(enemyMocks.clearThreats).toHaveBeenCalledTimes(1);
    expect(hostMocks.resumeScene).toHaveBeenCalled();
    expect(uiMocks.showBanner).toHaveBeenCalledWith('复活', expect.stringContaining('金币'));
  });

  it('阵亡后放弃复活：进入结算页展示本局摘要', () => {
    const { host, uiMocks, hostMocks } = makeHost();
    host.setRunning(true);
    const run = host.getRun();
    run.elapsed = 61;
    run.kills = 23;
    run.coins = 40;
    endRun(host);
    const [, , onGiveUp] = uiMocks.showRevive.mock.calls[0];
    onGiveUp();
    expect(hostMocks.resumeScene).toHaveBeenCalled();
    expect(uiMocks.showGameOver).toHaveBeenCalledTimes(1);
    const [summary, onRestart] = uiMocks.showGameOver.mock.calls[0];
    expect(summary.time).toBe(61);
    expect(summary.kills).toBe(23);
    expect(summary.coins).toBe(40);
    expect(summary.victory).toBe(false);
    expect(summary.carry).toBeGreaterThan(0);
    expect(typeof onRestart).toBe('function');
  });

  it('finishRun 重启回调重新开局并保持运行状态', () => {
    const { host, uiMocks, hostMocks, isRunning } = makeHost();
    host.setRunning(true);
    const oldRun = host.getRun();
    oldRun.elapsed = 60;
    oldRun.kills = 33;
    oldRun.coins = 40;
    finishRun(host, false);
    const [, onRestart] = uiMocks.showGameOver.mock.calls[0];
    onRestart();
    expect(isRunning()).toBe(true);
    expect(host.getRun()).not.toBe(oldRun);
    expect(host.getRun().elapsed).toBe(0);
    expect(host.getRun().kills).toBe(0);
    expect(hostMocks.updateHud).toHaveBeenCalled();
  });

  it('第 3 只首领击破后的结算询问：继续则提示无尽模式，结算则进入胜利结算', () => {
    const cont = makeHost();
    cont.host.setRunning(true);
    askSettle(cont.host);
    expect(cont.uiMocks.showSettle).toHaveBeenCalledTimes(1);
    const [, , onContinue] = cont.uiMocks.showSettle.mock.calls[0];
    const run = cont.host.getRun();
    expect(run.settleOpen).toBe(true);
    expect(run.reachedVictory).toBe(true);
    onContinue();
    expect(run.settleOpen).toBe(false);
    expect(cont.hostMocks.resumeScene).toHaveBeenCalled();
    expect(cont.uiMocks.showBanner).toHaveBeenCalledWith('继续战斗 · 无尽模式', '首领将每 3 分钟出现一次');

    const settle = makeHost();
    settle.host.setRunning(true);
    askSettle(settle.host);
    const [, onSettle] = settle.uiMocks.showSettle.mock.calls[0];
    onSettle();
    expect(settle.hostMocks.resumeScene).toHaveBeenCalled();
    expect(settle.uiMocks.showGameOver).toHaveBeenCalledTimes(1);
    const [summary] = settle.uiMocks.showGameOver.mock.calls[0];
    expect(summary.victory).toBe(true);
    expect(summary.cleared).toBe(true);
  });

  it('无限模式：重置为无限对局，跳过首领结算询问，结算不写存档且可保持无限重开', () => {
    const rig = makeHost();
    rig.setInfinite(true);
    resetRun(rig.host);
    expect(rig.host.getRun().infinite).toBe(true);

    const run = rig.host.getRun();
    run.reachedVictory = true;
    askSettle(rig.host);
    expect(rig.uiMocks.showSettle).not.toHaveBeenCalled();
    expect(run.settleOpen).toBe(false);
    expect(run.reachedVictory).toBe(true);

    run.elapsed = 120;
    run.kills = 50;
    run.coins = 400;
    finishRun(rig.host, false, true);
    expect(rig.uiMocks.showGameOver).toHaveBeenCalledTimes(1);
    const [summary, onRestart] = rig.uiMocks.showGameOver.mock.calls[0];
    expect(summary.infinite).toBe(true);
    expect(summary.carry).toBe(0);
    expect(summary.threatGain).toBe(0);
    expect(summary.coins).toBe(400);
    onRestart();
    expect(rig.host.getRun().infinite).toBe(true);
    expect(rig.host.getRun().kills).toBe(0);
  });
});

/** 取出 resetRun 清理特效的调用结果，确保 fx.clear 被调用 */
function fxClear(host: RunFlowHost): number {
  const fn = (host.fx as unknown as { clear?: ReturnType<typeof vi.fn> }).clear;
  return fn ? fn.mock.calls.length : 0;
}
