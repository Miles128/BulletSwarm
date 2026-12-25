import terrainFeaturesJson from '../../data/terrain-features.json';
import { fail, intOf, listOf, numOf, objOf, strOf } from '../dataUtils';
import { TERRAIN_FEATURE_KINDS } from '../types';
import type { PillarFeatureDef, RollerFeatureDef, SpikeFeatureDef, TerrainFeatureDef, WallFeatureDef } from '../types';

function parseBase(o: Record<string, unknown>, path: string) {
  const base = {
    id: strOf(o, 'id', path),
    name: strOf(o, 'name', path),
    sub: strOf(o, 'sub', path),
    icon: strOf(o, 'icon', path),
    color: intOf(o, 'color', path),
    unlockThreat: intOf(o, 'unlockThreat', path),
    firstAt: numOf(o, 'firstAt', path),
    interval: numOf(o, 'interval', path),
    intervalStep: numOf(o, 'intervalStep', path),
    intervalMin: numOf(o, 'intervalMin', path),
    count: intOf(o, 'count', path),
    countStep: numOf(o, 'countStep', path),
    countMax: intOf(o, 'countMax', path),
    radius: numOf(o, 'radius', path),
    radiusStep: numOf(o, 'radiusStep', path),
    radiusMax: numOf(o, 'radiusMax', path),
  };
  if (base.color > 0xffffff) fail(`${path}.color`, '必须是 0x000000 - 0xffffff');
  if (base.firstAt <= 0) fail(`${path}.firstAt`, '必须大于 0');
  if (base.interval <= 0) fail(`${path}.interval`, '必须大于 0');
  if (base.intervalStep < 0) fail(`${path}.intervalStep`, '不能为负');
  if (base.intervalMin <= 0) fail(`${path}.intervalMin`, '必须大于 0');
  if (base.intervalMin > base.interval) fail(`${path}.intervalMin`, '不能大于 interval');
  if (base.count <= 0) fail(`${path}.count`, '必须大于 0');
  if (base.countStep < 0) fail(`${path}.countStep`, '不能为负');
  if (base.countMax < base.count) fail(`${path}.countMax`, '必须不小于 count');
  if (base.radius <= 0) fail(`${path}.radius`, '必须大于 0');
  if (base.radiusStep < 0) fail(`${path}.radiusStep`, '不能为负');
  if (base.radiusMax < base.radius) fail(`${path}.radiusMax`, '必须不小于 radius');
  return base;
}

