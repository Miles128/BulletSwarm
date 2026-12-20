import { fail } from '../dataUtils';
import type { DataObj } from '../dataUtils';
import type { EvolutionEffects, TrackLevel, WeaponLevel, WeaponTrack } from '../types';
import { isNum, listOf, numOf, objOf, strOf } from '../dataUtils';

/** 数据解析共用的对象别名 */
export type Obj = DataObj;

/** 武器基础数值里的可选字段 */
const LEVEL_NUMERIC_KEYS = [
  'speed',
  'count',
  'pierce',
  'spread',
  'aoe',
  'jumps',
  'jumpRange',
  'slow',
  'slowDur',
  'arc',
  'width',
  'fuse',
  'dur',
  'tick',
  'pull',
  'vuln',
  'vulnDur',
  'omniEveryMin',
  'omniEveryMax',
] as const;

/** 升级轨与进化效果里的数值字段（同一套词汇，武器升级与满级特效共用） */
const EFFECT_NUMERIC_KEYS = [
  'dmgMul',
  'cdMul',
  'rangeMul',
  'aoeMul',
  'speedMul',
  'widthMul',
  'spreadMul',
  'arcMul',
  'countAdd',
  'pierceAdd',
  'jumpsAdd',
  'arcAdd',
  'slowAdd',
  'chainKillAdd',
  'burstAdd',
  'echoAdd',
  'secondHitAdd',
  'catchCdMul',
  'chainDetAdd',
  'fuseMul',
  'chargeMaxAdd',
  'chargeInstant',
  'retargetAdd',
  'pierceAll',
  'spinMul',
  'forkAdd',
  'chainNoFalloff',
  'homing',
  'echoExtraAdd',
  'firstHitMul',
  'pullMul',
  'collapseAdd',
  'vulnAdd',
  'vulnDur',
] as const;

/** 必须为正倍率的字段 */
const RATE_KEYS: readonly string[] = [
  'dmgMul',
  'cdMul',
  'rangeMul',
  'aoeMul',
  'speedMul',
  'widthMul',
  'spreadMul',
  'arcMul',
  'catchCdMul',
  'fuseMul',
  'spinMul',
  'firstHitMul',
  'pullMul',
];

/** 必须为非负整数的字段 */
const INT_KEYS: readonly string[] = [
  'countAdd',
  'pierceAdd',
  'jumpsAdd',
  'chainKillAdd',
  'burstAdd',
  'chargeMaxAdd',
  'chargeInstant',
  'retargetAdd',
  'pierceAll',
  'forkAdd',
  'chainNoFalloff',
  'homing',
];

/** 读取一份效果字段，键名不合法或倍率非正都会抛错 */
export function readEffects(o: Obj, path: string): EvolutionEffects {
  const eff: EvolutionEffects = {};
  for (const key of EFFECT_NUMERIC_KEYS) {
    const v = o[key];
    if (v === undefined) continue;
    if (!isNum(v)) fail(`${path}.${key}`, '必须是有限数字');
    if (RATE_KEYS.includes(key) && v <= 0) fail(`${path}.${key}`, '必须是大于 0 的倍率');
    if (INT_KEYS.includes(key) && !Number.isInteger(v)) fail(`${path}.${key}`, '必须是整数');
    Object.assign(eff, { [key]: v });
  }
  return eff;
}

export function parseWeaponLevel(raw: unknown, path: string): WeaponLevel {
  const o = objOf(raw, path);
  const lv: WeaponLevel = {
    dmg: numOf(o, 'dmg', path),
    cd: numOf(o, 'cd', path),
    range: numOf(o, 'range', path),
  };
  if (lv.cd <= 0) fail(`${path}.cd`, '必须大于 0');
  if (lv.range <= 0) fail(`${path}.range`, '必须大于 0');
  for (const key of LEVEL_NUMERIC_KEYS) {
    const v = o[key];
    if (v === undefined) continue;
    if (!isNum(v)) fail(`${path}.${key}`, '必须是有限数字');
    Object.assign(lv, { [key]: v });
  }
  return lv;
}

export function parseTrackLevels(raw: unknown, path: string): TrackLevel[] {
  return listOf(raw, path, (item, p) => {
    const o = objOf(item, p);
    const desc = strOf(o, 'desc', p);
    const eff = readEffects(o, p);
    if (Object.keys(eff).length === 0) fail(p, '至少要有一个效果字段');
    return { desc, ...eff };
  });
}

export function parseWeaponTracks(raw: unknown, path: string): WeaponTrack[] {
  return listOf(raw, path, (item, p) => {
    const o = objOf(item, p);
    return {
      id: strOf(o, 'id', p),
      name: strOf(o, 'name', p),
      levels: parseTrackLevels(o.levels, `${p}.levels`),
    };
  });
}
