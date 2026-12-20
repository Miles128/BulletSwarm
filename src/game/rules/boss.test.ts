import { describe, expect, it } from 'vitest';
import {
  BOSS_ENRAGE_CD,
  BOSS_ENRAGE_TIME,
  BOSS_ENRAGE_TIME_2,
  BOSS_SWEEP_HALF_WIDTH,
  BOSS_SWEEP_LEN,
  BOSS_SWEEP_LIT,
  BOSS_BIG_LOCK,
} from '../constants';
import { BS } from '../bossSkills';
import { bossBigLockSeconds, bossEndCooldown, bossRiftOffsets, bossSweepHit } from './boss';

describe('Boss 技能冷却与狂暴', () => {
  it('常驻四招不吃威胁缩减，狂暴每档压低冷却（下限 50%）', () => {
    const base = 4;
    expect(bossEndCooldown(BS.CHARGE_WINDUP, base, 0, 10)).toBeCloseTo(base);
    const enrage1 = base * (1 - BOSS_ENRAGE_CD);
    expect(bossEndCooldown(BS.CHARGE_WINDUP, base, BOSS_ENRAGE_TIME, 0)).toBeCloseTo(enrage1);
    const enrage2 = base * Math.max(0.5, 1 - BOSS_ENRAGE_CD * 2);
    expect(bossEndCooldown(BS.RING_WINDUP, base, BOSS_ENRAGE_TIME_2, 0)).toBeCloseTo(enrage2);
  });

  it('专属大招冷却叠加威胁 0.98 缩减', () => {
    const base = 10;
    expect(bossEndCooldown(BS.METEOR_WINDUP, base, 0, 2)).toBeCloseTo(base * Math.pow(0.98, 2));
  });

  it('大招互斥锁时长随威胁缩短', () => {
    expect(bossBigLockSeconds(0)).toBeCloseTo(BOSS_BIG_LOCK);
    expect(bossBigLockSeconds(3)).toBeCloseTo(BOSS_BIG_LOCK * Math.pow(0.98, 3));
  });
});

describe('旋光扫射命中判定', () => {
  it('亮段内命中，暗段与长度外不命中', () => {
    const lit = Math.min(BOSS_SWEEP_LEN * 0.5, BOSS_SWEEP_LIT * 0.5);
    expect(bossSweepHit(0, lit, 0)).toBe(true);
    expect(bossSweepHit(0, BOSS_SWEEP_LIT + 0.01, 0)).toBe(false);
    expect(bossSweepHit(0, -(lit + 1), 0)).toBe(false);
    expect(bossSweepHit(0, BOSS_SWEEP_LEN + 10, 0)).toBe(false);
  });

  it('超出半宽不命中，其它辐条覆盖对应角度', () => {
    const lit = BOSS_SWEEP_LIT * 0.5;
    expect(bossSweepHit(0, lit, BOSS_SWEEP_HALF_WIDTH + 5)).toBe(false);
    const third = (Math.PI * 2) / 3;
    expect(bossSweepHit(0, Math.cos(third) * lit, Math.sin(third) * lit)).toBe(true);
  });
});

describe('裂隙落点偏移', () => {
  it('固定随机数时均匀铺开，半径落在区间中点', () => {
    const pts = bossRiftOffsets(4, 40, 80, () => 0.5);
    expect(pts).toHaveLength(4);
    expect(pts[0].x).toBeCloseTo(60);
    expect(pts[0].y).toBeCloseTo(0);
    expect(pts[1].x).toBeCloseTo(0);
    expect(pts[1].y).toBeCloseTo(60);
    expect(pts[2].x).toBeCloseTo(-60);
    expect(pts[3].x).toBeCloseTo(0);
    expect(pts[3].y).toBeCloseTo(-60);
  });

  it('数量为 0 时返回空数组', () => {
    expect(bossRiftOffsets(0, 10, 20)).toEqual([]);
  });
});
