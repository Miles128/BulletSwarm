import type { BurstPart, BurstPartKind } from './weapons';
import { WEAPON_FX } from './theme';

/**
 * 武器 AOE 表现配方：只生成一次性爆炸粒子数据，不参与伤害结算与对象池调度。
 * 粒子位置由 weaponsDraw.ts 按闭式位移逐帧推导，避免绘制期新建对象。
 */

/** 爆炸粒子默认值：配方里只覆盖需要的字段 */
function part(kind: BurstPartKind, init: Partial<BurstPart>): BurstPart {
  return {
    kind,
    color: 0xffffff,
    ang: 0,
    sp: 0,
    drag: 3,
    size: 3,
    delay: 0,
    spin: 0,
    life: 0.3,
    alpha: 1,
    r0: 0,
    r1: 0,
    len: 0,
    dist0: 0,
    inward: false,
    ...init,
  };
}

/** 随机向外发射：方向与速度互相独立，碎屑不会排成整齐辐条 */
function outward(spMin: number, spMax: number): { ang: number; sp: number } {
  return { ang: Math.random() * Math.PI * 2, sp: spMin + Math.random() * (spMax - spMin) };
}

/** 火球 A · 爆燃：白闪 + 火团 + 柔边火带 + 星火 + 原地热雾 */
export function fireParts(u: number, base: number): BurstPart[] {
  const out: BurstPart[] = [];
  // 热雾垫在最底层，慢慢散开
  for (let i = 0; i < 6; i++) {
    const v = outward(20 * u, 60 * u);
    out.push(
      part('glow', {
        ...v,
        r0: 10 * u,
        r1: (34 + Math.random() * 16) * u,
        life: 0.7,
        drag: 1.2,
        color: base,
        alpha: 0.16,
      })
    );
  }
  out.push(part('glow', { r0: 12 * u, r1: 58 * u, life: 0.32, color: base, alpha: 0.5 }));
  out.push(part('halo', { r0: 16 * u, r1: 62 * u, size: 13 * u, life: 0.34, color: WEAPON_FX.trailFire, alpha: 0.9 }));
  out.push(part('glow', { r0: 16 * u, r1: 46 * u, life: 0.14, color: 0xfff6d8, alpha: 0.95 }));
  out.push(part('glow', { r0: 5 * u, r1: 26 * u, life: 0.24, color: WEAPON_FX.fireHi, alpha: 0.95 }));
  for (let i = 0; i < 18; i++) {
    const v = outward(120 * u, 280 * u);
    out.push(
      part('spark', {
        ...v,
        size: (4 + Math.random() * 4) * u,
        drag: 3.6,
        life: 0.28 + Math.random() * 0.18,
        spin: -9 + Math.random() * 18,
        color: i % 3 === 0 ? WEAPON_FX.fireHi : base,
        alpha: 0.95,
      })
    );
  }
  return out;
}

/** 地雷 A · 钢片破片：白闪 + 柔边钢环 + 十字冲击 + 旋转钢片 + 火星，无上飘烟 */
export function mineParts(u: number): BurstPart[] {
  const steel = WEAPON_FX.mineSteel;
  const accent = WEAPON_FX.mineAccent;
  const out: BurstPart[] = [];
  for (let i = 0; i < 5; i++) {
    const v = outward(16 * u, 48 * u);
    out.push(
      part('glow', {
        ...v,
        r0: 10 * u,
        r1: (30 + Math.random() * 14) * u,
        life: 0.55,
        drag: 1.3,
        color: 0x7a8b99,
        alpha: 0.14,
      })
    );
  }
  out.push(part('halo', { r0: 12 * u, r1: 54 * u, size: 10 * u, life: 0.28, color: steel, alpha: 0.88 }));
  out.push(part('cross', { len: 52 * u, size: 13 * u, life: 0.24, color: 0xcfe0f0, alpha: 0.95 }));
  for (let i = 0; i < 4; i++) {
    out.push(
      part('streak', {
        ang: Math.PI / 4 + (i * Math.PI) / 2,
        len: 36 * u,
        size: 4 * u,
        life: 0.22,
        color: accent,
        alpha: 0.95,
      })
    );
  }
  out.push(part('glow', { r0: 8 * u, r1: 30 * u, life: 0.12, color: 0xfff4d6, alpha: 0.9 }));
  for (let i = 0; i < 14; i++) {
    const v = outward(150 * u, 330 * u);
    out.push(
      part('plate', {
        ...v,
        size: (4 + Math.random() * 4) * u,
        drag: 4.4,
        life: 0.26 + Math.random() * 0.2,
        spin: -16 + Math.random() * 32,
        color: i % 3 === 0 ? accent : 0xdbe8f5,
        alpha: 0.95,
      })
    );
  }
  for (let i = 0; i < 8; i++) {
    const v = outward(90 * u, 200 * u);
    out.push(
      part('spark', {
        ...v,
        size: (4 + Math.random() * 3) * u,
        drag: 3.8,
        life: 0.2 + Math.random() * 0.14,
        spin: -9 + Math.random() * 18,
        color: accent,
        alpha: 0.95,
      })
    );
  }
  return out;
}

