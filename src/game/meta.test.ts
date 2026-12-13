import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadMeta, recordRun } from './meta';
import { buyMetaUpgrade, metaLevel, metaUpgradeCost } from './metaUpgrades';
import { META_UPGRADE_BY_ID } from './config';
import type { RunResult } from './meta';

/** 用内存表顶替 localStorage，覆盖存档迁移、结算结转与购买逻辑 */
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

const KEY = 'bulletswarm.meta.v1';

const result = (coins: number): RunResult => ({
  time: 60,
  kills: 10,
  coins,
  maxCombo: 5,
  bossKills: 0,
  victory: false,
});

describe('元进度存档', () => {
  it('旧存档只有 coins 时迁移为累计金币，钱包从 0 开始', () => {
    store.set(KEY, JSON.stringify({ coins: 123, runs: 4, achievements: ['first_run'] }));
    const meta = loadMeta();
    expect(meta.lifetimeCoins).toBe(123);
    expect(meta.wallet).toBe(0);
    expect(meta.upgrades).toEqual({});
    expect(meta.runs).toBe(4);
  });

  it('结算：累计金币只增不减，钱包只收本局剩余金币的 50%', () => {
    const { meta, carry } = recordRun(result(101));
    expect(carry).toBe(50);
    expect(meta.lifetimeCoins).toBe(101);
    expect(meta.wallet).toBe(50);
    // 第二局继续累加，不会覆盖
    const second = recordRun(result(30));
    expect(second.carry).toBe(15);
    expect(second.meta.lifetimeCoins).toBe(131);
    expect(second.meta.wallet).toBe(65);
  });
});

describe('局外升级购买', () => {
  it('价格按 growth 逐级上涨，满级返回 0', () => {
    const def = META_UPGRADE_BY_ID.get('vitality');
    expect(def).toBeDefined();
    if (!def) return;
    expect(metaUpgradeCost(def, 0)).toBe(def.baseCost);
    expect(metaUpgradeCost(def, 1)).toBeGreaterThan(def.baseCost);
    expect(metaUpgradeCost(def, def.max)).toBe(0);
  });

  it('余额充足时扣钱升级，余额不足或满级不生效', () => {
    const vit = META_UPGRADE_BY_ID.get('vitality');
    expect(vit).toBeDefined();
    if (!vit) return;
    const meta = loadMeta();
    meta.wallet = vit.baseCost * 2;
    const bought = buyMetaUpgrade(meta, 'vitality');
    expect(bought).not.toBeNull();
    expect(metaLevel(meta, 'vitality')).toBe(1);
    expect(meta.wallet).toBe(vit.baseCost);

    meta.wallet = 0;
    expect(buyMetaUpgrade(meta, 'edge')).toBeNull();
    expect(metaLevel(meta, 'edge')).toBe(0);

    const undying = META_UPGRADE_BY_ID.get('undying');
    expect(undying).toBeDefined();
    if (!undying) return;
    meta.wallet = 30_000;
    expect(buyMetaUpgrade(meta, 'undying')).not.toBeNull();
    expect(buyMetaUpgrade(meta, 'undying')).not.toBeNull();
    expect(metaLevel(meta, 'undying')).toBe(undying.max);
    expect(buyMetaUpgrade(meta, 'undying')).toBeNull();
  });
});
