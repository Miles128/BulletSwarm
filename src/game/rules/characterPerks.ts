/**
 * 角色专属机制的纯逻辑规则：不依赖 Phaser 与运行时实体类，
 * 计时、索敌、角度分布、连锁跳跃、密集落点与特技弹体步进都在此计算并单测。
 */
import type { CharacterPerk } from '../types';

/** 机制基础伤害的时间成长周期（秒）：每过 90 秒机制基础伤害 +100% */
export const PERK_TIME_SCALE_SEC = 90;

/** 连锁 / 爆炸 / 弹体索敌共用的最小目标视图 */
export interface PerkTarget {
  x: number;
  y: number;
  hp: number;
  kind?: string;
}

/** 专属机制计时状态：cd 归零后进入就绪，由运行时确认有合法目标才真正触发 */
export interface PerkClock {
  cd: number;
  /** 辅助节流计时：用于击杀爆炸的最小间隔，防止一帧清屏触发数十次爆炸 */
  guardCd: number;
}

export function createPerkClock(perk: CharacterPerk | undefined): PerkClock {
  if (!perk) return { cd: 0, guardCd: 0 };
  const interval = perk.kind === 'emberBlast' ? 0 : perk.interval;
  // 首次触发比常规周期提前 65%，让玩家开局几秒内就能体验到角色机制
  return { cd: interval * 0.35, guardCd: 0 };
}

/** 原地推进计时器（每帧调用，不分配新对象） */
export function tickPerkClock(clock: PerkClock, dt: number): void {
  clock.cd = Math.max(0, clock.cd - dt);
  clock.guardCd = Math.max(0, clock.guardCd - dt);
}

/** 机制基础伤害的时间成长倍率 */
export function perkDamageScale(elapsed: number): number {
  return 1 + Math.max(0, elapsed) / PERK_TIME_SCALE_SEC;
}

/** 扇形发射角度：以 centerAngle 为中轴向两侧对称展开 spread 弧度；单发时正对中心角 */
export function fanAngles(centerAngle: number, count: number, spread: number): number[] {
  if (count <= 1) return [centerAngle];
  const out: number[] = [];
  const start = centerAngle - spread * 0.5;
  const step = spread / (count - 1);
  for (let i = 0; i < count; i++) out.push(start + i * step);
  return out;
}

/** 环形放射角度：count 枚均匀铺满圆周，带一个起始偏角 */
export function ringAngles(count: number, offset = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(offset + (i * Math.PI * 2) / Math.max(1, count));
  return out;
}

/** 圆与圆相交判定（弹体 / AOE 通用） */
export function circleOverlap(ax: number, ay: number, ar: number, bx: number, by: number, br: number): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
}

/** 在 seekRange 内找距离原点最近的存活敌人索引，找不到返回 -1 */
export function nearestTargetIndex<T extends PerkTarget>(
  list: readonly T[],
  x: number,
  y: number,
  seekRange: number,
  exclude?: ReadonlySet<T>
): number {
  let best = -1;
  let bestD2 = seekRange * seekRange;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.hp <= 0 || (exclude && exclude.has(e))) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  return best;
}

/** 选最强目标：首领 > 精英 > 普通怪，同级比剩余生命，再相同比离玩家近（用于炮手重炮） */
export function strongestTargetIndex<T extends PerkTarget>(
  list: readonly T[],
  x: number,
  y: number,
  seekRange: number
): number {
  let best = -1;
  let bestScore = -Infinity;
  const range2 = seekRange * seekRange;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.hp <= 0) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 > range2) continue;
    const tier = e.kind === 'boss' ? 1e9 : e.kind === 'elite' ? 1e6 : 0;
    const score = tier + e.hp - Math.sqrt(d2) * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/**
 * 连锁闪电目标序列：从起点敌人起跳，每次在 range 内找未访问过的最近存活敌人，
 * 返回的目标数组长度不超过 bounces（含起点）。不修改输入列表。
 */
