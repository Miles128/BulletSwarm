import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Input: { Keyboard: { JustDown: () => false } },
  },
}));

import type Phaser from 'phaser';
import type { Ui } from '../ui/ui';
import type { Enemy } from './entities';
import { BASE_SPEED, BURN_DPS, BURN_TICK, REGEN_INTERVAL, UNDYING_HEAL } from './constants';
import { PlayerController } from './player';
import type { PlayerHost, PlayerInput } from './player';
import { createRunState } from './runState';
import { loadMeta } from './meta';
import { fakeEnemy, fakeFx, fakeImage, fakeScene } from './headlessTest';

function makePlayer() {
  const rig = fakeScene();
  const run = createRunState(0);
  const player = fakeImage({ x: 0, y: 0 });
  const input = {
    cursors: {
      left: { isDown: false },
      right: { isDown: false },
      up: { isDown: false },
      down: { isDown: false },
    },
    wasd: {
      W: { isDown: false },
      A: { isDown: false },
      S: { isDown: false },
      D: { isDown: false },
    },
    space: { isDown: false },
    shift: { isDown: false },
    mute: { isDown: false },
    theme: { isDown: false },
    ult: { isDown: false },
    touch: { x: 0, y: 0 },
  };
  const enemies: Enemy[] = [];
  const mocks = {
    killEnemy: vi.fn(),
    dealDamage: vi.fn((_e: Enemy, base: number) => base),
    addHitstop: vi.fn(),
    endRun: vi.fn(),
    updateHud: vi.fn(),
    toggleTheme: vi.fn(),
    toast: vi.fn(),
    showBanner: vi.fn(),
    setSfxMuted: vi.fn(),
  };
  let running = true;
  const host: PlayerHost = {
    run: () => run,
    player: () => player as unknown as Phaser.GameObjects.Image,
    input: () => input as unknown as PlayerInput,
    ui: {
      toast: mocks.toast,
      showBanner: mocks.showBanner,
      setSfxMuted: mocks.setSfxMuted,
    } as unknown as Ui,
    fx: fakeFx(),
    meta: () => loadMeta(),
    running: () => running,
    enemies: () => enemies,
    killEnemy: mocks.killEnemy,
    dealDamage: mocks.dealDamage,
    addHitstop: mocks.addHitstop,
    endRun: mocks.endRun,
    updateHud: mocks.updateHud,
    toggleTheme: mocks.toggleTheme,
    tex: (key) => `t_${key}`,
    blendMode: () => 0 as Phaser.BlendModes,
  };
  const ctl = new PlayerController(rig.scene, host);
  return {
    ctl,
    run,
    player,
    input,
    enemies,
    mocks,
    rig,
    setRunning: (v: boolean) => (running = v),
  };
}

