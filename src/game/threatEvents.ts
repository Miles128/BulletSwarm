import {
  BOSS_TERRAIN_DMG_PER_BOSS,
  BOSS_TERRAIN_SIZE_PER_BOSS,
  SPECIAL_FLAME_SPIN,
  SPECIAL_LIGHTNING_EXTRA_WAVE_THREAT,
  TERRAIN_THREAT_COUNT,
  TERRAIN_THREAT_DMG,
  TERRAIN_THREAT_DMG_MAX,
  TERRAIN_THREAT_SIZE,
} from './constants';
import type { EventKindId } from './rules';
import type { LightningDef, ThreatEventDef } from './types';

/** 事件卡持续时间：地火 / 火墙 / 毒雾 / 滚石只覆盖预警，落雷与陨石雨要覆盖全部波次 */
export function specialEventAlertSeconds(def: ThreatEventDef, threat = 0): number {
  if (def.pattern === 'lightning') {
    return def.params.warn + (specialLightningWaves(def, threat) - 1) * def.params.interval;
  }
  if (def.pattern === 'meteor_rain') {
    return def.params.warn + (def.params.waves - 1) * def.params.waveGap;
  }
  return def.params.warn;
}

/** 落雷波次：威胁达到阈值后每轮多一波 */
export function specialLightningWaves(def: LightningDef, threat: number): number {
  return def.params.waves + (threat >= SPECIAL_LIGHTNING_EXTRA_WAVE_THREAT ? 1 : 0);
}

/** 地形事件尺寸倍率：从解锁等级起，每多 1 级威胁，长度 / 半径 +5% */
export function terrainSizeMul(threat: number, unlockThreat: number): number {
  return 1 + Math.max(0, threat - unlockThreat) * TERRAIN_THREAT_SIZE;
}

/** 地形事件数量倍率：从解锁等级起，每多 1 级威胁，数量 +5% */
export function terrainCountMul(threat: number, unlockThreat: number): number {
  return 1 + Math.max(0, threat - unlockThreat) * TERRAIN_THREAT_COUNT;
}

/** Boss 地形大招的尺寸 / 数量倍率：第 1 只 1 倍，每多 1 只 +5% */
export function bossTerrainScaleMul(bossNo: number): number {
  return 1 + Math.max(0, bossNo - 1) * BOSS_TERRAIN_SIZE_PER_BOSS;
}

/** Boss 地形大招的伤害倍率：每多 1 只 +10% */
export function bossTerrainDamageMul(bossNo: number): number {
  return 1 + Math.max(0, bossNo - 1) * BOSS_TERRAIN_DMG_PER_BOSS;
}

/** 以小数部分为进位概率取整：4.25 → 25% 取 5，75% 取 4 */
export function stochasticRound(value: number, rand: () => number = Math.random): number {
  const whole = Math.floor(value);
  return whole + (rand() < value - whole ? 1 : 0);
}

/** 地形事件数量：基础数量按威胁成长后以期望值随机取整 */
export function terrainEventCount(
  base: number,
  threat: number,
  unlockThreat: number,
  rand: () => number = Math.random
): number {
  return Math.max(0, stochasticRound(base * terrainCountMul(threat, unlockThreat), rand));
}

/**
 * 均分圆周时让相邻弦长不小于 gap 所需的最小半径。
 * 用于取消落点上限：半径由「点数 + 间距」反推，数量越多环越大，间距不缩水。
 */
export function ringRadius(count: number, gap: number): number {
  const n = Math.max(2, count);
  return gap / (2 * Math.sin(Math.PI / n));
}

/**
 * 地火喷口转向：激活期间以固定方向匀速转满 180° 后熄灭。
 * dir 取 ±1（整次事件统一顺时针或逆时针），超出 duration 按转满处理。
 */
export function flameRotateAngle(
  base: number,
  dir: number,
  activeElapsed: number,
  duration: number
): number {
  const t = duration > 0 ? Math.max(0, Math.min(1, activeElapsed / duration)) : 1;
  return base + dir * SPECIAL_FLAME_SPIN * t;
}

