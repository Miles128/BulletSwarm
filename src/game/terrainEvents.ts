import { SPECIAL_LAVA_RING_MUL, SPECIAL_MARK_GAP_MUL, TERRAIN_LEAD_MAX } from './constants';
import type { BossHazard, EventMark } from './entities';
import type { ThreatEventDef } from './types';
import {
  bossTerrainDamageMul,
  bossTerrainScaleMul,
  ringRadius,
  scatterMarks,
  spreadMarks,
  stochasticRound,
  terrainCountMul,
  terrainDamageMul,
  terrainSizeMul,
} from './threatEvents';
import { sfx } from '../audio/sfx';

/** 地形事件的数值上下文：普通事件按威胁成长，Boss 大招按首领序号成长 */
export interface TerrainContext {
  sizeMul: number;
  countMul: number;
  dmgMul: number;
}

/** 地形波次：陨石雨到点后在玩家预判位置重新取点 */
export interface ThreatWave {
  t: number;
  def: ThreatEventDef;
  left: number;
  ctx: TerrainContext;
}

/** 地形事件运行时依赖：危险区 / 波次队列由敌人系统持有，这里只做注入 */
export interface TerrainEnv {
  hazards: BossHazard[];
  waves: ThreatWave[];
  playerPos: () => { x: number; y: number };
  /** 玩家当前速度（像素 / 秒）：地形落点按前摇时长预判提前量 */
  playerVel: () => { x: number; y: number };
  banner: (title: string, sub: string) => void;
  width: () => number;
  height: () => number;
}

/**
 * 前摇预判：以玩家当前速度推算前摇结束时的位置，落点铺在预判位置而不是当前位置，
 * 直冲会被预判吃到，必须在前摇里变向。提前量封顶，防止冲刺把落点甩出战场。
 */
export function predictedCenter(env: TerrainEnv, warn: number): { x: number; y: number } {
  const p = env.playerPos();
  const v = env.playerVel();
  const dx = v.x * warn;
  const dy = v.y * warn;
  const d = Math.hypot(dx, dy);
  if (d <= TERRAIN_LEAD_MAX || d <= 0) return { x: p.x + dx, y: p.y + dy };
  const k = TERRAIN_LEAD_MAX / d;
  return { x: p.x + dx * k, y: p.y + dy * k };
}

/** 特殊事件落点：全部以「前摇结束时的预判位置」为中心铺开，地火方向在预警时锁定 */
export function planSpecialMarks(env: TerrainEnv, def: ThreatEventDef, ctx: TerrainContext): EventMark[] {
  const p = predictedCenter(env, def.params.warn);
  const marks: EventMark[] = [];
  const short = Math.min(env.width(), env.height());
  if (def.pattern === 'flame_vent') {
    const sizeMul = ctx.sizeMul;
    const n = scaledCount(def.params.count, ctx.countMul);
    const len = def.params.length * sizeMul;
    // 环形带内随机撒点：距玩家 0.5L ~ 2.1L，点与点间距不小于半个火柱长度。
    // 内圈收到半个火柱长度，火柱根部贴近玩家、火身扫过玩家站位，站桩不再能白躲
    const pts = scatterMarks({
      cx: p.x,
      cy: p.y,
      count: n,
      minR: len * 0.5,
      maxR: len * 2.1,
      gap: len * 0.5,
    });
    // 所有喷口统一顺时针或统一逆时针偏折，避免互相交叉
    const spin = Math.random() < 0.5 ? -1 : 1;
    for (const pt of pts) {
      // 初始朝向玩家，再叠加 0~45° 的随机偏折
      const toPlayer = Math.atan2(p.y - pt.y, p.x - pt.x);
      const deflect = spin * Math.random() * (Math.PI / 4);
      marks.push({ x: pt.x, y: pt.y, angle: toPlayer + deflect, dir: spin });
    }
  } else if (def.pattern === 'lava_wall') {
    // 火墙：多段短墙散开在玩家周围，每段朝向切线方向，形成断裂的包围圈
    const sizeMul = ctx.sizeMul;
    const n = scaledCount(def.params.count, ctx.countMul);
    const baseA = Math.random() * Math.PI * 2;
    const gap = def.params.length * sizeMul * SPECIAL_MARK_GAP_MUL;
    // 半径由墙长与段数反推后再收 33%：火墙圈贴到玩家近身，必须主动破圈
    const ringR = ringRadius(n, gap) * SPECIAL_LAVA_RING_MUL;
    const pts = spreadMarks({
      cx: p.x,
      cy: p.y,
      count: n,
      gap: () => gap,
      minDist: ringR,
      maxDist: ringR * 1.3,
      baseAngle: baseA,
    });
    for (const pt of pts) {
      const a = Math.atan2(pt.y - p.y, pt.x - p.x);
      marks.push({ x: pt.x, y: pt.y, angle: a + Math.PI * 0.5 });
    }
  } else if (def.pattern === 'poison_fog') {
    // 毒雾：围绕玩家撒下数个雾区，覆盖度随时间威胁略微提高
    const sizeMul = ctx.sizeMul;
    const n = scaledCount(def.params.count, ctx.countMul);
    const radius = def.params.radius * sizeMul;
    // 以玩家为中心 5R 内随机撒点，雾区之间保持 2R 间距
    const pts = scatterMarks({
      cx: p.x,
      cy: p.y,
      count: n,
      minR: 0,
      maxR: radius * 5,
      gap: radius * 2,
      pinned: true,
    });
    for (const pt of pts) marks.push({ x: pt.x, y: pt.y });
  } else if (def.pattern === 'boulder') {
    // 滚石：从屏幕外切入，落点绕玩家错开，形成覆盖带而不是同一个点
    const sizeMul = ctx.sizeMul;
    const n = scaledCount(def.params.count, ctx.countMul);
    const spawnDist = short * 0.5 + 20;
    // 以玩家为中心 5R 内随机撒点，瞄准点之间保持 2R 间距
    const aims = scatterMarks({
      cx: p.x,
      cy: p.y,
      count: n,
      minR: 0,
      maxR: def.params.radius * sizeMul * 5,
      gap: def.params.radius * sizeMul * 2,
    });
    for (const pt of aims) {
      // 每颗瞄准玩家周边不同偏移点，单纯侧移躲不掉整片滚石带
      const from = Math.atan2(pt.y - p.y, pt.x - p.x) + Math.PI;
      const sx = pt.x + Math.cos(from) * spawnDist;
      const sy = pt.y + Math.sin(from) * spawnDist;
      marks.push({ x: sx, y: sy, angle: Math.atan2(pt.y - sy, pt.x - sx) });
    }
  }
  return marks;
}

