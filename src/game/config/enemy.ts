import { BASE_SPEED } from '../constants';
import { ENEMY_KINDS, AFFIX_IDS, THREAT_EVENT_PATTERNS } from '../types';
import type {
  AffixDef,
  AffixId,
  BoulderParams,
  BulwarkConfig,
  ChargeConfig,
  EnemyDef,
  EnemyKindId,
  FlameAuraConfig,
  FlameVentParams,
  HuntConfig,
  LavaWallParams,
  LightningParams,
  LobConfig,
  MeteorRainParams,
  PoisonFogParams,
  PounceConfig,
  RangedConfig,
  ThreatEventDef,
  ZapConfig,
} from '../types';
import { fail, intOf, listOf, numOf, objOf, strOf } from '../dataUtils';

function isEnemyKind(v: unknown): v is EnemyKindId {
  return typeof v === 'string' && (ENEMY_KINDS as readonly string[]).includes(v);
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

/** 裂空跃蛛：蓄力短于冷却、扑击倍率大于 1、瞬移距离必须为正 */
export function parsePounce(raw: unknown, path: string): PounceConfig {
  const o = objOf(raw, path);
  const cfg: PounceConfig = {
    cd: numOf(o, 'cd', path),
    windup: numOf(o, 'windup', path),
    range: numOf(o, 'range', path),
    distance: numOf(o, 'distance', path),
    duration: numOf(o, 'duration', path),
    speedMul: numOf(o, 'speedMul', path),
    recover: numOf(o, 'recover', path),
  };
  if (cfg.cd <= 0) fail(`${path}.cd`, '必须大于 0');
  if (cfg.windup <= 0 || cfg.windup >= cfg.cd) fail(`${path}.windup`, '必须大于 0 且小于 cd');
  if (cfg.range <= 0) fail(`${path}.range`, '必须大于 0');
  if (cfg.distance <= 0) fail(`${path}.distance`, '必须大于 0');
  if (cfg.duration <= 0) fail(`${path}.duration`, '必须大于 0');
  if (cfg.speedMul <= 1) fail(`${path}.speedMul`, '必须大于 1');
  if (cfg.recover < 0) fail(`${path}.recover`, '不能为负数');
  return cfg;
}

/** 雷电兽：保持距离区间与雷击射程必须自洽 */
export function parseZap(raw: unknown, path: string): ZapConfig {
  const o = objOf(raw, path);
  const cfg: ZapConfig = {
    keepMin: numOf(o, 'keepMin', path),
    keepMax: numOf(o, 'keepMax', path),
    range: numOf(o, 'range', path),
    warn: numOf(o, 'warn', path),
    cd: numOf(o, 'cd', path),
  };
  if (cfg.keepMin < 0 || cfg.keepMax <= cfg.keepMin) fail(`${path}.keepMax`, '必须大于 keepMin');
  // 保持距离的上限必须落在雷击射程内，否则它会停在射程外永远不出手
  if (cfg.range < cfg.keepMax) fail(`${path}.range`, '必须不小于 keepMax');
  if (cfg.range <= 0) fail(`${path}.range`, '必须大于 0');
  if (cfg.warn <= 0 || cfg.warn >= cfg.cd) fail(`${path}.warn`, '必须大于 0 且小于 cd');
  if (cfg.cd <= 0) fail(`${path}.cd`, '必须大于 0');
  return cfg;
}

/** 盾牌兽：冲锋倍率大于 1，撞伤与硬直不能为负 */
export function parseBulwark(raw: unknown, path: string): BulwarkConfig {
  const o = objOf(raw, path);
  const cfg: BulwarkConfig = {
    cd: numOf(o, 'cd', path),
    range: numOf(o, 'range', path),
    duration: numOf(o, 'duration', path),
    speedMul: numOf(o, 'speedMul', path),
    turn: numOf(o, 'turn', path),
    chargeDmg: numOf(o, 'chargeDmg', path),
    recover: numOf(o, 'recover', path),
  };
  if (cfg.cd <= 0) fail(`${path}.cd`, '必须大于 0');
  if (cfg.range <= 0) fail(`${path}.range`, '必须大于 0');
  if (cfg.duration <= 0 || cfg.duration >= cfg.cd) fail(`${path}.duration`, '必须大于 0 且小于 cd');
  if (cfg.speedMul <= 1) fail(`${path}.speedMul`, '必须大于 1');
  if (cfg.turn <= 0) fail(`${path}.turn`, '必须大于 0');
  if (cfg.chargeDmg < 0) fail(`${path}.chargeDmg`, '不能为负数');
  if (cfg.recover < 0) fail(`${path}.recover`, '不能为负数');
  return cfg;
}

/** 追击兽：提速参数必须为正 */
export function parseHunt(raw: unknown, path: string): HuntConfig {
  const o = objOf(raw, path);
  const cfg: HuntConfig = {
    speedGain: numOf(o, 'speedGain', path),
    speedMax: numOf(o, 'speedMax', path),
  };
  if (cfg.speedGain <= 0) fail(`${path}.speedGain`, '必须大于 0');
  if (cfg.speedMax <= 0) fail(`${path}.speedMax`, '必须大于 0');
  return cfg;
}

/** 火焰兽：火环与熔渣的间隔、半径、上限都必须为正 */
export function parseFlameAura(raw: unknown, path: string): FlameAuraConfig {
  const o = objOf(raw, path);
  const cfg: FlameAuraConfig = {
    radius: numOf(o, 'radius', path),
    tickDmg: numOf(o, 'tickDmg', path),
    tickInterval: numOf(o, 'tickInterval', path),
    slagCd: numOf(o, 'slagCd', path),
    slagWarn: numOf(o, 'slagWarn', path),
    slagLife: numOf(o, 'slagLife', path),
    slagRadius: numOf(o, 'slagRadius', path),
    slagDmg: numOf(o, 'slagDmg', path),
    slagTickInterval: numOf(o, 'slagTickInterval', path),
    slagMax: intOf(o, 'slagMax', path),
    slagColor: numOf(o, 'slagColor', path),
  };
  if (cfg.radius <= 0) fail(`${path}.radius`, '必须大于 0');
  if (cfg.tickDmg < 0 || cfg.slagDmg < 0) fail(`${path}.tickDmg`, '不能为负数');
  if (cfg.tickInterval <= 0) fail(`${path}.tickInterval`, '必须大于 0');
  if (cfg.slagCd <= 0) fail(`${path}.slagCd`, '必须大于 0');
  if (cfg.slagWarn <= 0) fail(`${path}.slagWarn`, '必须大于 0');
  if (cfg.slagLife <= 0) fail(`${path}.slagLife`, '必须大于 0');
  if (cfg.slagRadius <= 0) fail(`${path}.slagRadius`, '必须大于 0');
  if (cfg.slagTickInterval <= 0) fail(`${path}.slagTickInterval`, '必须大于 0');
  if (cfg.slagMax <= 0) fail(`${path}.slagMax`, '必须大于 0');
  return cfg;
}

export function parseEnemies(raw: unknown): EnemyDef[] {
  return listOf(raw, 'enemies', (item, path) => {
    const o = objOf(item, path);
    const id = o.id;
    if (!isEnemyKind(id)) fail(`${path}.id`, `必须是 ${ENEMY_KINDS.join(' / ')} 之一`);
    const speedMul = numOf(o, 'speedMul', path);
    if (speedMul <= 0) fail(`${path}.speedMul`, '必须大于 0');
    const def: EnemyDef = {
      id,
      name: strOf(o, 'name', path),
      hp: numOf(o, 'hp', path),
      // 移速以基础玩家速度为基准，改 BASE_SPEED 时全怪同比缩放
      speed: Math.round(BASE_SPEED * speedMul * 10) / 10,
      dmg: numOf(o, 'dmg', path),
      radius: numOf(o, 'radius', path),
      xp: numOf(o, 'xp', path),
      coins: numOf(o, 'coins', path),
    };
    if (o.ranged !== undefined) def.ranged = parseRanged(o.ranged, `${path}.ranged`);
    if (o.charge !== undefined) def.charge = parseCharge(o.charge, `${path}.charge`);
    if (o.pounce !== undefined) def.pounce = parsePounce(o.pounce, `${path}.pounce`);
    if (o.zap !== undefined) def.zap = parseZap(o.zap, `${path}.zap`);
    if (o.bulwark !== undefined) def.bulwark = parseBulwark(o.bulwark, `${path}.bulwark`);
    if (o.hunt !== undefined) def.hunt = parseHunt(o.hunt, `${path}.hunt`);
    if (o.aura !== undefined) def.aura = parseFlameAura(o.aura, `${path}.aura`);
    if (o.minThreat !== undefined) def.minThreat = intOf(o, 'minThreat', path);
    if (o.maxOnScreen !== undefined) {
      const max = intOf(o, 'maxOnScreen', path);
      if (max <= 0) fail(`${path}.maxOnScreen`, '必须大于 0');
      def.maxOnScreen = max;
    }
    // 刷怪解锁时间与权重必须成对出现，避免只配一半导致权重静默变 0
    if ((o.unlockAt === undefined) !== (o.weight === undefined)) {
      fail(path, 'unlockAt 与 weight 必须同时配置');
    }
    if (o.unlockAt !== undefined) {
      def.unlockAt = intOf(o, 'unlockAt', path);
      def.weight = numOf(o, 'weight', path);
      if (def.weight <= 0) fail(`${path}.weight`, '必须大于 0');
    }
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

function validateFlameVent(p: FlameVentParams, path: string): void {
  if (p.count <= 0) fail(`${path}.params.count`, '必须大于 0');
  if (p.length <= 0 || p.width <= 0) fail(`${path}.params`, '火柱尺寸必须大于 0');
  if (p.warn <= 0 || p.duration <= 0) fail(`${path}.params`, '预警与持续时间必须大于 0');
  if (p.tickDmg <= 0 || p.tickInterval <= 0) {
    fail(`${path}.params`, '伤害与跳伤间隔必须大于 0');
  }
}

function validateLightning(p: LightningParams, path: string): void {
  if (p.waves <= 0 || p.count <= 0) fail(`${path}.params`, '波次与每波数量必须大于 0');
  if (p.radius <= 0) fail(`${path}.params.radius`, '必须大于 0');
  if (p.warn <= 0 || p.interval <= 0) fail(`${path}.params`, '预警与波次间隔必须大于 0');
  if (p.tickDmg <= 0) fail(`${path}.params.tickDmg`, '必须大于 0');
}

function validateLavaWall(p: LavaWallParams, path: string): void {
  if (p.length <= 0 || p.width <= 0) fail(`${path}.params`, '火墙尺寸必须大于 0');
  if (p.widthMax < p.width) fail(`${path}.params.widthMax`, '必须不小于初始宽度');
  if (p.warn <= 0 || p.duration <= 0) fail(`${path}.params`, '预警与持续时间必须大于 0');
  if (p.tickDmg <= 0 || p.tickInterval <= 0) {
    fail(`${path}.params`, '伤害与跳伤间隔必须大于 0');
  }
  if (p.drift < 0) fail(`${path}.params.drift`, '不能为负');
  if (p.count <= 0) fail(`${path}.params.count`, '必须大于 0');
}

function validatePoisonFog(p: PoisonFogParams, path: string): void {
  if (p.count <= 0) fail(`${path}.params.count`, '必须大于 0');
  if (p.radius <= 0) fail(`${path}.params.radius`, '必须大于 0');
  if (p.radiusMax < p.radius) fail(`${path}.params.radiusMax`, '必须不小于起始半径');
  if (p.warn <= 0 || p.duration <= 0) fail(`${path}.params`, '预警与持续时间必须大于 0');
  if (p.tickDmg <= 0 || p.tickInterval <= 0) {
    fail(`${path}.params`, '伤害与跳伤间隔必须大于 0');
  }
}

function validateBoulder(p: BoulderParams, path: string): void {
  if (p.count <= 0) fail(`${path}.params.count`, '必须大于 0');
  if (p.radius <= 0 || p.speed <= 0) fail(`${path}.params`, '尺寸与速度必须大于 0');
  if (p.warn <= 0) fail(`${path}.params.warn`, '必须大于 0');
  if (p.tickDmg <= 0 || p.tickInterval <= 0) {
    fail(`${path}.params`, '伤害与跳伤间隔必须大于 0');
  }
}

function validateMeteorRain(p: MeteorRainParams, path: string): void {
  if (p.waves <= 0 || p.count <= 0) fail(`${path}.params`, '波数与每波数量必须大于 0');
  if (p.radius <= 0) fail(`${path}.params.radius`, '必须大于 0');
  if (p.warn <= 0) fail(`${path}.params.warn`, '必须大于 0');
  if (p.waveGap < 0) fail(`${path}.params.waveGap`, '不能为负');
  if (p.tickDmg <= 0) fail(`${path}.params.tickDmg`, '必须大于 0');
}

export function parseThreatEvents(raw: unknown): ThreatEventDef[] {
  return listOf(raw, 'threatEvents', (item, path) => {
    const o = objOf(item, path);
    const pattern = strOf(o, 'pattern', path);
    if (!(THREAT_EVENT_PATTERNS as readonly string[]).includes(pattern)) {
      fail(`${path}.pattern`, `必须是 ${THREAT_EVENT_PATTERNS.join(' / ')} 之一`);
    }
    const base = {
      id: strOf(o, 'id', path),
      label: strOf(o, 'label', path),
      sub: strOf(o, 'sub', path),
      icon: strOf(o, 'icon', path),
      color: intOf(o, 'color', path),
      unlockThreat: intOf(o, 'unlockThreat', path),
      weight: numOf(o, 'weight', path),
      cooldown: numOf(o, 'cooldown', path),
    };
    if (base.weight <= 0) fail(`${path}.weight`, '必须大于 0');
    if (base.cooldown < 0) fail(`${path}.cooldown`, '不能为负');
    const p = objOf(o.params, `${path}.params`);

    if (pattern === 'flame_vent') {
      const params: FlameVentParams = {
        count: intOf(p, 'count', `${path}.params`),
        length: numOf(p, 'length', `${path}.params`),
        width: numOf(p, 'width', `${path}.params`),
        warn: numOf(p, 'warn', `${path}.params`),
        duration: numOf(p, 'duration', `${path}.params`),
        tickDmg: numOf(p, 'tickDmg', `${path}.params`),
        tickInterval: numOf(p, 'tickInterval', `${path}.params`),
      };
      validateFlameVent(params, path);
      return { ...base, pattern, params };
    }

    if (pattern === 'lightning') {
      const params: LightningParams = {
        waves: intOf(p, 'waves', `${path}.params`),
        count: intOf(p, 'count', `${path}.params`),
        radius: numOf(p, 'radius', `${path}.params`),
        warn: numOf(p, 'warn', `${path}.params`),
        interval: numOf(p, 'interval', `${path}.params`),
        tickDmg: numOf(p, 'tickDmg', `${path}.params`),
      };
      validateLightning(params, path);
      return { ...base, pattern, params };
    }

    if (pattern === 'lava_wall') {
      const params: LavaWallParams = {
        length: numOf(p, 'length', `${path}.params`),
        width: numOf(p, 'width', `${path}.params`),
        widthMax: numOf(p, 'widthMax', `${path}.params`),
        warn: numOf(p, 'warn', `${path}.params`),
        duration: numOf(p, 'duration', `${path}.params`),
        tickDmg: numOf(p, 'tickDmg', `${path}.params`),
        tickInterval: numOf(p, 'tickInterval', `${path}.params`),
        drift: numOf(p, 'drift', `${path}.params`),
        count: intOf(p, 'count', `${path}.params`),
      };
      validateLavaWall(params, path);
      return { ...base, pattern, params };
    }

    if (pattern === 'poison_fog') {
      const params: PoisonFogParams = {
        count: intOf(p, 'count', `${path}.params`),
        radius: numOf(p, 'radius', `${path}.params`),
        radiusMax: numOf(p, 'radiusMax', `${path}.params`),
        warn: numOf(p, 'warn', `${path}.params`),
        duration: numOf(p, 'duration', `${path}.params`),
        tickDmg: numOf(p, 'tickDmg', `${path}.params`),
        tickInterval: numOf(p, 'tickInterval', `${path}.params`),
      };
      validatePoisonFog(params, path);
      return { ...base, pattern, params };
    }

    if (pattern === 'boulder') {
      const params: BoulderParams = {
        count: intOf(p, 'count', `${path}.params`),
        radius: numOf(p, 'radius', `${path}.params`),
        speed: numOf(p, 'speed', `${path}.params`),
        warn: numOf(p, 'warn', `${path}.params`),
        tickDmg: numOf(p, 'tickDmg', `${path}.params`),
        tickInterval: numOf(p, 'tickInterval', `${path}.params`),
      };
      validateBoulder(params, path);
      return { ...base, pattern, params };
    }

    if (pattern === 'meteor_rain') {
      const params: MeteorRainParams = {
        waves: intOf(p, 'waves', `${path}.params`),
        count: intOf(p, 'count', `${path}.params`),
        radius: numOf(p, 'radius', `${path}.params`),
        warn: numOf(p, 'warn', `${path}.params`),
        waveGap: numOf(p, 'waveGap', `${path}.params`),
        tickDmg: numOf(p, 'tickDmg', `${path}.params`),
      };
      validateMeteorRain(params, path);
      return { ...base, pattern, params };
    }

    return fail(`${path}.pattern`, `未实现的形态 ${pattern}`);
  });
}
