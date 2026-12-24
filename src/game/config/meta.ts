import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_METRICS, ACHIEVEMENT_TIERS, META_STATS, ULTIMATE_KINDS } from '../types';
import type {
  AchievementCategory,
  AchievementDef,
  AchievementLevelDef,
  AchievementMetric,
  AchievementTier,
  CharacterDef,
  CharacterPerk,
  MetaStat,
  MetaUpgradeDef,
  UltimateDef,
  UltimateKindId,
  WeaponMod,
} from '../types';
import { fail, intOf, listOf, numOf, objOf, strOf } from '../dataUtils';
import type { Obj } from './effects';

const META_STAT_SET = new Set<string>(META_STATS);
const ULTIMATE_SET = new Set<string>(ULTIMATE_KINDS);

export function parseCharacters(raw: unknown): CharacterDef[] {
  return listOf(raw, 'characters', (item, path) => {
    const o = objOf(item, path);
    const def: CharacterDef = {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      weapon: strOf(o, 'weapon', path),
      desc: strOf(o, 'desc', path),
      unlock: intOf(o, 'unlock', path),
      unlockThreat: intOf(o, 'unlockThreat', path),
      hpMul: numOf(o, 'hpMul', path),
      speedMul: numOf(o, 'speedMul', path),
      dmgTakenMul: numOf(o, 'dmgTakenMul', path),
      dmgMul: numOf(o, 'dmgMul', path),
      critAdd: numOf(o, 'critAdd', path),
      cdMul: numOf(o, 'cdMul', path),
      regen: numOf(o, 'regen', path),
    };
    if (def.hpMul <= 0 || def.speedMul <= 0 || def.dmgMul <= 0) {
      fail(path, '生命 / 移速 / 伤害倍率必须大于 0');
    }
    if (def.dmgTakenMul <= 0) fail(`${path}.dmgTakenMul`, '必须大于 0');
    if (def.cdMul <= 0) fail(`${path}.cdMul`, '必须大于 0');
    if (def.regen < 0) fail(`${path}.regen`, '不能为负数');
    if (o.weaponMods !== undefined) def.weaponMods = parseWeaponMods(o.weaponMods, path);
    if (o.perk !== undefined) def.perk = parseCharacterPerk(o.perk, `${path}.perk`);
    return def;
  });
}

/** 角色专属机制参数校验：所有数值字段必须为正，概率与减速比例落在 (0,1] 内 */
export function parseCharacterPerk(raw: unknown, path: string): CharacterPerk {
  const o = objOf(raw, path);
  const kind = strOf(o, 'kind', path);
  const title = strOf(o, 'title', path);
  const desc = strOf(o, 'desc', path);
  const pos = (key: string): number => {
    const v = numOf(o, key, path);
    if (v <= 0) fail(`${path}.${key}`, '必须大于 0');
    return v;
  };
  const intPos = (key: string): number => {
    const v = intOf(o, key, path);
    if (v <= 0) fail(`${path}.${key}`, '必须是正整数');
    return v;
  };
  switch (kind) {
    case 'fanVolley':
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        count: intPos('count'),
        spread: pos('spread'),
        damage: pos('damage'),
        speed: pos('speed'),
        pierce: intPos('pierce'),
      };
    case 'starRing':
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        count: intPos('count'),
        damage: pos('damage'),
        speed: pos('speed'),
        pierce: intPos('pierce'),
      };
    case 'chainBolt':
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        bounces: intPos('bounces'),
        range: pos('range'),
        seekRange: pos('seekRange'),
        damage: pos('damage'),
      };
    case 'airStrike':
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        count: intPos('count'),
        warn: pos('warn'),
        radius: pos('radius'),
        damage: pos('damage'),
        seekRange: pos('seekRange'),
      };
    case 'boomerangWave':
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        damage: pos('damage'),
        speed: pos('speed'),
        flyTime: pos('flyTime'),
      };
    case 'emberBlast': {
      const chance = pos('chance');
      if (chance > 1) fail(`${path}.chance`, '不能超过 1');
      return { kind, title, desc, chance, cooldown: pos('cooldown'), radius: pos('radius'), damage: pos('damage') };
    }
    case 'heavyShell':
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        damage: pos('damage'),
        radius: pos('radius'),
        speed: pos('speed'),
        seekRange: pos('seekRange'),
      };
    case 'frostPulse': {
      const slow = pos('slow');
      if (slow >= 1) fail(`${path}.slow`, '必须小于 1');
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        radius: pos('radius'),
        damage: pos('damage'),
        slow,
        slowDur: pos('slowDur'),
      };
    }
    case 'shieldQuake':
      return {
        kind,
        title,
        desc,
        interval: pos('interval'),
        radius: pos('radius'),
        damage: pos('damage'),
        knockback: pos('knockback'),
      };
    default:
      return fail(`${path}.kind`, `未知的角色专属机制 ${kind}`);
  }
}

