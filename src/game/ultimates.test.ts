import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadMeta } from './meta';
import { executeDamage, highestHpIndex, sanctuaryRegen } from './rules';
import { ULT_CD_COST_BASE, ULT_UNLOCK_COST } from './constants';
import {
  ULTIMATE_MAX_CD_LEVEL,
  buyUltimate,
  loadUltimateChoice,
  saveUltimateChoice,
  ultimateCdCost,
  ultimateUnlocked,
  upgradeUltimateCd,
} from './ultimates';

/** 用内存表顶替 localStorage，覆盖解锁 / 降温 / 选择持久化 */
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string): string | null => store.get(k) ?? null,
      setItem: (k: string, v: string): void => void store.set(k, v),
      removeItem: (k: string): void => void store.delete(k),
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'localStorage');
});

describe('处决规则', () => {
  it('按目标最大生命的比例结算，至少 1 点', () => {
    expect(executeDamage(1000, 0.35)).toBe(350);
    expect(executeDamage(2400, 0.35)).toBe(840);
    expect(executeDamage(2, 0.35)).toBe(1);
    expect(executeDamage(100, 0)).toBe(1);
  });

  it('处决锁定当前生命最高的敌人，跳过已死亡目标', () => {
    expect(highestHpIndex([10, 600, 300])).toBe(1);
    expect(highestHpIndex([0, 0, 0])).toBe(-1);
    expect(highestHpIndex([])).toBe(-1);
  });

  it('圣愈每秒回复最大生命的 5%，至少 1 点', () => {
    expect(sanctuaryRegen(200)).toBe(10);
    expect(sanctuaryRegen(120)).toBe(6);
    expect(sanctuaryRegen(1)).toBe(1);
  });
});

describe('大招局外养成', () => {
  it('解锁 10000，首次降温 2500', () => {
    expect(ULT_UNLOCK_COST).toBe(10000);
    expect(ULT_CD_COST_BASE).toBe(2500);
    expect(ultimateCdCost(0)).toBe(2500);
    const meta = loadMeta();
    meta.wallet = ULT_UNLOCK_COST;
    expect(buyUltimate(meta, 'rush')).not.toBeNull();
    expect(meta.wallet).toBe(0);
    expect(ultimateUnlocked(meta, 'rush')).toBe(true);
  });

  it('余额不足不能解锁，未解锁不能强化', () => {
    const meta = loadMeta();
    meta.wallet = 4999;
    expect(buyUltimate(meta, 'smite')).toBeNull();
    expect(upgradeUltimateCd(meta, 'smite')).toBeNull();
    expect(meta.wallet).toBe(4999);
    expect(ultimateUnlocked(meta, 'smite')).toBe(false);
  });

  it('冷却满级后不再扣钱', () => {
    const meta = loadMeta();
    meta.wallet = 999999;
    meta.ultimateUnlocks.push('ironwall');
    meta.ultimateCdLevels.ironwall = ULTIMATE_MAX_CD_LEVEL;
    expect(upgradeUltimateCd(meta, 'ironwall')).toBeNull();
    expect(meta.ultimateCdLevels.ironwall).toBe(ULTIMATE_MAX_CD_LEVEL);
  });

  it('选择持久化，非法值回退为 null', () => {
    saveUltimateChoice('smite');
    expect(loadUltimateChoice()).toBe('smite');
    store.set('bulletswarm.ultimate.v1', 'nope');
    expect(loadUltimateChoice()).toBeNull();
    saveUltimateChoice(null);
    expect(loadUltimateChoice()).toBeNull();
  });
});