export function chainTargetList<T extends PerkTarget>(
  list: readonly T[],
  start: T | undefined,
  bounces: number,
  range: number
): T[] {
  const out: T[] = [];
  if (!start || start.hp <= 0 || bounces <= 0) return out;
  const visited = new Set<T>();
  let cur: T = start;
  out.push(cur);
  visited.add(cur);
  while (out.length < bounces) {
    const nextIdx = nearestTargetIndex(list, cur.x, cur.y, range, visited);
    if (nextIdx < 0) break;
    cur = list[nextIdx];
    out.push(cur);
    visited.add(cur);
  }
  return out;
}

/**
 * 空袭 / 范围机制的落点规划：优先在 seekRange 内的敌人位置中取点，点与点尽量保持 minGap 间距；
 * 敌人不足或太挤时退回玩家周边环形点，保证 count 个落点都能放出。
 */
export function strikePoints<T extends PerkTarget>(
  list: readonly T[],
  cx: number,
  cy: number,
  seekRange: number,
  count: number,
  minGap: number,
  rand: () => number = Math.random
): Array<{ x: number; y: number }> {
  const candidates: Array<{ x: number; y: number }> = [];
  const r2 = seekRange * seekRange;
  for (const e of list) {
    if (e.hp <= 0) continue;
    const dx = e.x - cx;
    const dy = e.y - cy;
    if (dx * dx + dy * dy <= r2) candidates.push({ x: e.x, y: e.y });
  }
  // 打乱候选顺序，避免每次都砸数组里排前面的同几只怪
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }
  const picked: Array<{ x: number; y: number }> = [];
  for (const pt of candidates) {
    if (picked.length >= count) break;
    const ok = picked.every((q) => Math.hypot(q.x - pt.x, q.y - pt.y) >= minGap);
    if (ok) picked.push(pt);
  }
  // 兜底：间距约束放不下时用均分圆周补齐
  const ring = ringAngles(Math.max(1, count - picked.length), rand() * Math.PI * 2);
  for (const a of ring) {
    if (picked.length >= count) break;
    const d = Math.max(60, seekRange * 0.45);
    picked.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d });
  }
  return picked.slice(0, count);
}

/** 特技弹体步进输入与结果（纯数据） */
export interface PerkProjMotion {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 剩余寿命秒数 */
  life: number;
  /** 发射时的角度：回旋镖判断返程后把速度重置为高速追击 */
  angle: number;
  speed: number;
  boomerang: boolean;
  flyTime: number;
  /** 是否已经折返 */
  returning: boolean;
}

/**
 * 原地推进一枚角色特技弹体：
 * 普通弹直线飞行到寿命耗尽；回旋镖飞出 flyTime 秒后折返追击玩家，回到玩家 28px 内即寿命归零回收。
 * 返回值表示本帧是否刚从「去程」切入「折返」（调用方可据此清空命中记录，让回程再中一次）。
 */
export function stepPerkProj(p: PerkProjMotion, dt: number, player: { x: number; y: number }): boolean {
  p.life -= dt;
  let justReturned = false;
  if (p.boomerang && !p.returning && p.life <= 0) {
    p.returning = true;
    // 折返段给足返程时间，寿命转为兜底上限 4 秒
    p.life = 4;
    justReturned = true;
  }
  if (p.boomerang && p.returning) {
    const dx = player.x - p.x;
    const dy = player.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 28) {
      p.life = 0;
      return justReturned;
    }
    const sp = p.speed * 1.3;
    p.vx = (dx / d) * sp;
    p.vy = (dy / d) * sp;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  return justReturned;
}

/** 击杀余烬爆炸判定：内置节流冷却就绪且随机数命中概率才触发 */
export function shouldTriggerEmber(chance: number, guardCd: number, roll: number): boolean {
  return guardCd <= 0 && roll < chance;
}
