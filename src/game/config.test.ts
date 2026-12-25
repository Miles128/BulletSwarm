import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  AFFIXES,
  CHARACTERS,
  ENEMIES,
  EVOLUTIONS,
  META_UPGRADES,
  TERRAIN_FEATURES,
  THREAT_EVENTS,
  WEAPONS,
  parseAchievements,
  parseAffixes,
  parseEnemies,
  parseMetaUpgrades,
  parseRareCards,
  parseTerrainFeatures,
  parseThreatEvents,
  parseUpgrades,
  parseWeapons,
} from './config';
import { BASE_SPEED } from './constants';
import { mergeEvolution } from './rules';
import type { WeaponLevel } from './types';

describe('数据配置', () => {
  it('角色：金币与威胁双门槛递增，属性偏差不超过 3 项', () => {
    const coins = CHARACTERS.map((c) => c.unlock);
    expect(coins).toEqual([...coins].sort((a, b) => a - b));
    const threats = CHARACTERS.map((c) => c.unlockThreat);
    expect(threats).toEqual([...threats].sort((a, b) => a - b));
    // 每个威胁等级只解锁一个角色
    expect(new Set(threats).size).toBe(threats.length);
    // 每个角色最多 3 个属性改变数字，避免同质化的堆数值角色
    const defaults = { hpMul: 1, speedMul: 1, dmgTakenMul: 1, dmgMul: 1, critAdd: 0, cdMul: 1, regen: 0 };
    for (const c of CHARACTERS) {
      const changed = (Object.keys(defaults) as (keyof typeof defaults)[]).filter((k) => c[k] !== defaults[k]);
      expect(changed.length, `${c.id} ${changed.join(',')}`).toBeLessThanOrEqual(3);
    }
    // 每个角色起手一把不同武器，避免同质化
    expect(new Set(CHARACTERS.map((c) => c.weapon)).size).toBe(CHARACTERS.length);
    // 起手武器必须是现役武器，且卡池解锁不晚于角色解锁
    for (const c of CHARACTERS) {
      const weapon = WEAPONS.find((w) => w.id === c.weapon);
      expect(weapon, c.id).toBeDefined();
      expect(weapon?.unlockThreat ?? 99, `${c.id} 起手武器解锁晚于角色`).toBeLessThanOrEqual(c.unlockThreat);
    }
  });

  it('局外升级的效果类型与价格合法', () => {
    const stats = META_UPGRADES.map((m) => m.stat);
    expect(new Set(stats).size).toBe(stats.length);
    for (const def of META_UPGRADES) {
      expect(def.max).toBeGreaterThan(0);
      expect(def.baseCost).toBeGreaterThan(0);
      expect(def.growth).toBeGreaterThanOrEqual(1);
    }
    expect(() =>
      parseMetaUpgrades([
        {
          id: 'x',
          name: 'x',
          icon: 'x',
          desc: 'x',
          max: 1,
          baseCost: 10,
          growth: 1,
          stat: 'unknown',
          value: 1,
        },
      ])
    ).toThrow(/metaUpgrades\[0\]\.stat/);
  });

  it('属性卡的 stat 必须是已实现的属性键', () => {
    const base = { id: 'x', name: 'x', desc: 'x', max: 1, value: 0.1 };
    expect(() => parseUpgrades([{ ...base, stat: 'luck' }])).toThrow(/upgrades\[0\]\.stat/);
    expect(() => parseUpgrades([{ ...base, stat: 'pierce' }])).not.toThrow();
  });

  it('稀有卡：叠层上限必须大于 0，效果至少一项', () => {
    const base = {
      id: 'x',
      name: 'x',
      icon: 'x',
      desc: 'x',
      unlockThreat: 0,
      maxStacks: 1,
      effect: { coinMul: 1.05 },
    };
    expect(parseRareCards([base])[0].maxStacks).toBe(1);
    expect(() => parseRareCards([{ ...base, maxStacks: 0 }])).toThrow(/rareCards\[0\]\.maxStacks/);
    expect(() => parseRareCards([{ ...base, effect: {} }])).toThrow(/rareCards\[0\]\.effect/);
  });

  it('成就口径在白名单内，superWeapon 必须绑定武器', () => {
    for (const a of ACHIEVEMENTS) {
      expect(a.goal).toBeGreaterThan(0);
      expect(a.reward).toBeGreaterThan(0);
      if (a.metric === 'superWeapon') expect(a.weaponId).toBeTruthy();
    }
    const base = {
      id: 'x',
      name: 'x',
      desc: 'x',
      icon: 'x',
      category: 'survival',
      tier: 'bronze',
      metric: 'runs',
      goal: 1,
      reward: 10,
    };
    expect(() => parseAchievements([{ ...base, metric: 'luck' }])).toThrow(/achievements\[0\]\.metric/);
    expect(() => parseAchievements([{ ...base, category: 'unknown' }])).toThrow(/achievements\[0\]\.category/);
    expect(() => parseAchievements([{ ...base, tier: 'myth' }])).toThrow(/achievements\[0\]\.tier/);
    // superWeapon 必须带 weaponId，其他口径不允许带
    expect(() => parseAchievements([{ ...base, metric: 'superWeapon' }])).toThrow(/achievements\[0\]\.weaponId/);
    expect(() => parseAchievements([{ ...base, weaponId: 'dagger' }])).toThrow(/achievements\[0\]\.weaponId/);
    expect(parseAchievements([base])).toHaveLength(1);
  });

  it('多级成就支持逐层口径，同口径目标必须递增', () => {
    const base = {
      id: 'x',
      name: 'x',
      desc: 'x',
      icon: 'x',
      category: 'survival',
      tier: 'bronze',
      metric: 'runs',
      goal: 10,
      reward: 10,
    };
    const levels = [
      { name: 'a', goal: 10, reward: 10 },
      { name: 'b', goal: 5, reward: 20, metric: 'wins' },
    ];
    expect(parseAchievements([{ ...base, levels }])[0].levels).toHaveLength(2);
    // 同口径目标不递增直接报错
    expect(() =>
      parseAchievements([
        {
          ...base,
          levels: [
            { name: 'a', goal: 10, reward: 10 },
            { name: 'b', goal: 10, reward: 20 },
          ],
        },
      ])
    ).toThrow(/achievements\[0\]\.levels\[1\]\.goal/);
    // 逐层口径同样要在白名单内
    expect(() =>
      parseAchievements([
        {
          ...base,
          levels: [
            { name: 'a', goal: 10, reward: 10 },
            { name: 'b', goal: 20, reward: 20, metric: 'luck' },
          ],
        },
      ])
    ).toThrow(/achievements\[0\]\.levels\[1\]\.metric/);
  });

  it('精英词缀只允许爆裂 / 分裂 / 迅捷，且参数必须自洽', () => {
    expect(AFFIXES.map((a) => a.id).sort()).toEqual(['blast', 'split', 'swift']);
    const base = {
      name: 'x',
      desc: 'x',
      color: 0xffffff,
      blastDelay: 0,
      blastRadius: 0,
      blastDmgMul: 0,
      splitCount: 0,
      splitHpMul: 0,
      speedMul: 1,
      dashCd: 0,
      dashWindup: 0,
      dashTime: 0,
      dashMul: 1,
    };
    expect(() => parseAffixes([{ ...base, id: 'freeze' }])).toThrow(/affixes\[0\]\.id/);
    expect(() => parseAffixes([{ ...base, id: 'blast' }])).toThrow(/affixes\[0\]\.blastDelay/);
    expect(() =>
      parseAffixes([{ ...base, id: 'swift', speedMul: 1.2, dashCd: 4, dashWindup: 4, dashTime: 0.4, dashMul: 2 }])
    ).toThrow(/affixes\[0\]\.dashWindup/);
  });

  it('随机地形配置只允许已实现形态且成长参数自洽', () => {
    expect(TERRAIN_FEATURES.map((f) => f.kind).sort()).toEqual(['pillar', 'roller', 'spike', 'wall']);
    const pillar = TERRAIN_FEATURES.find((f) => f.kind === 'pillar')!;
    const wall = TERRAIN_FEATURES.find((f) => f.kind === 'wall')!;
    const roller = TERRAIN_FEATURES.find((f) => f.kind === 'roller')!;
    const spike = TERRAIN_FEATURES.find((f) => f.kind === 'spike')!;
    expect(TERRAIN_FEATURES.find((f) => f.id === 'rock_pillar')?.unlockThreat).toBe(0);
    expect(TERRAIN_FEATURES.find((f) => f.id === 'slow_wall')?.unlockThreat).toBe(1);
    expect(TERRAIN_FEATURES.find((f) => f.id === 'rolling_boulder')?.unlockThreat).toBe(2);
    expect(TERRAIN_FEATURES.find((f) => f.id === 'spike_trap')?.unlockThreat).toBe(3);
    expect(() => parseTerrainFeatures([{ ...wall, speedMax: 0 }])).toThrow(/terrainFeatures\[0\]\.speedMax/);
    expect(() => parseTerrainFeatures([{ ...wall, lengthMax: 0 }])).toThrow(/terrainFeatures\[0\]\.lengthMax/);
    expect(() => parseTerrainFeatures([{ ...pillar, kind: 'lava' }])).toThrow(/terrainFeatures\[0\]\.kind/);
    expect(() => parseTerrainFeatures([{ ...pillar, intervalMin: 99 }])).toThrow(/terrainFeatures\[0\]\.intervalMin/);
    expect(() => parseTerrainFeatures([{ ...pillar, maxActiveMax: 0 }])).toThrow(/terrainFeatures\[0\]\.maxActiveMax/);
    expect(() => parseTerrainFeatures([{ ...roller, speedMax: 1 }])).toThrow(/terrainFeatures\[0\]\.speedMax/);
    expect(() => parseTerrainFeatures([{ ...spike, cycles: 0 }])).toThrow(/terrainFeatures\[0\]\.cycles/);
    expect(() => parseTerrainFeatures([{ ...spike, cycleActiveMax: 0 }])).toThrow(
      /terrainFeatures\[0\]\.cycleActiveMax/
    );
  });

  it('威胁事件只允许已实现的地形形态，地火 / 火墙参数自洽', () => {
    const vent = THREAT_EVENTS.find((e) => e.id === 'flame_vent');
    expect(vent?.pattern).toBe('flame_vent');
    const wall = THREAT_EVENTS.find((e) => e.id === 'lava_wall');
    expect(wall?.pattern).toBe('lava_wall');
    const fog = THREAT_EVENTS.find((e) => e.id === 'poison_fog');
    expect(fog?.pattern).toBe('poison_fog');
    const rock = THREAT_EVENTS.find((e) => e.id === 'boulder');
    expect(rock?.pattern).toBe('boulder');
    const base = {
      id: 'x',
      label: 'x',
      sub: 'x',
      icon: 'x',
      color: 0xffffff,
      unlockThreat: 2,
      weight: 1,
      cooldown: 10,
      pattern: 'flame_vent',
      params: {
        count: 5,
        length: 130,
        width: 40,
        warn: 1,
        duration: 2,
        tickDmg: 8,
        tickInterval: 0.5,
      },
    };
    const lava = {
      ...base,
      unlockThreat: 4,
      pattern: 'lava_wall',
      params: {
        length: 760,
        width: 64,
        widthMax: 120,
        warn: 1.2,
        duration: 3.5,
        tickDmg: 10,
        tickInterval: 0.5,
        drift: 70,
        count: 3,
      },
    };
    const poison = {
      ...base,
      unlockThreat: 5,
      pattern: 'poison_fog',
      params: {
        count: 3,
        radius: 80,
        warn: 1,
        duration: 4,
        tickDmg: 5,
        tickInterval: 0.5,
        radiusMax: 120,
      },
    };
    const boulder = {
      ...base,
      unlockThreat: 6,
      pattern: 'boulder',
      params: {
        count: 2,
        radius: 46,
        speed: 230,
        warn: 1.2,
        tickDmg: 16,
        tickInterval: 0.5,
      },
    };
    expect(() => parseThreatEvents([{ ...base, pattern: 'spike' }])).toThrow(/threatEvents\[0\]\.pattern/);
    expect(() => parseThreatEvents([{ ...base, params: { ...base.params, tickInterval: 0 } }])).toThrow(
      /threatEvents\[0\]\.params/
    );
    expect(() => parseThreatEvents([{ ...base, weight: 0 }])).toThrow(/threatEvents\[0\]\.weight/);
    expect(() => parseThreatEvents([{ ...lava, params: { ...lava.params, width: 0 } }])).toThrow(
      /threatEvents\[0\]\.params/
    );
    expect(() => parseThreatEvents([{ ...poison, params: { ...poison.params, radius: 0 } }])).toThrow(
      /threatEvents\[0\]\.params\.radius/
    );
    expect(() => parseThreatEvents([{ ...poison, params: { ...poison.params, radiusMax: 60 } }])).toThrow(
      /threatEvents\[0\]\.params\.radiusMax/
    );
    expect(() => parseThreatEvents([{ ...lava, params: { ...lava.params, drift: -1 } }])).toThrow(
      /threatEvents\[0\]\.params\.drift/
    );
    expect(() => parseThreatEvents([{ ...lava, params: { ...lava.params, widthMax: 40 } }])).toThrow(
      /threatEvents\[0\]\.params\.widthMax/
    );
    expect(() => parseThreatEvents([{ ...lava, params: { ...lava.params, count: 0 } }])).toThrow(
      /threatEvents\[0\]\.params\.count/
    );
    expect(() => parseThreatEvents([{ ...boulder, params: { ...boulder.params, speed: 0 } }])).toThrow(
      /threatEvents\[0\]\.params/
    );
    expect(() => parseThreatEvents([{ ...boulder, params: { ...boulder.params, warn: 0 } }])).toThrow(
      /threatEvents\[0\]\.params\.warn/
    );
  });

  it('武器基础数值缺少必填项或升级轨没有效果时报错并指出路径', () => {
    const weapon = { id: 'dagger', name: 'x', icon: 'x', tag: 'x', desc: 'x' };
    expect(() => parseWeapons([{ ...weapon, base: { cd: 1, range: 10 }, tracks: [] }])).toThrow(
      /weapons\[0\]\.base\.dmg/
    );
    expect(() =>
      parseWeapons([
        {
          ...weapon,
          base: { dmg: 1, cd: 1, range: 10 },
          tracks: [{ id: 'dmg', name: 'x', levels: [{ desc: 'x' }] }],
        },
      ])
    ).toThrow(/tracks\[0\]\.levels\[0\] 至少要有一个效果字段/);
  });

  it('非法敌人种类会被拒绝', () => {
    expect(() =>
      parseEnemies([{ id: 'ufo', name: 'x', hp: 1, speedMul: 1, dmg: 1, radius: 1, xp: 1, coins: 1 }])
    ).toThrow(/enemies\[0\]\.id/);
  });

  it('敌人移速由 speedMul × 基础玩家速度推导', () => {
    const base = { id: 'slime', name: 'x', hp: 1, dmg: 1, radius: 1, xp: 1, coins: 1 };
    const [slime] = parseEnemies([{ ...base, speedMul: 0.5 }]);
    expect(slime.speed).toBeCloseTo(BASE_SPEED * 0.5);
    expect(() => parseEnemies([{ ...base, speedMul: 0 }])).toThrow(/enemies\[0\]\.speedMul/);
  });

  it('冲锋怪蓄力不短于冷却时报错并指出路径', () => {
    expect(() =>
      parseEnemies([
        {
          id: 'charger',
          name: 'x',
          hp: 1,
          speedMul: 1,
          dmg: 1,
          radius: 1,
          xp: 1,
          coins: 1,
          charge: { cd: 2, windup: 2, duration: 0.5, speedMul: 2, minRange: 400 },
        },
      ])
    ).toThrow(/enemies\[0\]\.charge\.windup/);
  });

  it('远程怪参数倒置时报错并指出路径', () => {
    expect(() =>
      parseEnemies([
        {
          id: 'caster',
          name: 'x',
          hp: 1,
          speedMul: 1,
          dmg: 1,
          radius: 1,
          xp: 1,
          coins: 1,
          ranged: {
            keepMin: 300,
            keepMax: 200,
            fireRange: 400,
            cd: 3,
            windup: 0.5,
            projSpeed: 150,
            projDmg: 8,
            projRadius: 9,
            maxCasters: 8,
          },
        },
      ])
    ).toThrow(/enemies\[0\]\.ranged\.keepMax/);
  });

  it('投弹兽抛射参数必须自洽', () => {
    expect(() =>
      parseEnemies([
        {
          id: 'mortar',
          name: 'x',
          hp: 1,
          speedMul: 1,
          dmg: 1,
          radius: 1,
          xp: 1,
          coins: 1,
          ranged: {
            keepMin: 300,
            keepMax: 420,
            fireRange: 520,
            cd: 4.2,
            windup: 0.5,
            projSpeed: 320,
            projDmg: 14,
            projRadius: 9,
            maxCasters: 5,
            lob: { flight: 0.9, blastRadius: 85, lead: 1.4 },
          },
        },
      ])
    ).toThrow(/enemies\[0\]\.ranged\.lob\.lead/);
  });

  it('高威胁怪的专属参数非法时报错并指出路径', () => {
    const base = { name: 'x', hp: 1, speedMul: 1, dmg: 1, radius: 1, xp: 1, coins: 1 };
    // 保持距离上限落在雷击射程外，会停在射程里打不到的位置
    expect(() =>
      parseEnemies([
        {
          ...base,
          id: 'thunder',
          zap: { keepMin: 280, keepMax: 380, range: 300, warn: 0.6, cd: 2.6 },
        },
      ])
    ).toThrow(/enemies\[0\]\.zap\.range/);
    expect(() =>
      parseEnemies([
        {
          ...base,
          id: 'pouncer',
          pounce: {
            cd: 6.5,
            windup: 6.5,
            range: 520,
            distance: 160,
            duration: 0.3,
            speedMul: 2.6,
            recover: 0.8,
          },
        },
      ])
    ).toThrow(/enemies\[0\]\.pounce\.windup/);
    expect(() =>
      parseEnemies([
        {
          ...base,
          id: 'bulwark',
          bulwark: { cd: 2, range: 560, duration: 2, speedMul: 2.4, turn: 2.5, chargeDmg: 22, recover: 1.5 },
        },
      ])
    ).toThrow(/enemies\[0\]\.bulwark\.duration/);
    expect(() =>
      parseEnemies([
        {
          ...base,
          id: 'stalker',
          hunt: { speedGain: 0, speedMax: 0.42 },
        },
      ])
    ).toThrow(/enemies\[0\]\.hunt\.speedGain/);
    expect(() =>
      parseEnemies([
        {
          ...base,
          id: 'flame',
          aura: {
            radius: 52,
            tickDmg: 6,
            tickInterval: 0.5,
            slagCd: 0.7,
            slagWarn: 0.3,
            slagLife: 2.5,
            slagRadius: 36,
            slagDmg: 3,
            slagTickInterval: 0.5,
            slagMax: 0,
            slagColor: 16742973,
          },
        },
      ])
    ).toThrow(/enemies\[0\]\.aura\.slagMax/);
  });

  it('高威胁怪移速不低于玩家基础速度的 0.8 倍', () => {
    const gated = ENEMIES.filter((e) => (e.minThreat ?? 0) > 0);
    expect(gated.length).toBeGreaterThan(0);
    for (const def of gated) {
      expect(def.speed).toBeGreaterThanOrEqual(BASE_SPEED * 0.8);
    }
  });
});