/** 单把武器的专属倍率：键为武器 id，至少给一个倍率字段，武器 id 的存在性在配置汇总处校验 */
function parseWeaponMods(raw: unknown, path: string): Record<string, WeaponMod> {
  const o = objOf(raw, `${path}.weaponMods`);
  const out: Record<string, WeaponMod> = {};
  for (const [id, value] of Object.entries(o)) {
    const p = `${path}.weaponMods.${id}`;
    const mod = objOf(value, p);
    const parsed: WeaponMod = {};
    if (mod.dmgMul !== undefined) {
      parsed.dmgMul = numOf(mod, 'dmgMul', p);
      if (parsed.dmgMul <= 0) fail(`${p}.dmgMul`, '必须大于 0');
    }
    if (mod.cdMul !== undefined) {
      parsed.cdMul = numOf(mod, 'cdMul', p);
      if (parsed.cdMul <= 0) fail(`${p}.cdMul`, '必须大于 0');
    }
    if (parsed.dmgMul === undefined && parsed.cdMul === undefined) {
      fail(p, '至少要有一个倍率字段 dmgMul / cdMul');
    }
    out[id] = parsed;
  }
  if (Object.keys(out).length === 0) fail(`${path}.weaponMods`, '不能为空对象');
  return out;
}

function metaStatOf(o: Obj, path: string): MetaStat {
  const v = strOf(o, 'stat', path);
  if (!META_STAT_SET.has(v)) fail(`${path}.stat`, `必须是 ${META_STATS.join(' / ')} 之一`);
  return v as MetaStat;
}

export function parseMetaUpgrades(raw: unknown): MetaUpgradeDef[] {
  return listOf(raw, 'metaUpgrades', (item, path) => {
    const o = objOf(item, path);
    const baseCost = intOf(o, 'baseCost', path);
    if (baseCost <= 0) fail(`${path}.baseCost`, '必须大于 0');
    const def: MetaUpgradeDef = {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      desc: strOf(o, 'desc', path),
      // 省略 max 表示无上限：价格按 growth 持续增长，用于「多选」这类可一直买的强化
      max: o.max === undefined ? Infinity : intOf(o, 'max', path),
      baseCost,
      growth: numOf(o, 'growth', path),
      stat: metaStatOf(o, path),
      value: numOf(o, 'value', path),
    };
    if (def.max <= 0) fail(`${path}.max`, '必须大于 0');
    if (def.growth < 1) fail(`${path}.growth`, '必须不小于 1');
    // costStep 优先：线性价格曲线 = baseCost + costStep × 当前等级
    if (o.costStep !== undefined) {
      const step = intOf(o, 'costStep', path);
      if (step <= 0) fail(`${path}.costStep`, '必须大于 0');
      def.costStep = step;
    }
    return def;
  });
}

