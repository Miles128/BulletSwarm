import type { EvolutionEffects, WeaponDef, WeaponLevel } from '../types';

/** 按连乘叠加的增益字段 */
const MUL_KEYS = [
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
] as const;

/** 按加法叠加的增益字段 */
const ADD_KEYS = [
  'countAdd',
  'pierceAdd',
  'jumpsAdd',
  'arcAdd',
  'slowAdd',
  'chainKillAdd',
  'burstAdd',
  'echoAdd',
  'secondHitAdd',
  'chainDetAdd',
  'chargeMaxAdd',
  'chargeInstant',
  'retargetAdd',
  'pierceAll',
  'forkAdd',
  'chainNoFalloff',
  'homing',
  'echoExtraAdd',
  'collapseAdd',
  'vulnAdd',
] as const;

/** 把多级升级 / 进化效果累积成一份等效增益（乘区连乘、加区求和） */
export function accumulateEffects(list: readonly EvolutionEffects[]): EvolutionEffects {
  const acc: EvolutionEffects = {};
  for (const e of list) {
    for (const k of MUL_KEYS) if (e[k] !== undefined) acc[k] = (acc[k] ?? 1) * e[k];
    for (const k of ADD_KEYS) if (e[k] !== undefined) acc[k] = (acc[k] ?? 0) + e[k];
  }
  return acc;
}

/** 按各升级轨已投入的等级数解析出武器当前生效数值（只在升级时调用，避免每帧分配） */
export function resolveWeapon(def: WeaponDef, trackLv: readonly number[], evo?: EvolutionEffects): WeaponLevel {
  const picked: EvolutionEffects[] = [];
  def.tracks.forEach((track, i) => picked.push(...track.levels.slice(0, trackLv[i] ?? 0)));
  if (evo) picked.push(evo);
  // 没有任何升级效果时直接返回基础数值，避免无意义的对象拷贝
  return mergeEvolution(def.base, picked.length > 0 ? accumulateEffects(picked) : undefined);
}

/** 三条升级轨合计已投入的等级数（进化门槛按总和判定） */
export function trackLevelSum(trackLv: readonly number[]): number {
  let n = 0;
  for (const lv of trackLv) n += lv ?? 0;
  return n;
}

/** 把武器基础数值与一份增益合并成实际生效的等级数据 */
export function mergeEvolution(base: WeaponLevel, evo?: EvolutionEffects): WeaponLevel {
  if (!evo) return base;
  return {
    ...base,
    dmg: base.dmg * (evo.dmgMul ?? 1),
    cd: base.cd * (evo.cdMul ?? 1),
    range: base.range * (evo.rangeMul ?? 1),
    aoe: base.aoe !== undefined ? base.aoe * (evo.aoeMul ?? 1) : base.aoe,
    speed: base.speed !== undefined ? base.speed * (evo.speedMul ?? 1) : base.speed,
    count: base.count !== undefined ? base.count + (evo.countAdd ?? 0) : base.count,
    pierce: base.pierce !== undefined ? base.pierce + (evo.pierceAdd ?? 0) : evo.pierceAdd,
    spread: base.spread !== undefined ? base.spread * (evo.spreadMul ?? 1) : base.spread,
    jumps: base.jumps !== undefined ? base.jumps + (evo.jumpsAdd ?? 0) : evo.jumpsAdd,
    arc: base.arc !== undefined ? base.arc * (evo.arcMul ?? 1) + (evo.arcAdd ?? 0) : evo.arcAdd,
    width: base.width !== undefined ? base.width * (evo.widthMul ?? 1) : base.width,
    slow: base.slow !== undefined ? Math.min(0.9, base.slow + (evo.slowAdd ?? 0)) : base.slow,
    fuse: base.fuse !== undefined ? base.fuse * (evo.fuseMul ?? 1) : base.fuse,
    chainKill: evo.chainKillAdd,
    // 末端爆裂：每级半径 +15%（60 → 69 → 79 → 91），与纯 AOE 卡牌的单级上限一致
    burst: evo.burstAdd ? 60 * 1.15 ** (evo.burstAdd - 1) : undefined,
    echo: evo.echoAdd,
    secondHit: evo.secondHitAdd,
    catchCd: evo.catchCdMul,
    chainDet: evo.chainDetAdd !== undefined ? 1 + evo.chainDetAdd : undefined,
    chargeMax: evo.chargeMaxAdd,
    chargeInstant: evo.chargeInstant ? true : undefined,
    retarget: evo.retargetAdd,
    pierceAll: evo.pierceAll ? true : undefined,
    spinMul: evo.spinMul,
    fork: evo.forkAdd,
    chainNoFalloff: evo.chainNoFalloff ? true : undefined,
    homing: evo.homing ? true : undefined,
    echoExtra: evo.echoExtraAdd,
    firstHitMul: evo.firstHitMul,
    // 绞肉漩涡：牵引速度与结束坍缩伤害；持续 / 结算间隔沿用基础值
    pull: base.pull !== undefined ? base.pull * (evo.pullMul ?? 1) : base.pull,
    collapse: evo.collapseAdd,
    // 破城重弩：破甲比例在基础值上累加，持续时间沿用基础值
    vuln: base.vuln !== undefined ? base.vuln + (evo.vulnAdd ?? 0) : evo.vulnAdd,
    vulnDur: base.vulnDur ?? evo.vulnDur,
  };
}

/**
 * 分叉闪电选靶：先铺第一轮（本轮连锁没碰过的敌人），不足 count 时按顺序用备用池补足，
 * 每道分叉落在不同目标上；备用池也耗尽时只返回实际能打到的数量，不再复制链尾。
 */
export function forkTargets<T>(preferred: readonly T[], spare: readonly T[], count: number): T[] {
  const out: T[] = [];
  for (const list of [preferred, spare]) {
    for (const t of list) {
      if (out.length >= count) return out;
      out.push(t);
    }
  }
  return out;
}