describe('武器成长', () => {
  it('每把武器三条升级轨、每轨四级', () => {
    for (const weapon of WEAPONS) {
      const ids = weapon.tracks.map((t) => t.id);
      expect(ids, weapon.id).toHaveLength(3);
      expect(new Set(ids).size, weapon.id).toBe(3);
      for (const track of weapon.tracks) {
        expect(track.levels, `${weapon.id}.${track.id}`).toHaveLength(4);
      }
    }
  });

  it('每张升级卡只带 1~2 个效果数字', () => {
    for (const weapon of WEAPONS) {
      for (const track of weapon.tracks) {
        for (const lv of track.levels) {
          const label = `${weapon.id}.${track.id} ${lv.desc}`;
          const n = Object.keys(lv).filter((k) => k !== 'desc').length;
          expect(n, label).toBeGreaterThan(0);
          expect(n, label).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it('闪电进化同时开启逐跳不衰减与链尾分身', () => {
    const chain = EVOLUTIONS.find((e) => e.weaponId === 'chain');
    expect(chain?.effects.forkAdd).toBe(3);
    expect(chain?.effects.chainNoFalloff).toBe(1);
  });

  it('机关枪是 0.4 秒半自瞄速射，单发低伤且有满级进化', () => {
    const mg = WEAPONS.filter((w) => w.id === 'machinegun')[0];
    const dagger = WEAPONS.filter((w) => w.id === 'dagger')[0];
    expect(mg.base.cd).toBeCloseTo(0.4);
    // 半自瞄：前方 150° 扇区，每 4-8 发 1 发 360° 全向弹
    expect(mg.base.arc).toBe(150);
    expect(mg.base.omniEveryMin).toBe(4);
    expect(mg.base.omniEveryMax).toBe(8);
    // 低 DPS：基础秒伤明显低于飞刀
    expect(mg.base.dmg / mg.base.cd).toBeLessThan(dagger.base.dmg / dagger.base.cd);
    expect(EVOLUTIONS.some((e) => e.weaponId === 'machinegun')).toBe(true);
  });

  it('散射与导弹的进化分别落在伤害 / 散射角与速度上', () => {
    const spread = EVOLUTIONS.find((e) => e.weaponId === 'spread');
    const missile = EVOLUTIONS.find((e) => e.weaponId === 'missile');
    expect(spread?.effects.dmgMul).toBeCloseTo(1.5);
    expect(spread?.effects.spreadMul).toBeCloseTo(1.25);
    expect(missile?.effects.firstHitMul).toBeCloseTo(1.5);
    expect(missile?.effects.speedMul).toBeCloseTo(2);
  });

  it('纯 AOE（圈内全体受伤）的半径增幅每档不超过 15%', () => {
    for (const weapon of WEAPONS) {
      for (const track of weapon.tracks) {
        for (const lv of track.levels) {
          if ((lv.aoeMul ?? 0) > 1) {
            expect(lv.aoeMul, `${weapon.id}.${track.id} ${lv.desc}`).toBeLessThanOrEqual(1.15 + 1e-9);
          }
        }
      }
    }
    // 进化是 8 级一次性的觉醒强化，单档允许到 20%（陨石雨 / 地雷风暴）
    for (const evo of EVOLUTIONS) {
      if ((evo.effects.aoeMul ?? 0) > 1) {
        expect(evo.effects.aoeMul, `${evo.weaponId} ${evo.name}`).toBeLessThanOrEqual(1.2 + 1e-9);
      }
    }
    // 连锁闪电末端爆炸属于纯 AOE，逐级同样只 +15%
    const base: WeaponLevel = { dmg: 1, cd: 1, range: 1 };
    let prev = 0;
    for (let n = 1; n <= 4; n++) {
      const r = mergeEvolution(base, { burstAdd: n }).burst ?? 0;
      if (n > 1) expect(r / prev).toBeLessThanOrEqual(1.15 + 1e-9);
      prev = r;
    }
    expect(prev).toBeCloseTo(60 * 1.15 ** 3, 5);
  });
});