/** 地形落点数量：基础数量按上下文倍率缩放，小数部分作为进位概率 */
export function scaledCount(base: number, countMul: number): number {
  return Math.max(0, stochasticRound(base * countMul));
}

/** 普通地形事件的数值上下文：随跨局威胁等级成长 */
export function terrainCtx(threat: number, def: ThreatEventDef): TerrainContext {
  return {
    sizeMul: terrainSizeMul(threat, def.unlockThreat),
    countMul: terrainCountMul(threat, def.unlockThreat),
    dmgMul: terrainDamageMul(threat),
  };
}

/** Boss 地形大招的数值上下文：随首领序号成长，不吃威胁等级；ease 为低威胁降压系数 */
export function bossTerrainCtx(bossNo: number, ease = 1): TerrainContext {
  const mul = bossTerrainScaleMul(bossNo);
  return {
    sizeMul: mul,
    countMul: mul,
    dmgMul: bossTerrainDamageMul(bossNo) * Math.max(0, ease),
  };
}

/** 威胁特殊事件真正生效：把落点转成地面危险区 */
export function triggerSpecial(
  env: TerrainEnv,
  def: ThreatEventDef,
  marks: EventMark[],
  ctx: TerrainContext,
  announce = true
): void {
  const dmgMul = ctx.dmgMul;
  // 地形长度 / 半径使用与落点规划相同的上下文倍率
  const sizeMul = ctx.sizeMul;
  if (def.pattern === 'flame_vent') {
    const length = def.params.length * sizeMul;
    const width = def.params.width * sizeMul;
    for (const m of marks) {
      env.hazards.push({
        kind: 'flame',
        x: m.x,
        y: m.y,
        angle: m.angle ?? 0,
        baseAngle: m.angle ?? 0,
        dir: m.dir ?? 1,
        length,
        width,
        t: def.params.warn + def.params.duration,
        delay: def.params.warn,
        duration: def.params.duration,
        dmg: Math.max(1, Math.round(def.params.tickDmg * dmgMul)),
        radius: width * 0.5,
        color: def.color,
        tickT: 0,
        tickInterval: def.params.tickInterval,
      });
    }
  } else if (def.pattern === 'meteor_rain') {
    // 每波以玩家前摇结束时的预判位置重新取点
    env.waves.push({ t: 0, def, left: def.params.waves, ctx });
  } else if (def.pattern === 'lava_wall') {
    // 每段短墙各自漂移，方向随机，散开后覆盖更多走位路线
    const len = def.params.length * sizeMul;
    const width = def.params.width * sizeMul;
    const widthMax = def.params.widthMax * sizeMul;
    for (const m of marks) {
      const angle = m.angle ?? 0;
      env.hazards.push({
        kind: 'lava',
        // 落点记录的是墙段中心，危险区几何从起点向前延伸
        x: m.x - Math.cos(angle) * len * 0.5,
        y: m.y - Math.sin(angle) * len * 0.5,
        angle,
        length: len,
        width,
        widthStart: width,
        widthMax,
        t: def.params.warn + def.params.duration,
        delay: def.params.warn,
        duration: def.params.duration,
        dmg: Math.max(1, Math.round(def.params.tickDmg * dmgMul)),
        radius: width * 0.5,
        color: def.color,
        tickT: 0,
        tickInterval: def.params.tickInterval,
        drift: def.params.drift * (Math.random() < 0.5 ? -1 : 1),
      });
    }
  } else if (def.pattern === 'poison_fog') {
    const radius = def.params.radius * sizeMul;
    const radiusMax = def.params.radiusMax * sizeMul;
    for (const m of marks) {
      env.hazards.push({
        kind: 'poison',
        x: m.x,
        y: m.y,
        t: def.params.warn + def.params.duration,
        delay: def.params.warn,
        duration: def.params.duration,
        dmg: Math.max(1, Math.round(def.params.tickDmg * dmgMul)),
        radius,
        radiusStart: radius,
        radiusMax,
        color: def.color,
        tickT: 0,
        tickInterval: def.params.tickInterval,
      });
    }
  } else if (def.pattern === 'boulder') {
    // 出场点在屏幕外，滚动距离要够它横穿到另一侧，留出完整预警时间
    const spawnDist = Math.min(env.width(), env.height()) * 0.5 + 20;
    const travel = (spawnDist * 2 + 240) / def.params.speed;
    const radius = def.params.radius * sizeMul;
    for (const m of marks) {
      const angle = m.angle ?? 0;
      env.hazards.push({
        kind: 'boulder',
        x: m.x,
        y: m.y,
        t: def.params.warn + travel,
        delay: def.params.warn,
        radius,
        dmg: Math.max(1, Math.round(def.params.tickDmg * dmgMul)),
        color: def.color,
        vx: Math.cos(angle) * def.params.speed,
        vy: Math.sin(angle) * def.params.speed,
        warnT: def.params.warn,
        spin: Math.random() * Math.PI * 2,
        tickT: 0,
        tickInterval: def.params.tickInterval,
      });
    }
  }
  if (announce) env.banner(def.label, def.sub);
  sfx.play('event');
}