export function parseUltimates(raw: unknown): UltimateDef[] {
  return listOf(raw, 'ultimates', (item, path) => {
    const o = objOf(item, path);
    const id = strOf(o, 'id', path);
    if (!ULTIMATE_SET.has(id)) fail(`${path}.id`, `必须是 ${ULTIMATE_KINDS.join(' / ')} 之一`);
    const def: UltimateDef = {
      id: id as UltimateKindId,
      name: strOf(o, 'name', path),
      icon: strOf(o, 'icon', path),
      desc: strOf(o, 'desc', path),
      color: intOf(o, 'color', path),
      duration: numOf(o, 'duration', path),
      value: numOf(o, 'value', path),
    };
    if (def.color < 0 || def.color > 0xffffff) fail(`${path}.color`, '必须是 0x000000 - 0xffffff');
    if (def.duration < 0) fail(`${path}.duration`, '不能为负数');
    if (def.value <= 0) fail(`${path}.value`, '必须大于 0');
    return def;
  });
}

/** 成就：口径必须在白名单内，superWeapon 必须绑定武器 id，其余口径不允许带 weaponId */
export function parseAchievements(raw: unknown): AchievementDef[] {
  return listOf(raw, 'achievements', (item, path) => {
    const o = objOf(item, path);
    const category = strOf(o, 'category', path);
    if (!(ACHIEVEMENT_CATEGORIES as readonly string[]).includes(category)) {
      fail(`${path}.category`, `必须是 ${ACHIEVEMENT_CATEGORIES.join(' / ')} 之一`);
    }
    const tier = strOf(o, 'tier', path);
    if (!(ACHIEVEMENT_TIERS as readonly string[]).includes(tier)) {
      fail(`${path}.tier`, `必须是 ${ACHIEVEMENT_TIERS.join(' / ')} 之一`);
    }
    const metric = strOf(o, 'metric', path);
    if (!(ACHIEVEMENT_METRICS as readonly string[]).includes(metric)) {
      fail(`${path}.metric`, `必须是 ${ACHIEVEMENT_METRICS.join(' / ')} 之一`);
    }
    const def: AchievementDef = {
      id: strOf(o, 'id', path),
      name: strOf(o, 'name', path),
      desc: strOf(o, 'desc', path),
      icon: strOf(o, 'icon', path),
      category: category as AchievementCategory,
      tier: tier as AchievementTier,
      metric: metric as AchievementMetric,
      goal: numOf(o, 'goal', path),
      reward: intOf(o, 'reward', path),
    };
    if (def.goal <= 0) fail(`${path}.goal`, '必须大于 0');
    if (o.levels !== undefined) {
      const levels = listOf(o.levels, `${path}.levels`, (item, p) => {
        const lo = objOf(item, p);
        const level: AchievementLevelDef = {
          name: strOf(lo, 'name', p),
          goal: numOf(lo, 'goal', p),
          reward: intOf(lo, 'reward', p),
        };
        if (level.goal <= 0) fail(`${p}.goal`, '必须大于 0');
        if (lo.metric !== undefined) {
          const levelMetric = strOf(lo, 'metric', p);
          if (!(ACHIEVEMENT_METRICS as readonly string[]).includes(levelMetric)) {
            fail(`${p}.metric`, `必须是 ${ACHIEVEMENT_METRICS.join(' / ')} 之一`);
          }
          level.metric = levelMetric as AchievementMetric;
        }
        return level;
      });
      if (levels.length < 2) fail(`${path}.levels`, '多级成就至少需要 2 层');
      for (let i = 1; i < levels.length; i++) {
        // 同一口径下的目标必须递增；混合口径（局数 / 胜场等）不做跨口径比较
        const prevMetric = levels[i - 1].metric ?? metric;
        const curMetric = levels[i].metric ?? metric;
        if (curMetric === prevMetric && levels[i].goal <= levels[i - 1].goal) {
          fail(`${path}.levels[${i}].goal`, '同口径下必须高于上一级');
        }
      }
      def.levels = levels;
      def.goal = levels[0].goal;
      def.reward = levels[0].reward;
    }
    if (metric === 'superWeapon' || metric === 'weaponEvolveCount') {
      def.weaponId = strOf(o, 'weaponId', path);
    } else if (o.weaponId !== undefined) {
      fail(`${path}.weaponId`, '只允许 superWeapon / weaponEvolveCount 口径使用');
    }
    return def;
  });
}
