import achievementsJson from '../../data/achievements.json';
import affixesJson from '../../data/affixes.json';
import charactersJson from '../../data/characters.json';
import cursePartsJson from '../../data/curse-parts.json';
import cursesJson from '../../data/curses.json';
import enemiesJson from '../../data/enemies.json';
import evolutionsJson from '../../data/evolutions.json';
import metaUpgradesJson from '../../data/meta-upgrades.json';
import rareCardsJson from '../../data/rare-cards.json';
import terrainFeaturesJson from '../../data/terrain-features.json';
import threatEventsJson from '../../data/threat-events.json';
import ultimatesJson from '../../data/ultimates.json';
import upgradesJson from '../../data/upgrades.json';
import weaponsJson from '../../data/weapons.json';
import { TRACK_LEVELS, TRACKS_PER_WEAPON } from '../constants';
import { fail } from '../dataUtils';
import type {
  AchievementDef,
  AffixDef,
  CharacterDef,
  CurseDef,
  CurseParts,
  EnemyDef,
  EvolutionDef,
  MetaUpgradeDef,
  RareCardDef,
  TerrainFeatureDef,
  ThreatEventDef,
  UltimateDef,
  UpgradeDef,
  WeaponDef,
} from '../types';
import { parseCurses, parseCurseParts, parseEvolutions, parseRareCards, parseUpgrades, parseWeapons } from './combat';
import { parseAffixes, parseEnemies, parseThreatEvents } from './enemy';
import { parseAchievements, parseCharacters, parseMetaUpgrades, parseUltimates } from './meta';
import { parseTerrainFeatures } from './terrain';

export { parseCurses, parseCurseParts, parseEvolutions, parseRareCards, parseUpgrades, parseWeapons } from './combat';
export {
  parseAffixes,
  parseBulwark,
  parseCharge,
  parseEnemies,
  parseFlameAura,
  parseHunt,
  parseLob,
  parsePounce,
  parseRanged,
  parseThreatEvents,
  parseZap,
} from './enemy';
export { parseAchievements, parseCharacters, parseMetaUpgrades, parseUltimates } from './meta';
export { parseTerrainFeatures } from './terrain';

export const WEAPONS: WeaponDef[] = parseWeapons(weaponsJson);
export const UPGRADES: UpgradeDef[] = parseUpgrades(upgradesJson);
export const RARE_CARDS: RareCardDef[] = parseRareCards(rareCardsJson);
export const ENEMIES: EnemyDef[] = parseEnemies(enemiesJson);
export const CHARACTERS: CharacterDef[] = parseCharacters(charactersJson);
export const CURSES: CurseDef[] = parseCurses(cursesJson);
export const CURSE_PARTS: CurseParts = parseCurseParts(cursePartsJson);
export const EVOLUTIONS: EvolutionDef[] = parseEvolutions(evolutionsJson);
export const META_UPGRADES: MetaUpgradeDef[] = parseMetaUpgrades(metaUpgradesJson);
export const AFFIXES: AffixDef[] = parseAffixes(affixesJson);
export const THREAT_EVENTS: ThreatEventDef[] = parseThreatEvents(threatEventsJson);
export const TERRAIN_FEATURES: TerrainFeatureDef[] = parseTerrainFeatures(terrainFeaturesJson);
export const ULTIMATES: UltimateDef[] = parseUltimates(ultimatesJson);
export const ACHIEVEMENTS: AchievementDef[] = parseAchievements(achievementsJson);

/** 重复键会静默覆盖 Map，这里提前拦下 */
function uniqueBy<T>(list: readonly T[], key: (item: T) => string, path: string): void {
  const seen = new Set<string>();
  for (const item of list) {
    const k = key(item);
    if (seen.has(k)) fail(path, `存在重复键 ${k}`);
    seen.add(k);
  }
}

uniqueBy(WEAPONS, (w) => w.id, 'weapons');
uniqueBy(UPGRADES, (u) => u.id, 'upgrades');
uniqueBy(RARE_CARDS, (r) => r.id, 'rareCards');
uniqueBy(ENEMIES, (e) => e.id, 'enemies');
uniqueBy(CHARACTERS, (c) => c.id, 'characters');
uniqueBy(CURSES, (c) => c.id, 'curses');
uniqueBy(EVOLUTIONS, (e) => e.weaponId, 'evolutions');
uniqueBy(META_UPGRADES, (m) => m.id, 'metaUpgrades');
uniqueBy(AFFIXES, (a) => a.id, 'affixes');
uniqueBy(THREAT_EVENTS, (t) => t.id, 'threatEvents');
uniqueBy(TERRAIN_FEATURES, (f) => f.id, 'terrainFeatures');
uniqueBy(ULTIMATES, (u) => u.id, 'ultimates');
uniqueBy(ACHIEVEMENTS, (a) => a.id, 'achievements');

// 跨表引用校验：角色初始武器、进化对应武器都必须真实存在
const WEAPON_IDS = new Set<string>(WEAPONS.map((w) => w.id));

for (const c of CHARACTERS) {
  if (!WEAPON_IDS.has(c.weapon)) fail(`characters[${c.id}].weapon`, `引用了不存在的武器 ${c.weapon}`);
  // 角色专属倍率必须指向真实武器，否则会静默失效
  for (const id of Object.keys(c.weaponMods ?? {})) {
    if (!WEAPON_IDS.has(id)) fail(`characters[${c.id}].weaponMods`, `引用了不存在的武器 ${id}`);
  }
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

export const WEAPON_BY_ID = new Map<string, WeaponDef>(WEAPONS.map((w) => [w.id, w]));
export const RARE_CARD_BY_ID = new Map<string, RareCardDef>(RARE_CARDS.map((r) => [r.id, r]));
export const ENEMY_BY_ID = new Map(ENEMIES.map((e) => [e.id, e]));
export const CHARACTER_BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
export const EVOLUTION_BY_WEAPON = new Map(EVOLUTIONS.map((e) => [e.weaponId, e]));
export const META_UPGRADE_BY_ID = new Map(META_UPGRADES.map((m) => [m.id, m]));
export const AFFIX_BY_ID = new Map(AFFIXES.map((a) => [a.id, a]));
export const THREAT_EVENT_BY_ID = new Map(THREAT_EVENTS.map((t) => [t.id, t]));
export const TERRAIN_FEATURE_BY_ID = new Map(TERRAIN_FEATURES.map((f) => [f.id, f]));
export const ULTIMATE_BY_ID = new Map<string, UltimateDef>(ULTIMATES.map((u) => [u.id, u]));

// 成就的超级版口径必须指向真实存在的进化配置，避免配出一条永远解不开的成就
for (const a of ACHIEVEMENTS) {
  if (a.metric === 'superWeapon' && !EVOLUTION_BY_WEAPON.has(a.weaponId ?? '')) {
    fail(`achievements[${a.id}].weaponId`, `没有对应的超级版配置：${a.weaponId}`);
  }
}
