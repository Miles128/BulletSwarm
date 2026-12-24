import { describe, expect, it } from 'vitest';
import { nextCardStep } from './cardQueue';

const base = {
  over: false,
  pendingFlips: 0,
  pendingChestFlips: 0,
  pendingBossPicks: 0,
  startPicks: 0,
  pendingPicks: 0,
  xp: 0,
  xpNext: 20,
};

describe('卡牌队列推进优先级', () => {
  it('无待处理内容时为空闲', () => {
    expect(nextCardStep(base)).toBe('idle');
  });

  it('自选即时卡优先于宝箱翻面 / 首领抽卡 / 开局抽卡 / 额外抽卡 / 溢出经验', () => {
    expect(
      nextCardStep({
        ...base,
        pendingFlips: 1,
        pendingChestFlips: 1,
        pendingBossPicks: 1,
        startPicks: 1,
        pendingPicks: 1,
        xp: 99,
      })
    ).toBe('flip');
  });

  it('宝箱自动翻面排在自选即时卡之后、首领抽卡之前', () => {
    expect(nextCardStep({ ...base, pendingChestFlips: 1, pendingBossPicks: 1, startPicks: 1 })).toBe('chestFlip');
  });

  it('首领奖励抽卡优先于开局抽卡与额外抽卡', () => {
    expect(nextCardStep({ ...base, pendingBossPicks: 1, startPicks: 1, pendingPicks: 1 })).toBe('bossPick');
  });

  it('开局抽卡优先于额外抽卡与溢出经验', () => {
    expect(nextCardStep({ ...base, startPicks: 2, pendingPicks: 1, xp: 99 })).toBe('startPick');
  });

  it('额外抽卡优先于溢出经验', () => {
    expect(nextCardStep({ ...base, pendingPicks: 1, xp: 99 })).toBe('extraPick');
  });

  it('仅经验溢出时触发升级，未满不触发', () => {
    expect(nextCardStep({ ...base, xp: 20 })).toBe('levelUp');
    expect(nextCardStep({ ...base, xp: 19 })).toBe('idle');
  });

  it('本局结束后任何队列都不再推进', () => {
    expect(
      nextCardStep({
        ...base,
        over: true,
        pendingFlips: 1,
        pendingChestFlips: 1,
        pendingBossPicks: 1,
        startPicks: 1,
        pendingPicks: 1,
        xp: 99,
      })
    ).toBe('idle');
  });
});