describe('PlayerController 无头集成', () => {
  it('键盘输入驱动移动速度与朝向', () => {
    const { ctl, run, player, input } = makePlayer();
    input.wasd.D.isDown = true;
    ctl.updatePlayer(0.1);
    expect(player.x).toBeCloseTo(BASE_SPEED * 0.1, 5);
    expect(player.y).toBeCloseTo(0, 5);
    expect(run.facing).toBeCloseTo(0, 5);

    input.wasd.D.isDown = false;
    input.wasd.W.isDown = true;
    ctl.updatePlayer(0.1);
    expect(player.y).toBeCloseTo(-BASE_SPEED * 0.1, 5);
    expect(run.facing).toBeCloseTo(-Math.PI / 2, 5);
  });

  it('冲刺消耗次数、进入短暂无敌并按冲刺倍率位移', () => {
    const { ctl, run, player } = makePlayer();
    run.facing = 0;
    ctl.tryDash();
    expect(run.dashT).toBeGreaterThan(0);
    expect(run.dashCharges).toBe(0);
    expect(run.dashCd).toBeGreaterThan(0);
    expect(run.iframeT).toBeGreaterThanOrEqual(0.35);

    ctl.updatePlayer(0.1);
    expect(player.x).toBeCloseTo(BASE_SPEED * 3.4 * 0.1, 5);
  });

  it('相位护盾优先抵挡伤害；致死伤害触发不屈免死', () => {
    const { ctl, run, player, mocks } = makePlayer();
    run.hp = 100;
    run.shieldCharges = 1;
    ctl.damagePlayer(10);
    expect(run.hp).toBe(100);
    expect(run.shieldCharges).toBe(0);
    expect(run.iframeT).toBeGreaterThan(0);
    expect((player as unknown as { tint: number | undefined }).tint).toBe(0x7bdff2);

    run.undyingCharges = 1;
    run.hp = 5;
    ctl.damagePlayer(999);
    expect(run.hp).toBe(Math.round(run.maxHp * UNDYING_HEAL));
    expect(run.undyingCharges).toBe(0);
    expect(mocks.endRun).not.toHaveBeenCalled();

    run.hp = 5;
    ctl.damagePlayer(999);
    expect(run.hp).toBe(0);
    expect(mocks.endRun).toHaveBeenCalledTimes(1);
  });

  it('普通接触攻击独立冷却：同帧第二次不生效', () => {
    const { ctl, run } = makePlayer();
    run.hp = 100;
    expect(ctl.tryContactAttack(10)).toBe(true);
    expect(run.hp).toBe(90);
    expect(ctl.tryContactAttack(10)).toBe(false);
    expect(run.hp).toBe(90);
  });

  it('再生按固定间隔回血且不超过上限', () => {
    const { ctl, run } = makePlayer();
    run.regenStacks = 1;
    run.hp = 50;
    ctl.updateRegen(REGEN_INTERVAL);
    expect(run.hp).toBe(51);

    run.hp = run.maxHp;
    ctl.updateRegen(REGEN_INTERVAL);
    expect(run.hp).toBe(run.maxHp);
  });

  it('贴身烫伤按节拍扣血，击杀后通知宿主；离开范围清空节拍', () => {
    const { ctl, run, enemies, mocks } = makePlayer();
    const foe = fakeEnemy({ x: 0, y: 0, hp: 200, radius: 12, burnT: 0 });
    enemies.push(foe);
    ctl.updateBurn(0.1);
    expect(foe.hp).toBe(200 - Math.round(BURN_DPS * BURN_TICK));
    expect(foe.burnT).toBeGreaterThan(0);
    expect(run.meters.dmg).toBe(Math.round(BURN_DPS * BURN_TICK));

    foe.x = 500;
    ctl.updateBurn(0.1);
    expect(foe.burnT).toBe(0);

    foe.x = 0;
    foe.hp = 1;
    ctl.updateBurn(0.1);
    expect(mocks.killEnemy).toHaveBeenCalledWith(foe);
  });

  it('大招：释放后进入冷却与增益窗口；处决无目标时不消耗冷却', () => {
    const { ctl, run, mocks } = makePlayer();
    run.ultId = 'frenzy';
    run.ultCd = 0;
    ctl.tryUltimate();
    expect(run.ultUses).toBe(1);
    expect(run.ultKind).toBe('frenzy');
    expect(run.ultBuffT).toBeGreaterThan(0);
    expect(run.ultCd).toBeGreaterThan(0);
    ctl.updateUltimate(999);
    expect(run.ultKind).toBe('');
    expect(run.ultBuffT).toBe(0);

    run.ultId = 'execute';
    run.ultCd = 0;
    ctl.tryUltimate();
    expect(mocks.toast).toHaveBeenCalledWith('场上没有可轰击的敌人');
    expect(run.ultUses).toBe(1);
    expect(run.ultCd).toBe(0);
  });

  it('处决有目标时按最大生命比例结算并计入伤害统计', () => {
    const { ctl, run, enemies } = makePlayer();
    const boss = fakeEnemy({ x: 160, y: 0, kind: 'boss', hp: 5000, maxHp: 5000, radius: 30 });
    enemies.push(boss);
    run.ultId = 'execute';
    run.ultCd = 0;
    ctl.tryUltimate();
    expect(boss.hp).toBeLessThan(5000);
    expect(run.meters.dmg).toBe(5000 - boss.hp);
    expect(run.ultUses).toBe(1);
  });
});