/** 冰霜 C · 绝对零度：冰粒向内吸 + 中心闪 + 柔边冰环 + 冰晶 + 外圈雪花 */
export function frostParts(u: number): BurstPart[] {
  const frost = WEAPON_FX.frost;
  const hi = WEAPON_FX.frostHi;
  const out: BurstPart[] = [];
  // 先吸冰粒：从外圈向内收，落点集中在中心
  for (let i = 0; i < 18; i++) {
    out.push(
      part('dot', {
        ang: Math.random() * Math.PI * 2,
        dist0: (64 + Math.random() * 24) * u,
        sp: (140 + Math.random() * 110) * u,
        drag: 2.8,
        inward: true,
        size: (2 + Math.random() * 1.6) * u,
        life: 0.24 + Math.random() * 0.14,
        color: i % 3 === 0 ? 0xffffff : frost,
        alpha: 0.95,
      })
    );
  }
  out.push(part('glow', { r0: 12 * u, r1: 80 * u, life: 0.5, delay: 0.05, color: WEAPON_FX.frostField, alpha: 0.14 }));
  out.push(
    part('halo', { r0: 18 * u, r1: 86 * u, size: 12 * u, life: 0.42, delay: 0.05, color: 0xbfe9ff, alpha: 0.9 })
  );
  out.push(part('glow', { r0: 6 * u, r1: 40 * u, life: 0.16, delay: 0.05, color: 0xffffff, alpha: 0.9 }));
  out.push(
    part('snow', { r0: 10 * u, r1: 58 * u, size: 2.6 * u, life: 0.46, delay: 0.05, spin: 1.3, color: hi, alpha: 0.85 })
  );
  for (let i = 0; i < 12; i++) {
    const v = outward(110 * u, 240 * u);
    out.push(
      part('shard', {
        ...v,
        size: (3.5 + Math.random() * 3.5) * u,
        drag: 3.6,
        life: 0.28 + Math.random() * 0.16,
        delay: 0.07,
        spin: -7 + Math.random() * 14,
        color: i % 2 === 0 ? hi : frost,
        alpha: 0.95,
      })
    );
  }
  for (let i = 0; i < 8; i++) {
    out.push(
      part('snow', {
        ang: (i / 8) * Math.PI * 2 + 0.15,
        dist0: 68 * u,
        r0: 4 * u,
        r1: 12 * u,
        size: 1.4 * u,
        life: 0.42,
        delay: 0.08 + Math.random() * 0.1,
        spin: 1.1,
        color: 0xbfe9ff,
        alpha: 0.7,
      })
    );
  }
  for (let i = 0; i < 6; i++) {
    const v = outward(12 * u, 40 * u);
    out.push(
      part('glow', {
        ...v,
        r0: 14 * u,
        r1: (42 + Math.random() * 24) * u,
        life: 0.9,
        delay: 0.05,
        drag: 0.9,
        color: WEAPON_FX.frostField,
        alpha: 0.12,
      })
    );
  }
  return out;
}

/** 冰霜回响：少量冰晶向外飞散，冰带收缩由 drawFrostNova 负责 */
export function frostEchoParts(u: number): BurstPart[] {
  const out: BurstPart[] = [];
  for (let i = 0; i < 10; i++) {
    const v = outward(90 * u, 200 * u);
    out.push(
      part('shard', {
        ...v,
        size: (3 + Math.random() * 3) * u,
        drag: 3.4,
        life: 0.3,
        spin: -8 + Math.random() * 16,
        color: i % 2 === 0 ? WEAPON_FX.frostHi : WEAPON_FX.frost,
        alpha: 0.95,
      })
    );
  }
  return out;
}

/** 布雷瞬间：钢尘外溅 + 一小圈琥珀火星 + 钢片，提示雷已落地 */
export function mineDropParts(u: number): BurstPart[] {
  const steel = WEAPON_FX.mineSteel;
  const accent = WEAPON_FX.mineAccent;
  const out: BurstPart[] = [];
  out.push(part('glow', { r0: 4 * u, r1: 18 * u, life: 0.18, color: steel, alpha: 0.5 }));
  for (let i = 0; i < 8; i++) {
    const v = outward(30 * u, 90 * u);
    out.push(
      part('dot', {
        ...v,
        size: (1.6 + Math.random() * 1.4) * u,
        drag: 4,
        life: 0.22 + Math.random() * 0.12,
        color: i % 2 === 0 ? steel : 0xdbe8f5,
        alpha: 0.7,
      })
    );
  }
  for (let i = 0; i < 5; i++) {
    const v = outward(60 * u, 140 * u);
    out.push(
      part('spark', {
        ...v,
        size: (2 + Math.random() * 2) * u,
        drag: 3.6,
        life: 0.18 + Math.random() * 0.1,
        spin: -8 + Math.random() * 16,
        color: accent,
        alpha: 0.9,
      })
    );
  }
  for (let i = 0; i < 3; i++) {
    out.push(
      part('plate', {
        ang: (i / 3) * Math.PI * 2 + Math.random() * 0.4,
        sp: (40 + Math.random() * 40) * u,
        size: 2.5 * u,
        drag: 4.5,
        life: 0.24,
        spin: -10 + Math.random() * 20,
        color: 0xdbe8f5,
        alpha: 0.85,
      })
    );
  }
  return out;
}