/** 毒雾扩张半径：progress 从 0 到 1 时由起始半径线性增长到最大半径 */
export function poisonRadius(start: number, max: number, progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return start + (max - start) * t;
}

/** 当前威胁等级已解锁的特殊事件 */
export function specialEventPool(threat: number, defs: readonly ThreatEventDef[]): ThreatEventDef[] {
  return defs.filter((d) => d.unlockThreat <= threat);
}

/** 同池抽取结果：普通事件或地形事件 */
export type EventCandidate =
  | { type: 'normal'; kind: EventKindId }
  | { type: 'special'; def: ThreatEventDef };

/**
 * 普通事件与地形事件共用一个池子，每个条目概率完全相同。
 * 地形和非地形内部不再分层、不再按权重倾斜。
 */
export function pickEventCandidate(
  normalPool: readonly EventKindId[],
  specialPool: readonly ThreatEventDef[],
  rand: () => number = Math.random
): EventCandidate | null {
  const total = normalPool.length + specialPool.length;
  if (total <= 0) return null;
  const idx = Math.min(total - 1, Math.floor(Math.max(0, rand()) * total));
  if (idx < normalPool.length) return { type: 'normal', kind: normalPool[idx] };
  return { type: 'special', def: specialPool[idx - normalPool.length] };
}

/** 地形伤害的威胁倍率：每级 +5%，最高 +50% */
export function terrainDamageMul(threat: number): number {
  return 1 + Math.min(TERRAIN_THREAT_DMG_MAX, Math.max(0, threat) * TERRAIN_THREAT_DMG);
}

/** 点到线段的距离；线段零长度时退化为点到点 */
export function pointSegmentDistance(
  px: number,
  py: number,
  sx: number,
  sy: number,
  ex: number,
  ey: number
): number {
  const dx = ex - sx;
  const dy = ey - sy;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - sx) * dx + (py - sy) * dy) / len2));
  return Math.hypot(px - (sx + dx * t), py - (sy + dy * t));
}

/** 火柱命中：玩家中心到「喷口 → 火柱末端」这条线段的距离不超过半宽 */
export function flameHit(
  px: number,
  py: number,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number
): boolean {
  const ex = x + Math.cos(angle) * length;
  const ey = y + Math.sin(angle) * length;
  return pointSegmentDistance(px, py, x, y, ex, ey) <= width * 0.5;
}

/** 多落点事件的落点间距：以自身伤害半径 R 为单位，在 1R~3R 之间随机 */
export function spreadGap(radius: number, rand: () => number = Math.random): number {
  return Math.max(0, radius) * (1 + rand() * 2);
}

export interface SpreadMarksOptions {
  /** 场地中心，通常是玩家位置 */
  cx: number;
  cy: number;
  /** 落点数量 */
  count: number;
  /** 每对落点的最小中心距，每判定一对抽一次（要固定间距就返回常量） */
  gap: () => number;
  minDist: number;
  maxDist: number;
  /** 未给 angles 时，首个落点的方位角，其余按扇区均分 */
  baseAngle?: number;
  /** 直接指定每个落点的方位角（例如地雷的均分 + 抖动） */
  angles?: readonly number[];
  rand?: () => number;
  /** 首个落点固定在场地中心，用于「脚下必定有一处」的设计 */
  pinned?: boolean;
}

/**
 * 多落点事件的错开摆放：count 个落点各占一个方位，半径落在 [minDist, maxDist] 内，
 * 每对落点的中心距不小于 gap() 抽出的值；放不下时退回「离已放置落点最远」的候选，
 * 保证不会全挤在同一片。
 */
