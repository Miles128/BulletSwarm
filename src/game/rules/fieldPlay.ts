import {
  BEACON_DECAY_PER_SEC,
  BEACON_FILL_PER_SEC,
  HUNT_DURATION,
  SUPPLY_BOX_CHEST_CHANCE,
  SUPPLY_LOOT_WEIGHTS,
} from '../constants';
import type { PickupKind } from '../drops';

/** 场地互动计时器：分别控制信标、火药桶批、补给箱与限时追猎的出场间隔 */
export interface FieldTimers {
  beaconIn: number;
  barrelIn: number;
  boxIn: number;
  huntIn: number;
}

export function createFieldTimers(first: { beacon: number; barrel: number; box: number; hunt: number }): FieldTimers {
  return { beaconIn: first.beacon, barrelIn: first.barrel, boxIn: first.box, huntIn: first.hunt };
}

/** 区间内随机间隔（秒） */
export function nextGap(min: number, max: number, rand: () => number = Math.random): number {
  return min + rand() * Math.max(0, max - min);
}

/** 环形带内随机取一点（距中心 [minR, maxR]） */
export function ringSpot(
  cx: number,
  cy: number,
  minR: number,
  maxR: number,
  rand: () => number = Math.random
): { x: number; y: number } {
  const a = rand() * Math.PI * 2;
  const r = minR + rand() * Math.max(0, maxR - minR);
  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/**
 * 能量信标充能进度（0–100）：玩家在圈内按速率增长、在圈外缓慢衰减，夹紧在 [0, 100]。
 * 纯函数返回新进度值。
 */
export function stepBeaconProgress(progress: number, inside: boolean, dt: number): number {
  const delta = (inside ? BEACON_FILL_PER_SEC : -BEACON_DECAY_PER_SEC) * dt;
  return Math.max(0, Math.min(100, progress + delta));
}

/** 追击逃跑 AI：让追猎信使与玩家保持约 300–380 像素距离环绕游走，既会拉开距离又不会跑出视野 */
export function stepFleePosition(
  pos: { x: number; y: number },
  player: { x: number; y: number },
  speed: number,
  orbitDir: number,
  dt: number
): { x: number; y: number } {
  const dx = pos.x - player.x;
  const dy = pos.y - player.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = dx / d;
  const ny = dy / d;
  // 切线方向决定环绕走位
  const tx = -ny * orbitDir;
  const ty = nx * orbitDir;
  let mx: number;
  let my: number;
  if (d < 300) {
    // 太近：径向逃跑为主、带一点切线偏转，避免直线被预判包抄
    mx = nx * 0.85 + tx * 0.5;
    my = ny * 0.85 + ty * 0.5;
  } else if (d > 380) {
    // 太远：切线为主，轻微向玩家靠回，保证始终留在屏幕附近
    mx = tx * 0.9 - nx * 0.35;
    my = ty * 0.9 - ny * 0.35;
  } else {
    mx = tx;
    my = ty;
  }
  const len = Math.hypot(mx, my) || 1;
  return { x: pos.x + (mx / len) * speed * dt, y: pos.y + (my / len) * speed * dt };
}

/** 追猎剩余秒数显示：向上取整，最低 0 */
export function huntSecondsLeft(t: number): number {
  return Math.max(0, Math.ceil(Math.min(HUNT_DURATION, t)));
}

/** 补给箱主奖励：1 个金币袋必掉，另按整数权重给宝石 45% / 回血包 35% / 抽卡券 20%；独立 11% 附赠抽奖宝箱 */
export function rollSupplyLoot(roll: () => number = Math.random, chestRoll: () => number = Math.random): PickupKind[] {
  const r = roll() * 100;
  const second: PickupKind =
    r < SUPPLY_LOOT_WEIGHTS.gem ? 'gem' : r < SUPPLY_LOOT_WEIGHTS.gem + SUPPLY_LOOT_WEIGHTS.heal ? 'heal' : 'draw';
  return chestRoll() < SUPPLY_BOX_CHEST_CHANCE ? ['coins', second, 'chest'] : ['coins', second];
}

/** 火药桶基础爆炸伤害：随局内分钟线性成长 */
export function barrelDamage(baseDmg: number, perMinDmg: number, elapsedSec: number): number {
  return Math.round(baseDmg + (Math.max(0, elapsedSec) / 60) * perMinDmg);
}
