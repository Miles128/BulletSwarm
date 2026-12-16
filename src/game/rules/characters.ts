import { CD_MUL_FLOOR } from '../constants';
import type { CharacterDef, WeaponMod } from '../types';

/**
 * 角色效应分：把每个属性偏差折成统一的「效应分」，
 * 用来衡量角色强度并在跨局威胁加成里按分放大收益。
 */

/** 每高出解锁威胁等级 1 级，效应分净增 5 分 */
export const CHAR_SCORE_PER_THREAT = 5;

/** 单项偏差的权重：百分比类属性的 1 个百分点 = 1 分 */
const W = {
  /** 伤害 / 暴击 / 攻击间隔 */
  stat: 1,
  /** 移速：对生存与拾取感知更强，按 2 倍计分 */
  speed: 2,
  /** 受伤减少只按半权计分 */
  dmgTakenGood: 0.5,
  /** 受伤增加是纯代价，按全权扣分 */
  dmgTakenBad: 1,
  /** 生命减少的代价只按 1/3 扣分 */
  hpBad: 1 / 3,
  /** 生命增加按全权计分 */
  hpGood: 1,
  /** 每点再生 5 分 */
  regen: 5,
} as const;

/** 一项属性偏差：实际值 = base + dev，按权重换算成效应分 */
interface Term {
  key: string;
  base: number;
  dev: number;
  /** 换算单位：百分比类属性为 100，再生这类点数属性为 1 */
  unit: number;
  weight: number;
  /** 偏差为负才是收益（攻击间隔、受伤倍率） */
  invert: boolean;
}

function terms(def: CharacterDef): Term[] {
  const list: Term[] = [
    { key: 'dmgMul', base: 1, dev: def.dmgMul - 1, unit: 100, weight: W.stat, invert: false },
    { key: 'critAdd', base: 0, dev: def.critAdd, unit: 100, weight: W.stat, invert: false },
    { key: 'cdMul', base: 1, dev: def.cdMul - 1, unit: 100, weight: W.stat, invert: true },
    { key: 'speedMul', base: 1, dev: def.speedMul - 1, unit: 100, weight: W.speed, invert: false },
    {
      key: 'dmgTakenMul',
      base: 1,
      dev: def.dmgTakenMul - 1,
      unit: 100,
      weight: def.dmgTakenMul < 1 ? W.dmgTakenGood : W.dmgTakenBad,
      invert: true,
    },
    {
      key: 'hpMul',
      base: 1,
      dev: def.hpMul - 1,
      unit: 100,
      weight: def.hpMul < 1 ? W.hpBad : W.hpGood,
      invert: false,
    },
    { key: 'regen', base: 0, dev: def.regen, unit: 1, weight: W.regen, invert: false },
  ];
  for (const [id, mod] of Object.entries(def.weaponMods ?? {})) {
    if (mod.dmgMul !== undefined) {
      list.push({ key: `${id}.dmgMul`, base: 1, dev: mod.dmgMul - 1, unit: 100, weight: W.stat, invert: false });
    }
    if (mod.cdMul !== undefined) {
      list.push({ key: `${id}.cdMul`, base: 1, dev: mod.cdMul - 1, unit: 100, weight: W.stat, invert: true });
    }
  }
  return list;
}

function scoreOf(t: Term): number {
  return t.dev * t.unit * t.weight * (t.invert ? -1 : 1);
}

/** 角色全部属性偏差的效应分：正数为净收益，负数为净代价 */
export function characterScore(def: CharacterDef): number {
  return terms(def).reduce((sum, t) => sum + scoreOf(t), 0);
}

/** 结算后的角色属性：与 characters.json 字段一一对应，外加减伤与冷却下限 */
export interface CharacterStats {
  hpMul: number;
  speedMul: number;
  dmgTakenMul: number;
  dmgMul: number;
  critAdd: number;
  cdMul: number;
  regen: number;
  /** 单把武器的专属倍率，随威胁加成一起放大正收益 */
  weaponMods: Record<string, WeaponMod>;
}

const round = (v: number, digits: number): number => {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
};

/**
 * 跨局威胁加成下的角色属性。
 * 只放大正收益项、代价保持不变：净效应分 = 原始分 + 5 ×（当前威胁等级 - 解锁威胁等级），
 * 因此正收益的缩放系数 = (正收益分 + 5Δ) / 正收益分；纯无加成角色（正收益为 0）保持不变。
 */
export function characterStats(def: CharacterDef, threatLevel: number): CharacterStats {
  const list = terms(def);
  let positive = 0;
  for (const t of list) positive += Math.max(0, scoreOf(t));
  const delta = Math.max(0, Math.floor(threatLevel) - Math.max(0, def.unlockThreat));
  const k = positive > 0 ? (positive + CHAR_SCORE_PER_THREAT * delta) / positive : 1;
  /** 按正收益放大系数缩放后的属性值 */
  const value = (key: string): number => {
    const t = list.find((x) => x.key === key);
    return t ? t.base + t.dev * (scoreOf(t) > 0 ? k : 1) : NaN;
  };
  const weaponMods: Record<string, WeaponMod> = {};
  for (const [id, mod] of Object.entries(def.weaponMods ?? {})) {
    const scaled: WeaponMod = {};
    if (mod.dmgMul !== undefined) scaled.dmgMul = Math.max(0.1, round(value(`${id}.dmgMul`), 3));
    // 与全局冷却共用同一个下限，避免高层威胁把单把武器压成无限快
    if (mod.cdMul !== undefined) scaled.cdMul = Math.max(CD_MUL_FLOOR, round(value(`${id}.cdMul`), 3));
    weaponMods[id] = scaled;
  }
  return {
    hpMul: Math.max(0.1, round(value('hpMul'), 3)),
    speedMul: Math.max(0.1, round(value('speedMul'), 3)),
    dmgTakenMul: Math.max(0.1, round(value('dmgTakenMul'), 3)),
    dmgMul: Math.max(0.1, round(value('dmgMul'), 3)),
    critAdd: Math.min(0.8, Math.max(0, round(value('critAdd'), 3))),
    cdMul: Math.max(CD_MUL_FLOOR, round(value('cdMul'), 3)),
    regen: Math.max(0, round(value('regen'), 2)),
    weaponMods,
  };
}

/** 角色解锁：累计金币与跨局威胁等级双条件同时满足 */
export function characterUnlocked(
  def: CharacterDef,
  lifetimeCoins: number,
  threatLevel: number
): boolean {
  return lifetimeCoins >= def.unlock && threatLevel >= def.unlockThreat;
}
