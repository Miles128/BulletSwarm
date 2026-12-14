import { describe, expect, it } from 'vitest';
import {
  BOSS_TERRAIN_EVENT,
  BOSS_ULTIMATE_SKILLS,
  BS,
  bossSkillDeck,
  bossUltimateCooldownMul,
} from './bossSkills';

const BASE = [BS.CHARGE_WINDUP, BS.RING_WINDUP, BS.FAN_WINDUP, BS.RIFT_WINDUP];
const TIER2 = [BS.METEOR_WINDUP, BS.SWEEP_WINDUP];
const TIER3 = [BS.TERRAIN_LAVA, BS.TERRAIN_LIGHTNING];
const TIER4 = [BS.TERRAIN_FLAME, BS.SOUL_WINDUP];
const TIER5 = [BS.PHANTOM_WINDUP, BS.TWIN_WINDUP];
const TIER6 = [BS.TERRAIN_POISON, BS.TERRAIN_BOULDER];

describe('Boss 技能牌组', () => {
  it('第 1 只首领只有常驻四招', () => {
    expect(bossSkillDeck(1, true)).toEqual(BASE);
  });

  it('第 2 只起解锁陨石雨与旋光扫射', () => {
    expect(bossSkillDeck(2, true)).toEqual([...BASE, ...TIER2]);
  });

  it('第 3 只起加入火墙与落雷两个地形大招', () => {
    expect(bossSkillDeck(3, true)).toEqual([...BASE, ...TIER2, ...TIER3]);
  });

  it('第 4 只起加入地火喷口与追魂光球', () => {
    expect(bossSkillDeck(4, true)).toEqual([...BASE, ...TIER2, ...TIER3, ...TIER4]);
  });

  it('第 5 只起加入幻影合击与双生幻影', () => {
    expect(bossSkillDeck(5, true)).toEqual([...BASE, ...TIER2, ...TIER3, ...TIER4, ...TIER5]);
  });

  it('第 6 只起加入毒雾与滚石，五类地形大招全部独立', () => {
    expect(bossSkillDeck(6, true)).toEqual([
      ...BASE,
      ...TIER2,
      ...TIER3,
      ...TIER4,
      ...TIER5,
      ...TIER6,
    ]);
    expect(bossSkillDeck(9, true)).toEqual(bossSkillDeck(6, true));
  });

  it('大招冷却中回退四招，且每次返回新数组', () => {
    expect(bossSkillDeck(6, false)).toEqual(BASE);
    const deck = bossSkillDeck(6, true);
    deck.length = 0;
    expect(bossSkillDeck(6, true)).toHaveLength(14);
  });

  it('地形大招与威胁事件 id 一一对应', () => {
    expect(BOSS_TERRAIN_EVENT[BS.TERRAIN_LAVA]).toBe('lava_wall');
    expect(BOSS_TERRAIN_EVENT[BS.TERRAIN_LIGHTNING]).toBe('lightning_storm');
    expect(BOSS_TERRAIN_EVENT[BS.TERRAIN_FLAME]).toBe('flame_vent');
    expect(BOSS_TERRAIN_EVENT[BS.TERRAIN_POISON]).toBe('poison_fog');
    expect(BOSS_TERRAIN_EVENT[BS.TERRAIN_BOULDER]).toBe('boulder');
  });

  it('威胁每提高 1 级多解锁 1 种大招，首领每多 1 只多 2 种', () => {
    expect(bossSkillDeck(1, true, 0)).toEqual(BASE);
    expect(bossSkillDeck(1, true, 1)).toEqual([...BASE, BS.METEOR_WINDUP]);
    expect(bossSkillDeck(1, true, 2)).toEqual([...BASE, ...TIER2]);
    expect(bossSkillDeck(1, true, 3)).toEqual([...BASE, ...TIER2, BS.TERRAIN_LAVA]);
    expect(bossSkillDeck(1, true, 4)).toEqual([...BASE, ...TIER2, ...TIER3]);
    expect(bossSkillDeck(1, true, 10)).toEqual(bossSkillDeck(6, true));
    // 首领序号与威胁叠加：第 3 只 + 5 级威胁 = 解锁 9 种，只差最后一种
    const nearlyFull = bossSkillDeck(3, true, 5);
    expect(nearlyFull).toHaveLength(BASE.length + 9);
    expect(nearlyFull).not.toContain(BS.TERRAIN_BOULDER);
    // 封顶与互斥锁：超过全部大招数量不再增加；锁定期威胁加成不生效
    expect(bossSkillDeck(9, true, 20)).toEqual(bossSkillDeck(6, true));
    expect(bossSkillDeck(6, false, 20)).toEqual(BASE);
    expect(bossSkillDeck(1, true, -5)).toEqual(BASE);
  });

  it('专属大招冷却威胁每级 ×0.98，常驻四招不参与', () => {
    expect(bossUltimateCooldownMul(0)).toBeCloseTo(1);
    expect(bossUltimateCooldownMul(1)).toBeCloseTo(0.98);
    expect(bossUltimateCooldownMul(10)).toBeCloseTo(Math.pow(0.98, 10));
    expect(bossUltimateCooldownMul(-3)).toBeCloseTo(1);
    expect(BOSS_ULTIMATE_SKILLS.size).toBe(10);
    for (const s of BASE) expect(BOSS_ULTIMATE_SKILLS.has(s)).toBe(false);
    expect(BOSS_ULTIMATE_SKILLS.has(BS.METEOR_WINDUP)).toBe(true);
    expect(BOSS_ULTIMATE_SKILLS.has(BS.TERRAIN_BOULDER)).toBe(true);
  });
});
