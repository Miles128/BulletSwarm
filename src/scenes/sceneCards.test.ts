import { describe, expect, it, vi, afterEach } from 'vitest';
import { applyInstantCard, levelUp, openChest, queueExtraPick } from './sceneCards';
import type { CardsHost } from './sceneCards';
import { createRunState } from '../game/runState';
import type { RunState } from '../game/runState';
import type { UpgradeOption } from '../game/types';
import type { Ui } from '../ui/ui';
import type { WeaponsSystem } from '../game/weapons';
import type { FxSystem } from '../game/fx';
import type { PlayerAura } from '../game/playerAura';
import { fakeScene } from '../game/headlessTest';

function makeCardsHost(run: RunState) {
  const rig = fakeScene();
  const showLevelUp = vi.fn(
    (_opts: UpgradeOption[], _onPick: (opt: UpgradeOption) => void, _reroll?: unknown, _title?: string) => {}
  );
  const showAutoPick = vi.fn((_opts: UpgradeOption[], _idx: number, _onDone: () => void) => {});
  const ui = {
    showLevelUp,
    showAutoPick,
    hideOverlay: vi.fn(),
    showBanner: vi.fn(),
    showChest: vi.fn(),
    toast: vi.fn(),
  } as unknown as Ui;
  const weapons = {
    views: () => [],
    add: vi.fn(),
    levelUp: vi.fn(() => null),
  } as unknown as WeaponsSystem;
  const fx = { text: vi.fn(), ring: vi.fn(), spark: vi.fn() } as unknown as FxSystem;
  const aura = { celebrate: vi.fn() } as unknown as PlayerAura;
  const resumeScene = vi.fn();
  const host: CardsHost = {
    hostScene: rig.scene,
    ui,
    weapons,
    fx,
    player: { x: 0, y: 0 } as CardsHost['player'],
    aura,
    pulsePlayer: vi.fn(),
    getRun: () => run,
    updateHud: vi.fn(),
    resumeScene,
    clearTouchInput: vi.fn(),
  };
  return { host, run, showLevelUp, showAutoPick, resumeScene };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sceneCards 选牌与自动翻牌分离', () => {
  it('平时升级：弹玩家自选面板（showLevelUp），绝不自动翻牌', () => {
    const run = createRunState(0);
    const { host, showLevelUp, showAutoPick, resumeScene } = makeCardsHost(run);
    levelUp(host);
    expect(run.level).toBe(2);
    expect(showLevelUp).toHaveBeenCalledTimes(1);
    expect(showAutoPick).not.toHaveBeenCalled();
    // 玩家点选第 1 张后正常关闭恢复
    const [opts, onPick] = showLevelUp.mock.calls[0];
    onPick(opts[0]);
    expect(run.levelUpOpen).toBe(false);
    expect(resumeScene).toHaveBeenCalledTimes(1);
  });

  it('即时卡牌 / 赏金契约：弹玩家自选面板，不自动分配', () => {
    const run = createRunState(0);
    const { host, showLevelUp, showAutoPick } = makeCardsHost(run);
    applyInstantCard(host);
    expect(showLevelUp).toHaveBeenCalledTimes(1);
    expect(showLevelUp.mock.calls[0][3]).toBe('卡牌翻面！');
    expect(showAutoPick).not.toHaveBeenCalled();
    expect(run.pendingFlips).toBe(0);
  });

  it('宝箱抽卡券：Boss 奖励排入队后紧随当前面板弹出，且标题提示稀有概率翻倍', () => {
    const run = createRunState(0);
    const { host, showLevelUp, showAutoPick } = makeCardsHost(run);
    levelUp(host);
    // 升级面板占用期间捡到 Boss 抽卡券
    queueExtraPick(host, true);
    expect(run.pendingBossPicks).toBe(1);
    expect(showLevelUp).toHaveBeenCalledTimes(1);
    // 玩家完成升级选卡：应接着弹出首领奖励面板而非普通额外抽卡
    const [opts, onPick] = showLevelUp.mock.calls[0];
    onPick(opts[0]);
    expect(run.pendingBossPicks).toBe(0);
    expect(showLevelUp).toHaveBeenCalledTimes(2);
    expect(showLevelUp.mock.calls[1][3]).toBe('首领奖励 · 稀有概率翻倍');
    expect(showAutoPick).not.toHaveBeenCalled();
  });

  it('抽奖宝箱出牌时：走自动轮盘（showAutoPick）给惊喜，播完自动结算恢复', () => {
    const run = createRunState(0);
    const { host, run: r, showLevelUp, showAutoPick, resumeScene } = makeCardsHost(run);
    // rollChest 第一次 roll 决定属性卡（0.5 > 0.08 跳过），第二次 0.3 算出 1 张牌
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValueOnce(0.3).mockReturnValue(0.4);
    openChest(host);
    expect(r.pendingChestFlips).toBe(0);
    expect(showAutoPick).toHaveBeenCalledTimes(1);
    expect(showLevelUp).not.toHaveBeenCalled();
    const onDone = showAutoPick.mock.calls[0][2];
    onDone();
    expect(r.levelUpOpen).toBe(false);
    expect(resumeScene).toHaveBeenCalledTimes(1);
  });
});
