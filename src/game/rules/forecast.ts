import {
  BOSS_ENDLESS_INTERVAL,
  BOSS_TIMES,
  ELITE_COINS,
  ELITE_DROP_RATE,
  ELITE_DROP_WEIGHTS,
  ELITE_SLOT_COST,
  TREASURE_DROP_WEIGHTS,
} from '../constants';
import { ENEMY_BY_ID, THREAT_EVENTS } from '../config';
import { coinPouchValue, dropChanceMul } from '../drops';
import { EVENT_TUNING } from '../eventTuning';
import type { EventKindId } from '../types';
import {
  eliteEventCount,
  eliteInterval,
  enemyCountTable,
  eventPool,
  eventScaling,
  firstEventAt,
  spawnRate,
  surroundChargerRatio,
  surroundCount,
} from './spawn';

/** 预估积分的步长（秒）：足够细地贴合刷怪权重与事件价值随时间的缓慢变化 */
const FORECAST_STEP = 5;
/** 首领出场到被击杀的保守延迟（秒）：用于估算掉落金币实际入账的时间 */
const BOSS_KILL_DELAY = 30;

/** 单次常规刷怪的期望金币：按当前刷怪权重、占格与精英时间表折算 */
function regularCoinRate(t: number, lv: number): number {
  const table = enemyCountTable(t, lv);
  let totalW = 0;
  for (const row of table) totalW += row.w;
  if (totalW <= 0) return 0;
  let avgSlot = 0;
  let avgCoins = 0;
  for (const row of table) {
    const p = row.w / totalW;
    const def = ENEMY_BY_ID.get(row.id);
    if (!def) continue;
    avgSlot += p * Math.max(1, def.slotCost ?? 1);
    avgCoins += p * def.coins;
  }
  if (avgSlot <= 0) return 0;
  const rate = spawnRate(t, lv);
  const eliteRate = 1 / eliteInterval(t, lv);
  // 精英不在配额循环里扣 1 步，只扣 ELITE_SLOT_COST - 1 步；常规刷怪按平均占格折算
  const regularBudget = Math.max(0, rate - eliteRate * (ELITE_SLOT_COST - 1));
  return (regularBudget / avgSlot) * avgCoins + eliteRate * ELITE_COINS;
}

/** 普通事件单次触发的期望金币：宝箱虫、多精英、合围的直掉金币与金币袋 */
function normalEventCoins(kind: EventKindId, t: number, lv: number, rateMul: number): number {
  if (kind === 'treasure') {
    const n = Math.min(6, Math.round(2 * eventScaling(t).countMul));
    const direct = ENEMY_BY_ID.get('treasure')?.coins ?? 0;
    const pouch = coinPouchValue('treasure', t);
    const per = direct + rateMul * 2 * (TREASURE_DROP_WEIGHTS.coin / 100) * pouch;
    return n * per;
  }
  if (kind === 'elite') {
    const n = eliteEventCount(t, lv);
    const pouch = coinPouchValue('elite', t);
    const per = ELITE_COINS + rateMul * ELITE_DROP_RATE * (ELITE_DROP_WEIGHTS.coin / 100) * pouch;
    return n * per;
  }
  if (kind === 'surround') {
    const n = surroundCount(t, lv);
    const chargerRatio = surroundChargerRatio(t);
    const runner = ENEMY_BY_ID.get('runner')?.coins ?? 0;
    const charger = ENEMY_BY_ID.get('charger')?.coins ?? 0;
    return n * (runner * (1 - chargerRatio) + charger * chargerRatio);
  }
  return 0;
}

/** 单条普通事件在等概率事件池里的期望金币（特殊地形事件占池但不掉金币） */
function eventCoinPerTrigger(t: number, lv: number): number {
  const normal = eventPool(t);
  const specials = THREAT_EVENTS.filter((e) => e.unlockThreat <= lv).length;
  const total = normal.length + specials;
  if (total <= 0) return 0;
  const rateMul = dropChanceMul(lv);
  let sum = 0;
  for (const kind of normal) sum += normalEventCoins(kind, t, lv, rateMul);
  return sum / total;
}

/** 该时间点的瞬时金币获取速率（金币/秒，不含首领掉落） */
function coinRateAt(t: number, lv: number): number {
  let rate = regularCoinRate(t, lv);
  if (t >= firstEventAt(lv)) {
    const avgGap = EVENT_TUNING.gapMin + EVENT_TUNING.gapRange / 2;
    rate += eventCoinPerTrigger(t, lv) / avgGap;
  }
  return rate;
}

/** 已击杀首领的直掉金币与金币袋（3 / 6 / 9 分钟后每 3 分钟一只） */
function bossCoinIncome(elapsed: number): number {
  if (elapsed <= BOSS_TIMES[0] + BOSS_KILL_DELAY) return 0;
  const direct = ENEMY_BY_ID.get('boss')?.coins ?? 0;
  const last = BOSS_TIMES.length - 1;
  let total = 0;
  for (let i = 0; ; i++) {
    const spawnAt =
      i <= last ? BOSS_TIMES[i] : BOSS_TIMES[last] + (i - last) * BOSS_ENDLESS_INTERVAL;
    const killAt = spawnAt + BOSS_KILL_DELAY;
    if (killAt > elapsed) break;
    total += direct + coinPouchValue('boss', killAt);
  }
  return total;
}

/**
 * 预估一局到 elapsed 秒为止累计获得的金币（基础掉落口径，不含连杀 / 诅咒倍率，
 * 假设刷出的怪都能击杀）。包含常规刷怪、精英、3 / 6 / 9 分钟首领与普通周期事件。
 * 威胁等级 lv 会同步作用于刷怪速率、怪种解锁 / 权重与精英 / 事件数量。
 * 标准威胁 0 参考值：1 分钟约 67、3 分钟约 480、5 分钟约 1700、10 分钟约 5.2k。
 */
export function forecastCoins(elapsed: number, threat = 0): number {
  const end = Math.max(0, elapsed);
  const lv = Math.max(0, Math.floor(threat));
  let total = 0;
  for (let t = 0; t < end; t += FORECAST_STEP) {
    const dt = Math.min(FORECAST_STEP, end - t);
    total += coinRateAt(t + dt / 2, lv) * dt;
  }
  return total + bossCoinIncome(end);
}
