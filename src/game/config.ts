import weaponsJson from '../data/weapons.json';
import upgradesJson from '../data/upgrades.json';
import enemiesJson from '../data/enemies.json';
import charactersJson from '../data/characters.json';
import cursesJson from '../data/curses.json';
import evolutionsJson from '../data/evolutions.json';
import metaUpgradesJson from '../data/meta-upgrades.json';
import affixesJson from '../data/affixes.json';
import { AFFIX_IDS, ENEMY_KINDS } from './types';
import { TRACK_LEVELS, TRACKS_PER_WEAPON } from './constants';
import type {
  AffixDef,
  AffixId,
  CharacterDef,
  ChargeConfig,
  CurseDef,
  EnemyDef,
  EnemyKindId,
  EvolutionDef,
  EvolutionEffects,
  LobConfig,
  MetaUpgradeDef,
  RangedConfig,
  TrackLevel,
  UpgradeDef,
  WeaponDef,
  WeaponLevel,
  WeaponTrack,
} from './types';

/**
 * 数据层加载：JSON 是唯一内容源，启动时做一次结构与引用校验。
 * 拼错字段或引用不存在的武器会立刻抛出带路径的错误，
 * 而不是在运行时静默变成 undefined。
 */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function fail(path: string, expected: string): never {
  throw new Error(`[data] ${path} ${expected}`);
}

function objOf(v: unknown, path: string): Obj {
  if (!isObj(v)) fail(path, '必须是对象');
  return v;
}

function strOf(o: Obj, key: string, path: string): string {
  const v = o[key];
  if (typeof v !== 'string' || v.length === 0) fail(`${path}.${key}`, '必须是非空字符串');
  return v;
}

function numOf(o: Obj, key: string, path: string): number {
  const v = o[key];
  if (!isNum(v)) fail(`${path}.${key}`, '必须是有限数字');
  return v;
}

function intOf(o: Obj, key: string, path: string): number {
  const v = numOf(o, key, path);
  if (!Number.isInteger(v) || v < 0) fail(`${path}.${key}`, '必须是非负整数');
  return v;
}

function listOf<T>(v: unknown, path: string, parse: (item: unknown, p: string) => T): T[] {
  if (!Array.isArray(v) || v.length === 0) fail(path, '必须是非空数组');
  return v.map((item, i) => parse(item, `${path}[${i}]`));
}

function isEnemyKind(v: unknown): v is EnemyKindId {
  return typeof v === 'string' && (ENEMY_KINDS as readonly string[]).includes(v);
}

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
  'burnAdd',
  'secondHitAdd',
  'catchCdMul',
  'chainDetAdd',
  'fuseMul',
  'chargeMaxAdd',
  'retargetAdd',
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
];

/** 必须为非负整数的字段 */
const INT_KEYS: readonly string[] = [
  'countAdd',
  'pierceAdd',
  'jumpsAdd',
  'chainKillAdd',
  'burstAdd',
  'chargeMaxAdd',
  'retargetAdd',
];

