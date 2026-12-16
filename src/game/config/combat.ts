import { UPGRADE_STATS, WEAPON_IMPL_IDS } from '../types';
import type {
  CurseDef,
  CurseEffect,
  CursePartDef,
  CurseParts,
  CursePartType,
  EvolutionDef,
  RareCardDef,
  RareCardEffect,
  UpgradeDef,
  UpgradeStat,
  WeaponDef,
  WeaponImplId,
} from '../types';
import { CURSE_PART_TYPES } from '../types';
import { fail, intOf, listOf, numOf, objOf, optNumOf, strOf } from '../dataUtils';
import { parseWeaponLevel, parseWeaponTracks, readEffects } from './effects';
import type { Obj } from './effects';

const WEAPON_IMPL_SET = new Set<string>(WEAPON_IMPL_IDS);

/** 武器 id 必须已在 weapons.ts 实现开火分支，避免只加数据却永远打不出东西 */
function weaponImplOf(o: Obj, key: string, path: string): WeaponImplId {
  const v = strOf(o, key, path);
  if (!WEAPON_IMPL_SET.has(v)) fail(`${path}.${key}`, `未在 weapons.ts 实现开火分支：${v}`);
  return v as WeaponImplId;
}

export function parseWeapons(raw: unknown): WeaponDef[] {
  return listOf(raw, 'weapons', (item, path) => {
    const o = objOf(item, path);
    return {
      id: weaponImplOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      tag: strOf(o, 'tag', path),
      desc: strOf(o, 'desc', path),
      // 未填视为开局解锁；填了就必须是非负整数
      unlockThreat: o.unlockThreat === undefined ? 0 : intOf(o, 'unlockThreat', path),
      base: parseWeaponLevel(o.base, `${path}.base`),
      tracks: parseWeaponTracks(o.tracks, `${path}.tracks`),
    };
  });
}

const UPGRADE_STAT_SET = new Set<string>(UPGRADE_STATS);

/** 属性卡只允许声明 applyStatUpgrade 已实现的属性键，避免拼错后静默失效 */
function upgradeStatOf(o: Obj, key: string, path: string): UpgradeStat {
  const v = strOf(o, key, path);
  if (!UPGRADE_STAT_SET.has(v)) fail(`${path}.${key}`, `必须是 ${UPGRADE_STATS.join(' / ')} 之一`);
  return v as UpgradeStat;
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
      stat: upgradeStatOf(o, 'stat', path),
      value: numOf(o, 'value', path),
    };
  });
}

/** 稀有卡效果允许声明的数值字段；每张卡至少填一项 */
const RARE_EFFECT_KEYS = [
  'pickupRangeMul',
  'coinMul',
  'stillDelay',
  'stillRegenPct',
  'dashGuard',
  'dashGuardTime',
  'dashDistanceMul',
  'dashCharges',
  'dashCdMul',
  'thornDmg',
  'thornRadius',
  'thornCd',
  'thornCdStep',
  'thornCdMin',
  'dashBoltDmg',
  'dashBoltRadius',
  'executeThreshold',
  'executeHealPct',
  'shieldMax',
  'shieldPerStack',
  'shieldRecharge',
  'shieldRechargeStep',
  'shieldRechargeMin',
  'splashRatio',
  'splashRadius',
  'bountyElite',
  'bountyBoss',
] as const;

export function parseRareCards(raw: unknown): RareCardDef[] {
  return listOf(raw, 'rareCards', (item, path) => {
    const o = objOf(item, path);
    const rawEffect = objOf(o.effect, `${path}.effect`);
    const effect: RareCardEffect = {};
    let filled = 0;
    for (const key of RARE_EFFECT_KEYS) {
      if (rawEffect[key] === undefined) continue;
      effect[key] = optNumOf(rawEffect, key, `${path}.effect`);
      filled += 1;
    }
    if (filled === 0) fail(`${path}.effect`, '至少需要一项效果');
    const maxStacks = intOf(o, 'maxStacks', path);
    if (maxStacks <= 0) fail(`${path}.maxStacks`, '必须大于 0');
    return {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      desc: strOf(o, 'desc', path),
      unlockThreat: intOf(o, 'unlockThreat', path),
      maxStacks,
      effect,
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
      bossSpeed: numOf(o, 'bossSpeed', path),
      enemyDmg: numOf(o, 'enemyDmg', path),
      playerHp: numOf(o, 'playerHp', path),
      playerDmg: numOf(o, 'playerDmg', path),
      playerAtkSpeed: numOf(o, 'playerAtkSpeed', path),
      playerCrit: numOf(o, 'playerCrit', path),
      playerSpeed: optNumOf(o, 'playerSpeed', path),
      playerRegen: optNumOf(o, 'playerRegen', path),
      coin: numOf(o, 'coin', path),
      xp: numOf(o, 'xp', path),
    };
  });
}

/** 诅咒词条的数值字段：全部可选，缺省 0 */
function parseCurseEffect(o: Obj, path: string): CurseEffect {
  return {
    enemyHp: optNumOf(o, 'enemyHp', path),
    enemySpeed: optNumOf(o, 'enemySpeed', path),
    bossSpeed: optNumOf(o, 'bossSpeed', path),
    enemyDmg: optNumOf(o, 'enemyDmg', path),
    playerHp: optNumOf(o, 'playerHp', path),
    playerDmg: optNumOf(o, 'playerDmg', path),
    playerAtkSpeed: optNumOf(o, 'playerAtkSpeed', path),
    playerCrit: optNumOf(o, 'playerCrit', path),
    playerSpeed: optNumOf(o, 'playerSpeed', path),
    playerRegen: optNumOf(o, 'playerRegen', path),
    coin: optNumOf(o, 'coin', path),
    xp: optNumOf(o, 'xp', path),
  };
}

/** 诅咒词条池：代价与收益各一组，交叉组合由 upgrades.composeCurses() 负责 */
export function parseCurseParts(raw: unknown): CurseParts {
  const root = objOf(raw, 'curse-parts');
  const partOf = (key: 'costs' | 'gains'): CursePartDef[] =>
    listOf(root[key], `curse-parts.${key}`, (item, path) => {
      const o = objOf(item, path);
      const type = strOf(o, 'type', path);
      if (!CURSE_PART_TYPES.includes(type as CursePartType)) {
        fail(`${path}.type`, '必须是 attack / speed / hp / other');
      }
      const effect = parseCurseEffect(o, path);
      if (!Object.values(effect).some((v) => v !== 0)) {
        fail(path, '至少需要一个非零效果字段');
      }
      return {
        id: strOf(o, 'id', path),
        name: strOf(o, 'name', path),
        icon: strOf(o, 'icon', path),
        type: type as CursePartType,
        effect,
      };
    });
  return { costs: partOf('costs'), gains: partOf('gains') };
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
