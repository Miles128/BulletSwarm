import { describe, expect, it } from 'vitest';
import {
  AFFIXES,
  EVOLUTIONS,
  META_UPGRADES,
  UPGRADES,
  WEAPONS,
  parseAffixes,
  parseEnemies,
  parseMetaUpgrades,
  parseWeapons,
} from './config';
import { mergeEvolution } from './rules';
import type { WeaponLevel } from './types';

describe('数据配置', () => {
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

  it('武器基础数值缺少必填项或升级轨没有效果时报错并指出路径', () => {
    const weapon = { id: 'x', name: 'x', icon: 'x', tag: 'x', desc: 'x' };
    expect(() =>
      parseWeapons([{ ...weapon, base: { cd: 1, range: 10 }, tracks: [] }])
    ).toThrow(/weapons\[0\]\.base\.dmg/);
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
      parseEnemies([{ id: 'ufo', name: 'x', hp: 1, speed: 1, dmg: 1, radius: 1, xp: 1, coins: 1 }])
    ).toThrow(/enemies\[0\]\.id/);
  });

  it('冲锋怪蓄力不短于冷却时报错并指出路径', () => {
    expect(() =>
      parseEnemies([
        {
          id: 'charger',
          name: 'x',
          hp: 1,
          speed: 1,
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
          speed: 1,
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

  it('投弹兽抛射参数与孢囊兽产仔参数必须自洽', () => {
    expect(() =>
      parseEnemies([
        {
          id: 'mortar',
          name: 'x',
          hp: 1,
          speed: 1,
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

    expect(() =>
      parseEnemies([
        {
          id: 'spawner',
          name: 'x',
          hp: 1,
          speed: 1,
          dmg: 1,
          radius: 1,
          xp: 1,
          coins: 1,
          spawn: {
            interval: 7,
            count: 2,
            child: 'slime',
            maxOnScreen: 2,
            deathBurst: 4,
            deathKind: 'nope',
            childSpeedMul: 1.05,
            childDmgMul: 0.25,
          },
        },
      ])
    ).toThrow(/enemies\[0\]\.spawn\.deathKind/);

    expect(() =>
      parseEnemies([
        {
          id: 'spawner',
          name: 'x',
          hp: 1,
          speed: 1,
          dmg: 1,
          radius: 1,
          xp: 1,
          coins: 1,
          spawn: {
            interval: 7,
            count: 2,
            child: 'slime',
            maxOnScreen: 2,
            deathBurst: 4,
            deathKind: 'slime',
            childSpeedMul: 0,
            childDmgMul: 0.25,
          },
        },
      ])
    ).toThrow(/enemies\[0\]\.spawn\.childSpeedMul/);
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

  it('整体增伤与生命卡统一为 10% 量级，射程卡只放大实际范围', () => {
    const byId = new Map(UPGRADES.map((u) => [u.id, u]));
    for (const id of ['dmg', 'atkSpeed', 'hp']) {
      expect(byId.get(id)?.value, id).toBeCloseTo(0.1);
    }
    // 射程 ×1.10，不再折算成伤害
    expect(byId.get('area')?.value).toBeCloseTo(0.1);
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
    // 进化同样是纯 AOE 的半径放大来源（陨石雨 / 地雷风暴）
    for (const evo of EVOLUTIONS) {
      if ((evo.effects.aoeMul ?? 0) > 1) {
        expect(evo.effects.aoeMul, `${evo.weaponId} ${evo.name}`).toBeLessThanOrEqual(1.15 + 1e-9);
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