/** 读取一份效果字段，键名不合法或倍率非正都会抛错 */
function readEffects(o: Obj, path: string): EvolutionEffects {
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

export function parseWeapons(raw: unknown): WeaponDef[] {
  return listOf(raw, 'weapons', (item, path) => {
    const o = objOf(item, path);
    return {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      tag: strOf(o, 'tag', path),
      desc: strOf(o, 'desc', path),
      base: parseWeaponLevel(o.base, `${path}.base`),
      tracks: parseWeaponTracks(o.tracks, `${path}.tracks`),
    };
  });
}

export function parseUpgrades(raw: unknown): UpgradeDef[] {
  return listOf(raw, 'upgrades', (item, path) => {
    const o = objOf(item, path);
    const max = intOf(o, 'max', path);
    if (max === 0) fail(`${path}.max`, '必须大于 0');
    return {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      desc: strOf(o, 'desc', path),
      max,
      stat: strOf(o, 'stat', path),
      value: numOf(o, 'value', path),
    };
  });
}

/** 投弹兽抛射参数：飞行时间、爆炸半径与预判系数都必须合法 */
export function parseLob(raw: unknown, path: string): LobConfig {
  const o = objOf(raw, path);
  const cfg: LobConfig = {
    flight: numOf(o, 'flight', path),
    blastRadius: numOf(o, 'blastRadius', path),
    lead: numOf(o, 'lead', path),
  };
  if (cfg.flight <= 0) fail(`${path}.flight`, '必须大于 0');
  if (cfg.blastRadius <= 0) fail(`${path}.blastRadius`, '必须大于 0');
  if (cfg.lead < 0 || cfg.lead > 1) fail(`${path}.lead`, '必须在 0 与 1 之间');
  return cfg;
}

/** 远程怪参数：字段齐全且满足基本约束，避免负值或倒置区间 */
export function parseRanged(raw: unknown, path: string): RangedConfig {
  const r = objOf(raw, path);
  const cfg: RangedConfig = {
    keepMin: numOf(r, 'keepMin', path),
    keepMax: numOf(r, 'keepMax', path),
    fireRange: numOf(r, 'fireRange', path),
    cd: numOf(r, 'cd', path),
    windup: numOf(r, 'windup', path),
    projSpeed: numOf(r, 'projSpeed', path),
    projDmg: numOf(r, 'projDmg', path),
    projRadius: numOf(r, 'projRadius', path),
    maxCasters: intOf(r, 'maxCasters', path),
  };
  if (cfg.keepMin < 0 || cfg.keepMax < cfg.keepMin) fail(`${path}.keepMax`, '必须不小于 keepMin');
  if (cfg.fireRange <= cfg.keepMax) fail(`${path}.fireRange`, '必须大于 keepMax');
  if (cfg.cd <= 0) fail(`${path}.cd`, '必须大于 0');
  if (cfg.windup <= 0 || cfg.windup >= cfg.cd) fail(`${path}.windup`, '必须大于 0 且小于 cd');
  if (cfg.projSpeed <= 0) fail(`${path}.projSpeed`, '必须大于 0');
  if (cfg.projDmg < 0) fail(`${path}.projDmg`, '不能为负数');
  if (cfg.projRadius <= 0) fail(`${path}.projRadius`, '必须大于 0');
  if (cfg.maxCasters <= 0) fail(`${path}.maxCasters`, '必须大于 0');
  if (r.lob !== undefined) cfg.lob = parseLob(r.lob, `${path}.lob`);
  return cfg;
}

/** 冲锋怪参数：蓄力必须短于冷却，冲锋倍率必须大于 1 */
export function parseCharge(raw: unknown, path: string): ChargeConfig {
  const c = objOf(raw, path);
  const cfg: ChargeConfig = {
    cd: numOf(c, 'cd', path),
    windup: numOf(c, 'windup', path),
    duration: numOf(c, 'duration', path),
    speedMul: numOf(c, 'speedMul', path),
    minRange: numOf(c, 'minRange', path),
  };
  if (cfg.cd <= 0) fail(`${path}.cd`, '必须大于 0');
  if (cfg.windup <= 0 || cfg.windup >= cfg.cd) fail(`${path}.windup`, '必须大于 0 且小于 cd');
  if (cfg.duration <= 0) fail(`${path}.duration`, '必须大于 0');
  if (cfg.speedMul <= 1) fail(`${path}.speedMul`, '必须大于 1');
  if (cfg.minRange <= 0) fail(`${path}.minRange`, '必须大于 0');
  return cfg;
}

export function parseEnemies(raw: unknown): EnemyDef[] {
  return listOf(raw, 'enemies', (item, path) => {
    const o = objOf(item, path);
    const id = o.id;
    if (!isEnemyKind(id)) fail(`${path}.id`, `必须是 ${ENEMY_KINDS.join(' / ')} 之一`);
    const def: EnemyDef = {
      id,
      name: strOf(o, 'name', path),
      hp: numOf(o, 'hp', path),
      speed: numOf(o, 'speed', path),
      dmg: numOf(o, 'dmg', path),
      radius: numOf(o, 'radius', path),
      xp: numOf(o, 'xp', path),
      coins: numOf(o, 'coins', path),
    };
    if (o.ranged !== undefined) def.ranged = parseRanged(o.ranged, `${path}.ranged`);
    if (o.charge !== undefined) def.charge = parseCharge(o.charge, `${path}.charge`);
    return def;
  });
}

export function parseCharacters(raw: unknown): CharacterDef[] {
  return listOf(raw, 'characters', (item, path) => {
    const o = objOf(item, path);
    return {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      weapon: strOf(o, 'weapon', path),
      desc: strOf(o, 'desc', path),
      unlock: numOf(o, 'unlock', path),
      hpMul: numOf(o, 'hpMul', path),
      speedMul: numOf(o, 'speedMul', path),
      dmgMul: numOf(o, 'dmgMul', path),
      critAdd: numOf(o, 'critAdd', path),
      cdMul: numOf(o, 'cdMul', path),
      regen: numOf(o, 'regen', path),
    };
  });
}

export function parseCurses(raw: unknown): CurseDef[] {
  return listOf(raw, 'curses', (item, path) => {
    const o = objOf(item, path);
    const max = intOf(o, 'max', path);
    if (max === 0) fail(`${path}.max`, '必须大于 0');
    return {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      desc: strOf(o, 'desc', path),
      max,
      enemyHp: numOf(o, 'enemyHp', path),
      enemySpeed: numOf(o, 'enemySpeed', path),
      enemyDmg: numOf(o, 'enemyDmg', path),
      playerHp: numOf(o, 'playerHp', path),
      playerDmg: numOf(o, 'playerDmg', path),
      coin: numOf(o, 'coin', path),
      xp: numOf(o, 'xp', path),
    };
  });
}

export function parseEvolutions(raw: unknown): EvolutionDef[] {
  return listOf(raw, 'evolutions', (item, path) => {
    const o = objOf(item, path);
    const effects = readEffects(objOf(o.effects, `${path}.effects`), `${path}.effects`);
    if (Object.keys(effects).length === 0) fail(`${path}.effects`, '至少要有一个效果字段');
    return {
      weaponId: strOf(o, 'weaponId', path),
      name: strOf(o, 'name', path),
      desc: strOf(o, 'desc', path),
      effects,
    };
  });
}

/** 局外升级可用的效果类型：GameScene 的结算按它分支 */
const META_STATS: readonly string[] = [
  'hp',
  'dmg',
  'speed',
  'xp',
  'cd',
  'card',
  'startCard',
  'revive',
];

export function parseMetaUpgrades(raw: unknown): MetaUpgradeDef[] {
  return listOf(raw, 'metaUpgrades', (item, path) => {
    const o = objOf(item, path);
    const max = intOf(o, 'max', path);
    if (max === 0) fail(`${path}.max`, '必须大于 0');
    const def: MetaUpgradeDef = {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      desc: strOf(o, 'desc', path),
      max,
      baseCost: numOf(o, 'baseCost', path),
      growth: numOf(o, 'growth', path),
      stat: strOf(o, 'stat', path),
      value: numOf(o, 'value', path),
    };
    if (def.baseCost <= 0) fail(`${path}.baseCost`, '必须大于 0');
    if (def.growth < 1) fail(`${path}.growth`, '必须不小于 1');
    if (def.value <= 0) fail(`${path}.value`, '必须大于 0');
    if (!META_STATS.includes(def.stat)) fail(`${path}.stat`, `必须是 ${META_STATS.join(' / ')} 之一`);
    return def;
  });
}

export function parseAffixes(raw: unknown): AffixDef[] {
  return listOf(raw, 'affixes', (item, path) => {
    const o = objOf(item, path);
    const id = o.id;
    if (typeof id !== 'string' || !(AFFIX_IDS as readonly string[]).includes(id)) {
      fail(`${path}.id`, `必须是 ${AFFIX_IDS.join(' / ')} 之一`);
    }
    const def: AffixDef = {
      id: id as AffixId,
      name: strOf(o, 'name', path),
      desc: strOf(o, 'desc', path),
      color: intOf(o, 'color', path),
      blastDelay: numOf(o, 'blastDelay', path),
      blastRadius: numOf(o, 'blastRadius', path),
      blastDmgMul: numOf(o, 'blastDmgMul', path),
      splitCount: intOf(o, 'splitCount', path),
      splitHpMul: numOf(o, 'splitHpMul', path),
      speedMul: numOf(o, 'speedMul', path),
      dashCd: numOf(o, 'dashCd', path),
      dashWindup: numOf(o, 'dashWindup', path),
      dashTime: numOf(o, 'dashTime', path),
      dashMul: numOf(o, 'dashMul', path),
    };
    if (id === 'blast') {
      if (def.blastDelay <= 0) fail(`${path}.blastDelay`, '必须大于 0');
      if (def.blastRadius <= 0) fail(`${path}.blastRadius`, '必须大于 0');
      if (def.blastDmgMul <= 0) fail(`${path}.blastDmgMul`, '必须大于 0');
    }
    if (id === 'split') {
      if (def.splitCount <= 0) fail(`${path}.splitCount`, '必须大于 0');
      if (def.splitHpMul <= 0 || def.splitHpMul >= 1) fail(`${path}.splitHpMul`, '必须在 0 与 1 之间');
    }
    if (id === 'swift') {
      if (def.speedMul <= 1) fail(`${path}.speedMul`, '必须大于 1');
      if (def.dashCd <= 0) fail(`${path}.dashCd`, '必须大于 0');
      if (def.dashWindup <= 0 || def.dashWindup >= def.dashCd) fail(`${path}.dashWindup`, '必须大于 0 且小于 dashCd');
      if (def.dashTime <= 0) fail(`${path}.dashTime`, '必须大于 0');
      if (def.dashMul <= 1) fail(`${path}.dashMul`, '必须大于 1');
    }
    return def;
  });
}

export const WEAPONS = parseWeapons(weaponsJson);
export const UPGRADES = parseUpgrades(upgradesJson);
export const ENEMIES = parseEnemies(enemiesJson);
export const CHARACTERS = parseCharacters(charactersJson);
export const CURSES = parseCurses(cursesJson);
export const EVOLUTIONS = parseEvolutions(evolutionsJson);
export const META_UPGRADES = parseMetaUpgrades(metaUpgradesJson);
export const AFFIXES = parseAffixes(affixesJson);

/** 重复键会静默覆盖 Map，这里提前拦下 */
function uniqueBy<T>(list: T[], key: (item: T) => string, path: string): void {
  const seen = new Set<string>();
  for (const item of list) {
    const k = key(item);
    if (seen.has(k)) fail(path, `存在重复键 ${k}`);
    seen.add(k);
  }
}

uniqueBy(WEAPONS, (w) => w.id, 'weapons');
uniqueBy(UPGRADES, (u) => u.id, 'upgrades');
uniqueBy(ENEMIES, (e) => e.id, 'enemies');
uniqueBy(CHARACTERS, (c) => c.id, 'characters');
uniqueBy(CURSES, (c) => c.id, 'curses');
uniqueBy(EVOLUTIONS, (e) => e.weaponId, 'evolutions');
uniqueBy(META_UPGRADES, (m) => m.id, 'metaUpgrades');
uniqueBy(AFFIXES, (a) => a.id, 'affixes');

// 跨表引用校验：角色初始武器、进化对应武器都必须真实存在
const WEAPON_IDS = new Set(WEAPONS.map((w) => w.id));

for (const c of CHARACTERS) {
  if (!WEAPON_IDS.has(c.weapon)) fail(`characters[${c.id}].weapon`, `引用了不存在的武器 ${c.weapon}`);
}
for (const e of EVOLUTIONS) {
  if (!WEAPON_IDS.has(e.weaponId)) {
    fail(`evolutions[${e.weaponId}].weaponId`, `引用了不存在的武器 ${e.weaponId}`);
  }
}
// 每把武器三条升级轨、每轨 TRACK_LEVELS 级；轨道 id 重复会让卡片 id 撞车
for (const w of WEAPONS) {
  if (w.tracks.length !== TRACKS_PER_WEAPON) {
    fail(`weapons[${w.id}].tracks`, `必须是 ${TRACKS_PER_WEAPON} 条升级轨，当前 ${w.tracks.length} 条`);
  }
  uniqueBy(w.tracks, (t) => t.id, `weapons[${w.id}].tracks`);
  for (const t of w.tracks) {
    if (t.levels.length !== TRACK_LEVELS) {
      fail(`weapons[${w.id}].tracks[${t.id}].levels`, `必须是 ${TRACK_LEVELS} 级，当前 ${t.levels.length} 级`);
    }
  }
}

export const WEAPON_BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
export const ENEMY_BY_ID = new Map(ENEMIES.map((e) => [e.id, e]));
export const CHARACTER_BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
export const CURSE_BY_ID = new Map(CURSES.map((c) => [c.id, c]));
export const EVOLUTION_BY_WEAPON = new Map(EVOLUTIONS.map((e) => [e.weaponId, e]));
export const META_UPGRADE_BY_ID = new Map(META_UPGRADES.map((m) => [m.id, m]));
export const AFFIX_BY_ID = new Map(AFFIXES.map((a) => [a.id, a]));
