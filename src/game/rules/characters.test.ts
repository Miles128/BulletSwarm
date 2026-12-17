import { describe, expect, it } from 'vitest';
import { CHARACTERS, CHARACTER_BY_ID } from '../config';
import { CD_MUL_FLOOR } from '../constants';
import type { CharacterDef } from '../types';
import {
  CHAR_SCORE_PER_THREAT,
  characterScore,
  characterStats,
  characterUnlocked,
} from './characters';

/** 无被动基准角色：单测里按需覆盖字段构造 */
const BASE: CharacterDef = {
  id: 'test',
  name: 't',
  icon: 't',
  weapon: 'dagger',
  desc: 't',
  unlock: 0,
  unlockThreat: 0,
  hpMul: 1,
  speedMul: 1,
  dmgTakenMul: 1,
  dmgMul: 1,
  critAdd: 0,
  cdMul: 1,
  regen: 0,
};

const byId = (id: string): CharacterDef => {
  const def = CHARACTER_BY_ID.get(id);
  if (!def) throw new Error(`缺少角色 ${id}`);
  return def;
};

describe('角色效应分', () => {
  it('伤害 / 攻速按 1:1 计分，移速 ×2，受伤减少 ×0.5，生命减少 ×1/3', () => {
    expect(characterScore({ ...BASE, dmgMul: 1.1 })).toBeCloseTo(10);
    expect(characterScore({ ...BASE, cdMul: 0.9 })).toBeCloseTo(10);
    expect(characterScore({ ...BASE, speedMul: 1.05 })).toBeCloseTo(10);
    expect(characterScore({ ...BASE, dmgTakenMul: 0.9 })).toBeCloseTo(5);
    expect(characterScore({ ...BASE, dmgTakenMul: 1.1 })).toBeCloseTo(-10);
    expect(characterScore({ ...BASE, hpMul: 0.7 })).toBeCloseTo(-10);
    expect(characterScore({ ...BASE, regen: 1 })).toBeCloseTo(5);
  });

  it('霜语：全局增伤 / 减速与冰霜专属的两项代价合成 +40', () => {
    // +60（伤害）-20（攻速）+40（冰霜间隔）-40（冰霜伤害）
    expect(characterScore(byId('frostcaller'))).toBeCloseTo(40);
  });

  it('镖客的移速与攻速收益高于受伤代价，效应分 +25', () => {
    // 移速 +10%（+20）、攻速 +15%（+15）、受伤 +10%（-10）
    expect(characterScore(byId('huntsman'))).toBeCloseTo(25);
  });

  it('无被动角色效应分为 0，铁卫为 +55', () => {
    expect(characterScore(byId('ranger'))).toBeCloseTo(0);
    // 受伤 -70%（+35）、生命 +10%（+10）、再生 +2（+10）
    expect(characterScore(byId('guardian'))).toBeCloseTo(55);
  });

  it('解锁威胁等级越高，角色被动效应分整体越强', () => {
    for (const lo of CHARACTERS) {
      for (const hi of CHARACTERS) {
        if (hi.unlockThreat <= lo.unlockThreat) continue;
        expect(characterScore(hi), `${hi.id}(${hi.unlockThreat}) 应强于 ${lo.id}(${lo.unlockThreat})`).toBeGreaterThan(
          characterScore(lo)
        );
      }
    }
  });
});

describe('跨局威胁加成', () => {
  it('未超出解锁威胁等级时保持原值', () => {
    const frost = byId('frostcaller');
    const stats = characterStats(frost, frost.unlockThreat);
    expect(stats.dmgMul).toBeCloseTo(frost.dmgMul);
    expect(stats.cdMul).toBeCloseTo(frost.cdMul);
    expect(stats.weaponMods.frost?.dmgMul).toBeCloseTo(0.6);
    expect(stats.weaponMods.frost?.cdMul).toBeCloseTo(0.6);
    // 冰霜新星伤害与间隔同步 ×0.6：脉冲更密但单次更弱，DPS 不变
    expect(stats.weaponMods.frost?.cdMul).toBeCloseTo(stats.weaponMods.frost?.dmgMul ?? 0);
  });

  it('每高 1 级净效应分 +5，只放大正收益、代价不变', () => {
    const frost = byId('frostcaller');
    const base = characterStats(frost, frost.unlockThreat);
    const up = characterStats(frost, frost.unlockThreat + 2);
    // 正收益（全局伤害 / 冰霜更快）被放大
    expect(up.dmgMul).toBeGreaterThan(base.dmgMul);
    expect(up.weaponMods.frost?.cdMul).toBeLessThan(base.weaponMods.frost?.cdMul ?? 1);
    // 代价（冰霜伤害 -40%）保持不变
    expect(up.weaponMods.frost?.dmgMul).toBeCloseTo(base.weaponMods.frost?.dmgMul ?? 0);
    // 缩放后的净效应分 = 原始分 + 5 × 等级差
    const scaled: CharacterDef = { ...frost, ...up };
    expect(characterScore(scaled)).toBeCloseTo(
      characterScore(frost) + CHAR_SCORE_PER_THREAT * 2,
      0
    );
  });

  it('没有任何正收益的角色不吃威胁加成', () => {
    const ranger = byId('ranger');
    const stats = characterStats(ranger, 12);
    expect(stats.dmgMul).toBeCloseTo(1);
    expect(stats.cdMul).toBeCloseTo(1);
    expect(stats.speedMul).toBeCloseTo(1);
  });

  it('冷却与受伤倍率有下限，不会因高层威胁变成负值', () => {
    const heavy = characterStats({ ...BASE, cdMul: 0.5, dmgTakenMul: 0.5 }, 200);
    expect(heavy.cdMul).toBeCloseTo(CD_MUL_FLOOR);
    expect(heavy.dmgTakenMul).toBeCloseTo(0.1);
  });
});

describe('角色解锁', () => {
  it('金币与威胁等级需同时满足', () => {
    const frost = byId('frostcaller');
    expect(characterUnlocked(frost, frost.unlock - 1, 99)).toBe(false);
    expect(characterUnlocked(frost, 999999, frost.unlockThreat - 1)).toBe(false);
    expect(characterUnlocked(frost, frost.unlock, frost.unlockThreat)).toBe(true);
  });
});