/** 推进地形波次：陨石雨每波都在玩家预判位置重新取点 */
export function updateThreatWaves(env: TerrainEnv, dt: number): void {
  for (let i = env.waves.length - 1; i >= 0; i--) {
    const w = env.waves[i];
    w.t -= dt;
    if (w.t > 0) continue;
    if (w.def.pattern === 'meteor_rain') spawnMeteorRainWave(env, w.def, w.ctx);
    w.left -= 1;
    if (w.left <= 0) env.waves.splice(i, 1);
    else w.t += terrainWaveGap(w.def);
  }
}

/** 地形波次间隔：目前只有陨石雨的 waveGap */
export function terrainWaveGap(def: ThreatEventDef): number {
  if (def.pattern === 'meteor_rain') return def.params.waveGap;
  return 0;
}

/** 单波陨石雨：以玩家前摇结束时的预判位置取点，落点之间留出 2R 间距 */
export function spawnMeteorRainWave(env: TerrainEnv, def: ThreatEventDef, ctx: TerrainContext): void {
  if (def.pattern !== 'meteor_rain') return;
  const p = predictedCenter(env, def.params.warn);
  const radius = def.params.radius * ctx.sizeMul;
  const count = scaledCount(def.params.count, ctx.countMul);
  const dmg = Math.max(1, Math.round(def.params.tickDmg * ctx.dmgMul));
  const pts = scatterMarks({
    cx: p.x,
    cy: p.y,
    count,
    minR: 0,
    maxR: radius * 6,
    gap: radius * 2,
    pinned: true,
  });
  for (const pt of pts) {
    env.hazards.push({
      x: pt.x,
      y: pt.y,
      t: def.params.warn,
      delay: def.params.warn,
      radius,
      dmg,
      color: def.color,
      meteor: true,
    });
  }
}