/** 随机地形数据校验：阻挡岩柱 / 滚石 / 地刺机关 */
export function parseTerrainFeatures(raw: unknown): TerrainFeatureDef[] {
  return listOf(raw, 'terrainFeatures', (item, path) => {
    const o = objOf(item, path);
    const kind = strOf(o, 'kind', path);
    if (!(TERRAIN_FEATURE_KINDS as readonly string[]).includes(kind)) {
      fail(`${path}.kind`, `必须是 ${TERRAIN_FEATURE_KINDS.join(' / ')} 之一`);
    }
    const base = parseBase(o, path);

    if (kind === 'pillar') {
      const def: PillarFeatureDef = {
        ...base,
        kind,
        duration: numOf(o, 'duration', path),
        durationStep: numOf(o, 'durationStep', path),
        durationMax: numOf(o, 'durationMax', path),
        maxActive: intOf(o, 'maxActive', path),
        maxActiveStep: intOf(o, 'maxActiveStep', path),
        maxActiveMax: intOf(o, 'maxActiveMax', path),
        spawnMin: numOf(o, 'spawnMin', path),
        spawnMax: numOf(o, 'spawnMax', path),
      };
      if (def.duration <= 0) fail(`${path}.duration`, '必须大于 0');
      if (def.durationStep < 0) fail(`${path}.durationStep`, '不能为负');
      if (def.durationMax < def.duration) fail(`${path}.durationMax`, '必须不小于 duration');
      if (def.maxActive <= 0) fail(`${path}.maxActive`, '必须大于 0');
      if (def.maxActiveMax < def.maxActive) fail(`${path}.maxActiveMax`, '必须不小于 maxActive');
      if (def.spawnMin <= 0) fail(`${path}.spawnMin`, '必须大于 0');
      if (def.spawnMax < def.spawnMin) fail(`${path}.spawnMax`, '必须不小于 spawnMin');
      return def;
    }

    if (kind === 'wall') {
      const def: WallFeatureDef = {
        ...base,
        kind,
        length: numOf(o, 'length', path),
        lengthStep: numOf(o, 'lengthStep', path),
        lengthMax: numOf(o, 'lengthMax', path),
        speed: numOf(o, 'speed', path),
        speedStep: numOf(o, 'speedStep', path),
        speedMax: numOf(o, 'speedMax', path),
        duration: numOf(o, 'duration', path),
        durationStep: numOf(o, 'durationStep', path),
        durationMax: numOf(o, 'durationMax', path),
        maxActive: intOf(o, 'maxActive', path),
        maxActiveStep: intOf(o, 'maxActiveStep', path),
        maxActiveMax: intOf(o, 'maxActiveMax', path),
      };
      if (def.length <= 0) fail(`${path}.length`, '必须大于 0');
      if (def.lengthStep < 0) fail(`${path}.lengthStep`, '不能为负');
      if (def.lengthMax < def.length) fail(`${path}.lengthMax`, '必须不小于 length');
      if (def.speed <= 0) fail(`${path}.speed`, '必须大于 0');
      if (def.speedStep < 0) fail(`${path}.speedStep`, '不能为负');
      if (def.speedMax < def.speed) fail(`${path}.speedMax`, '必须不小于 speed');
      if (def.duration <= 0) fail(`${path}.duration`, '必须大于 0');
      if (def.durationStep < 0) fail(`${path}.durationStep`, '不能为负');
      if (def.durationMax < def.duration) fail(`${path}.durationMax`, '必须不小于 duration');
      if (def.maxActive <= 0) fail(`${path}.maxActive`, '必须大于 0');
      if (def.maxActiveMax < def.maxActive) fail(`${path}.maxActiveMax`, '必须不小于 maxActive');
      return def;
    }

    if (kind === 'roller') {
      const def: RollerFeatureDef = {
        ...base,
        kind,
        speed: numOf(o, 'speed', path),
        speedStep: numOf(o, 'speedStep', path),
        speedMax: numOf(o, 'speedMax', path),
        warn: numOf(o, 'warn', path),
        tickDmg: numOf(o, 'tickDmg', path),
        tickInterval: numOf(o, 'tickInterval', path),
      };
      if (def.speed <= 0) fail(`${path}.speed`, '必须大于 0');
      if (def.speedStep < 0) fail(`${path}.speedStep`, '不能为负');
      if (def.speedMax < def.speed) fail(`${path}.speedMax`, '必须不小于 speed');
      if (def.warn <= 0) fail(`${path}.warn`, '必须大于 0');
      if (def.tickDmg <= 0) fail(`${path}.tickDmg`, '必须大于 0');
      if (def.tickInterval <= 0) fail(`${path}.tickInterval`, '必须大于 0');
      return def;
    }

    const def: SpikeFeatureDef = {
      ...base,
      kind: 'spike',
      warn: numOf(o, 'warn', path),
      cycles: intOf(o, 'cycles', path),
      cycleActive: numOf(o, 'cycleActive', path),
      cycleActiveStep: numOf(o, 'cycleActiveStep', path),
      cycleActiveMax: numOf(o, 'cycleActiveMax', path),
      cycleIdle: numOf(o, 'cycleIdle', path),
      tickDmg: numOf(o, 'tickDmg', path),
      tickInterval: numOf(o, 'tickInterval', path),
    };
    if (def.warn <= 0) fail(`${path}.warn`, '必须大于 0');
    if (def.cycles <= 0) fail(`${path}.cycles`, '必须大于 0');
    if (def.cycleActive <= 0) fail(`${path}.cycleActive`, '必须大于 0');
    if (def.cycleActiveStep < 0) fail(`${path}.cycleActiveStep`, '不能为负');
    if (def.cycleActiveMax < def.cycleActive) fail(`${path}.cycleActiveMax`, '必须不小于 cycleActive');
    if (def.cycleIdle < 0) fail(`${path}.cycleIdle`, '不能为负');
    if (def.tickDmg <= 0) fail(`${path}.tickDmg`, '必须大于 0');
    if (def.tickInterval <= 0) fail(`${path}.tickInterval`, '必须大于 0');
    return def;
  });
}

export const TERRAIN_FEATURES: TerrainFeatureDef[] = parseTerrainFeatures(terrainFeaturesJson);
export const TERRAIN_FEATURE_BY_ID = new Map(TERRAIN_FEATURES.map((f) => [f.id, f]));
