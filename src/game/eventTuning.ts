import eventsJson from '../data/events.json';
import { fail, intOf, isObj, numOf, objOf, strOf } from './dataUtils';
import type { DataObj } from './dataUtils';
import type { EventBannerDef, EventKindId, EventTuning } from './types';

/**
 * 周期事件参数：数值与文案全部来自 events.json，
 * 本文件只做结构校验与类型收窄，规则层直接引用 EVENT_TUNING / EVENT_INFO。
 */

const EVENT_KINDS: readonly EventKindId[] = ['surround', 'treasure', 'elite', 'supply'];

function parseElite(o: DataObj, path: string): EventTuning['elite'] {
  const cfg = {
    base: intOf(o, 'base', path),
    max: intOf(o, 'max', path),
    perThreat: intOf(o, 'perThreat', path),
  };
  if (cfg.base <= 0) fail(`${path}.base`, '必须大于 0');
  if (cfg.max < cfg.base) fail(`${path}.max`, '必须不小于 base');
  if (cfg.perThreat <= 0) fail(`${path}.perThreat`, '必须大于 0');
  return cfg;
}

function parseSurround(o: DataObj, path: string): EventTuning['surround'] {
  const cfg = {
    chargerStartAt: numOf(o, 'chargerStartAt', path),
    chargerFullAt: numOf(o, 'chargerFullAt', path),
    chargerMaxRatio: numOf(o, 'chargerMaxRatio', path),
  };
  if (cfg.chargerStartAt < 0) fail(`${path}.chargerStartAt`, '不能为负');
  if (cfg.chargerFullAt <= cfg.chargerStartAt) fail(`${path}.chargerFullAt`, '必须大于 chargerStartAt');
  if (cfg.chargerMaxRatio < 0 || cfg.chargerMaxRatio > 1) {
    fail(`${path}.chargerMaxRatio`, '必须在 0 与 1 之间');
  }
  return cfg;
}

function parseGap(o: DataObj, path: string): EventTuning['gap'] {
  const cfg = {
    min: numOf(o, 'min', path),
    range: numOf(o, 'range', path),
    stepMin: numOf(o, 'stepMin', path),
    stepRange: numOf(o, 'stepRange', path),
    floorMin: numOf(o, 'floorMin', path),
    floorRange: numOf(o, 'floorRange', path),
  };
  if (cfg.min <= 0) fail(`${path}.min`, '必须大于 0');
  if (cfg.range < 0) fail(`${path}.range`, '不能为负');
  if (cfg.stepMin < 0) fail(`${path}.stepMin`, '不能为负');
  if (cfg.stepRange < 0) fail(`${path}.stepRange`, '不能为负');
  if (cfg.floorMin <= 0) fail(`${path}.floorMin`, '必须大于 0');
  if (cfg.floorRange < 0) fail(`${path}.floorRange`, '不能为负');
  if (cfg.floorMin > cfg.min) fail(`${path}.floorMin`, '不能大于 min');
  if (cfg.floorRange > cfg.range) fail(`${path}.floorRange`, '不能大于 range');
  return cfg;
}

export function parseEventTuning(raw: unknown): EventTuning {
  const o = objOf(raw, 'events');
  const gap = parseGap(objOf(o.gap, 'events.gap'), 'events.gap');
  const growth = objOf(o.growth, 'events.growth');
  const cfg: EventTuning = {
    warn: numOf(o, 'warn', 'events'),
    gap,
    countPeriod: numOf(growth, 'countPeriod', 'events.growth'),
    hpPeriod: numOf(growth, 'hpPeriod', 'events.growth'),
    dmgPeriod: numOf(growth, 'dmgPeriod', 'events.growth'),
    threatCount: numOf(growth, 'threatCount', 'events.growth'),
    elite: parseElite(objOf(o.elite, 'events.elite'), 'events.elite'),
    surround: parseSurround(objOf(o.surround, 'events.surround'), 'events.surround'),
  };
  if (cfg.warn <= 0) fail('events.warn', '必须大于 0');
  if (cfg.countPeriod <= 0 || cfg.hpPeriod <= 0 || cfg.dmgPeriod <= 0) {
    fail('events.growth', '成长周期必须大于 0');
  }
  if (cfg.threatCount < 0) fail('events.growth.threatCount', '不能为负');
  return cfg;
}

/** 横幅文案必须覆盖全部事件类型，缺一项直接启动报错 */
export function parseEventBanners(raw: unknown): Record<EventKindId, EventBannerDef> {
  const root = objOf(objOf(raw, 'events').banners, 'events.banners');
  const out = {} as Record<EventKindId, EventBannerDef>;
  for (const kind of EVENT_KINDS) {
    const item = root[kind];
    if (!isObj(item)) fail(`events.banners.${kind}`, '必须是对象');
    out[kind] = {
      title: strOf(item, 'title', `events.banners.${kind}`),
      sub: strOf(item, 'sub', `events.banners.${kind}`),
      color: intOf(item, 'color', `events.banners.${kind}`),
    };
    if (out[kind].color > 0xffffff) fail(`events.banners.${kind}.color`, '必须是 0x000000 - 0xffffff');
  }
  return out;
}

export const EVENT_TUNING: EventTuning = parseEventTuning(eventsJson);
export const EVENT_INFO: Readonly<Record<EventKindId, EventBannerDef>> = parseEventBanners(eventsJson);