export function spreadMarks(opts: SpreadMarksOptions): Array<{ x: number; y: number }> {
  const marks: Array<{ x: number; y: number }> = [];
  if (opts.count <= 0) return marks;
  const rand = opts.rand ?? Math.random;
  const lo = Math.max(0, Math.min(opts.minDist, opts.maxDist));
  const hi = Math.max(lo, opts.maxDist);
  const start = opts.pinned ? 1 : 0;
  const moving = opts.count - start;
  if (opts.pinned) marks.push({ x: opts.cx, y: opts.cy });
  // 环上均匀铺开所需的半径按间距期望估算，作为随机候选都不可行时的兜底
  const avg = (opts.gap() + opts.gap()) * 0.5;
  const ringR = moving > 1 ? avg / (2 * Math.sin(Math.PI / moving)) : avg;
  const fallback = Math.min(hi, Math.max(lo, opts.pinned ? Math.max(ringR, avg) : ringR));
  const step = (Math.PI * 2) / opts.count;
  for (let i = start; i < opts.count; i++) {
    const a = opts.angles?.[i] ?? (opts.baseAngle ?? 0) + i * step;
    // 每对落点的间距独立抽样，保持「随机错开」而不是一律等距
    const needs = marks.map(() => opts.gap());
    const candidates: number[] = [];
    for (let k = 0; k < 6; k++) candidates.push(lo + rand() * (hi - lo));
    candidates.push(fallback);
    let bestD = fallback;
    let bestGap = -Infinity;
    for (const d of candidates) {
      const x = opts.cx + Math.cos(a) * d;
      const y = opts.cy + Math.sin(a) * d;
      let gap = Infinity;
      for (let j = 0; j < marks.length; j++) {
        gap = Math.min(gap, Math.hypot(x - marks[j].x, y - marks[j].y) - needs[j]);
      }
      // 已放置落点为空时 gap 为 Infinity，首个候选直接入选
      if (gap >= 0) {
        bestD = d;
        break;
      }
      if (gap > bestGap) {
        bestGap = gap;
        bestD = d;
      }
    }
    marks.push({ x: opts.cx + Math.cos(a) * bestD, y: opts.cy + Math.sin(a) * bestD });
  }
  return marks;
}

export interface ScatterMarksOptions {
  cx: number;
  cy: number;
  count: number;
  /** 距中心的最小 / 最大半径，共同定义一个圆环带 */
  minR: number;
  maxR: number;
  /** 两落点之间希望保持的距离；放不下时取「离已有点最远」的候选 */
  gap: number | (() => number);
  /** 首个落点是否固定在中心（雷圈 / 毒雾的贴身点） */
  pinned?: boolean;
  rand?: () => number;
  /** 每个新点的候选数量，越多越容易满足间距 */
  tries?: number;
}

/**
 * 圆环带内随机撒点：角度与半径都随机，不打等分圆周的格子。
 * 每个新点在候选里优先选满足间距的，都不满足时取离已有点最远的那个。
 */
export function scatterMarks(opts: ScatterMarksOptions): Array<{ x: number; y: number }> {
  const rand = opts.rand ?? Math.random;
  const gapOf = typeof opts.gap === 'function' ? opts.gap : () => opts.gap as number;
  const marks: Array<{ x: number; y: number }> = [];
  if (opts.count <= 0) return marks;
  const lo = Math.max(0, Math.min(opts.minR, opts.maxR));
  const hi = Math.max(lo, opts.maxR);
  if (opts.pinned) marks.push({ x: opts.cx, y: opts.cy });
  const tries = Math.max(1, opts.tries ?? 24);
  while (marks.length < opts.count) {
    let best = { x: opts.cx, y: opts.cy };
    let bestGap = -Infinity;
    for (let k = 0; k < tries; k++) {
      const a = rand() * Math.PI * 2;
      const r = lo + rand() * (hi - lo);
      const x = opts.cx + Math.cos(a) * r;
      const y = opts.cy + Math.sin(a) * r;
      let minD = Infinity;
      for (const m of marks) minD = Math.min(minD, Math.hypot(x - m.x, y - m.y));
      // 已有点为空时 minD 为 Infinity，直接采用
      if (minD >= gapOf()) {
        best = { x, y };
        break;
      }
      if (minD > bestGap) {
        bestGap = minD;
        best = { x, y };
      }
    }
    marks.push(best);
  }
  return marks;
}
