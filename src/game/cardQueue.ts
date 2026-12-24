import type { RunState } from './runState';

/**
 * 卡牌面板结算后的下一步动作，优先级从高到低：
 * 自选即时卡翻面 → 宝箱自动翻面 → 首领奖励抽卡 → 局外「开局」抽卡 → 额外抽卡券 → 溢出经验升级。
 */
export type CardQueueStep = 'flip' | 'chestFlip' | 'bossPick' | 'startPick' | 'extraPick' | 'levelUp' | 'idle';

/** 队列判定只读的 RunState 字段子集：无 Phaser / DOM 依赖，便于单测 */
type CardQueueState = Pick<
  RunState,
  'over' | 'pendingFlips' | 'pendingChestFlips' | 'pendingBossPicks' | 'startPicks' | 'pendingPicks' | 'xp' | 'xpNext'
>;

/** 决定当前卡牌队列的下一步动作，副作用由 sceneCards 按返回值分派 */
export function nextCardStep(run: CardQueueState): CardQueueStep {
  if (run.over) return 'idle';
  if (run.pendingFlips > 0) return 'flip';
  if (run.pendingChestFlips > 0) return 'chestFlip';
  if (run.pendingBossPicks > 0) return 'bossPick';
  if (run.startPicks > 0) return 'startPick';
  if (run.pendingPicks > 0) return 'extraPick';
  if (run.xp >= run.xpNext) return 'levelUp';
  return 'idle';
}
