import Phaser from 'phaser';
import type { Enemy, Proj, VortexZone, WeaponState } from './entities';
import type { WeaponLevel } from './types';
import { EVO_CHAIN_FORK_RANGE, EVO_CHAIN_FORK_RATIO, HIT_QUERY_PAD } from './constants';
import { spreadGap, spreadMarks } from './threatEvents';
import { WEAPON_FX } from './theme';
import { EVO_GOLD, WEAPON_EVO_COLOR, WEAPON_HIT_COLOR } from './tables/weaponVisuals';
import { advanceOmniShot, chainHopMul, chargeBonusMul, circleRadiusMul, damageFxIntensity, forkTargets, homingTargetWins, mineDmgScale, mineSpawnPoints, mineSpreadAngles, orbitContactNew, orbitRadiusMul } from './rules';
import type { ObjectPool } from './pool';
import { sfx } from '../audio/sfx';
import type { BurstFx, BurstPart, BurstPartKind, FrostEcho, WeaponsHost } from './weapons';

/** 闪电特效寿命（秒）：主弧与分叉共用 */
export const LIGHTNING_FX_TIME = 0.22;

/** 地雷本体半径：雷体判定与布雷撒点圆共用同一尺寸 */
export const MINE_BODY_RADIUS = 14;

/**
 * 开火模块所需的核心能力：武器表、投射物池、特效计时与命中结算。
 * 武器系统以自身实例满足该接口，开火代码不直接持有场景对象。
 */
export interface WeaponsCore {
  readonly host: WeaponsHost;
  readonly projs: Proj[];
  readonly projPool: ObjectPool<Phaser.GameObjects.Image>;
  lightningPts: { x: number; y: number }[];
  lightningForks: { x: number; y: number }[][];
  lightningT: number;
  readonly bursts: BurstFx[];
  readonly frostEcho: FrostEcho[];
  readonly vortices: VortexZone[];
  readonly active: WeaponState | null;
  readonly frameSeq: number;
  weaponColor(id: string, evolved: boolean): number | undefined;
  nearestEnemy(x: number, y: number, range: number, exclude?: Set<Enemy>): Enemy | null;
  homingTarget(x: number, y: number, range: number): Enemy | null;
  hit(e: Enemy, dmg: number): void;
  syncBlades(w: WeaponState, count: number): void;
}

export function attackBurst(sys: WeaponsCore, w: WeaponState, lv: WeaponLevel): void {
  const p = sys.host.playerPos();
  const color = sys.weaponColor(w.def.id, !!w.evo) ?? WEAPON_FX.trailDefault;
  const k = damageFxIntensity(lv.dmg);
  const n = 1 + Math.round(k);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 10 + Math.random() * 12;
    sys.host.fx.spark(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, color, 0.5 + 0.35 * k, 0.2);
  }
}

/** 正面扇形内最近的敌人：飞刀只打身前，身后敌人不索敌；Boss 在扇形内时优先锁 Boss */
export function nearestEnemyInArc(sys: WeaponsCore, x: number, y: number, range: number, facing: number, half: number): Enemy | null {
  let best: Enemy | null = null;
  let bestBoss = false;
  let bestD = Number.POSITIVE_INFINITY;
  sys.host.hash().forEachNear(x, y, range + HIT_QUERY_PAD, (e) => {
    if (e.hp <= 0) return;
    const d = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (d > (range + e.radius) ** 2) return;
    const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(e.y - y, e.x - x) - facing));
    if (diff > half) return;
    const boss = e.bossNo > 0;
    if (!homingTargetWins(boss, d, bestBoss, bestD)) return;
    bestBoss = boss;
    bestD = d;
    best = e;
  });
  return best;
}

export function fireDagger(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  const half = Phaser.Math.DegToRad(lv.arc ?? 90) / 2;
  const target = nearestEnemyInArc(sys, p.x, p.y, lv.range * sys.host.areaMul(), sys.host.facing(), half);
  if (!target) return false;
  const base = Math.atan2(target.y - p.y, target.x - p.x);
  const count = lv.count ?? 1;
  for (let i = 0; i < count; i++) {
    const off = count > 1 ? (i - (count - 1) / 2) * 0.07 : 0;
    spawnProj(sys, 'dagger', base + off, lv, lv.dmg, (lv.pierce ?? 0) + sys.host.bonusPierce(), 6);
    const proj = sys.projs[sys.projs.length - 1];
    // 链杀追击：这把飞刀击杀后还能转向下一个目标
    proj.chainKill = lv.chainKill ?? 0;
    // 进化「千刃风暴」：整条直线全穿透，一路打满射程
    proj.pierceAll = lv.pierceAll;
  }
  return true;
}

export function fireSpread(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  const target = sys.nearestEnemy(p.x, p.y, lv.range * sys.host.areaMul());
  if (!target) return false;
  const base = Math.atan2(target.y - p.y, target.x - p.x);
  const count = lv.count ?? 5;
  const total = lv.spread ?? 0.62;
  for (let i = 0; i < count; i++) {
    // 扇形均分后再叠加 ±0.12 弧度的随机偏移，弹道不会像尺子量过一样整齐
    const jitter = (Math.random() - 0.5) * 0.24;
    const ang = base + (i / (count - 1) - 0.5) * total + jitter;
    spawnProj(sys, 'shuriken', ang, lv, lv.dmg, (lv.pierce ?? 0) + sys.host.bonusPierce(), 6);
  }
  return true;
}

/**
 * 机关枪：半自瞄速射 —— 自动瞄准身前扇区内最近的敌人，
 * 扇区内没有目标时朝玩家朝向直射；每 omniEveryMin~omniEveryMax 发有 1 发 360° 全向索敌弹。
 * 弹道固定不追踪。
 */
export function fireMachineGun(sys: WeaponsCore, w: WeaponState, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  const range = lv.range * sys.host.areaMul();
  // 射程内没有任何敌人时不开火，避免空场无意义地打空气
  const any = sys.nearestEnemy(p.x, p.y, range);
  if (!any) return false;
  const facing = sys.host.facing();
  const half = Phaser.Math.DegToRad(lv.arc ?? 150) / 2;
  const front = nearestEnemyInArc(sys, p.x, p.y, range, facing, half);
  const frontBase = front ? Math.atan2(front.y - p.y, front.x - p.x) : facing;
  const omniBase = Math.atan2(any.y - p.y, any.x - p.x);
  const count = lv.count ?? 1;
  const minShots = lv.omniEveryMin ?? 0;
  const maxShots = lv.omniEveryMax ?? 0;
  const hasOmni = minShots > 0 && maxShots >= minShots;
  for (let i = 0; i < count; i++) {
    let omni = false;
    if (hasOmni) {
      const step = advanceOmniShot(w.omniIn, minShots, maxShots);
      w.omniIn = step.remaining;
      omni = step.omni;
    }
    const base = omni ? omniBase : frontBase;
    const off = count > 1 ? (i - (count - 1) / 2) * 0.06 : 0;
    spawnProj(sys, 'mgbullet', base + off, lv, lv.dmg, (lv.pierce ?? 0) + sys.host.bonusPierce(), 5);
  }
  return true;
}

export function fireFireball(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  const target = sys.nearestEnemy(p.x, p.y, lv.range * sys.host.areaMul());
  if (!target) return false;
  const base = Math.atan2(target.y - p.y, target.x - p.x);
  const count = lv.count ?? 1;
  const speed = lv.speed ?? 360;
  // 落点型：按到目标位置的距离计算飞行时间，落地即爆炸
  const dist = Math.max(0, Math.hypot(target.x - p.x, target.y - p.y) - 22);
  const life = Math.max(0.15, dist / speed);
  for (let i = 0; i < count; i++) {
    const off = count > 1 ? (i - (count - 1) / 2) * 0.1 : 0;
    const ang = base + off;
    // 爆炸半径属于 AOE：全局射程卡只按提升量的 25% 折算
    spawnProj(sys, 'fireball', ang, lv, lv.dmg, 0, 9, (lv.aoe ?? 80) * circleRadiusMul(sys.host.areaMul()), speed, life);
    const proj = sys.projs[sys.projs.length - 1];
    // 进化「陨石雨」：落点型火球改为自引导追踪，接触目标即爆
    if (lv.homing) {
      proj.homing = true;
      proj.turn = 3;
      proj.target = target;
      // 目标会移动，给足追击时间，避免半路超时自爆
      proj.life = Math.max(proj.life, 1.2);
      proj.maxLife = proj.life;
    } else {
      proj.ground = true;
    }
  }
  return true;
}

/** 各武器签名拖尾色：固定配色，不随主题漂移 */
export function projColor(_sys: WeaponsCore, texture: string): number {
  switch (texture) {
    case 'fireball':
      return WEAPON_FX.trailFire;
    case 'missile':
      return WEAPON_FX.trailMissile;
    case 'boomerang':
      return WEAPON_FX.trailBoomerang;
    case 'shuriken':
      return WEAPON_FX.trailShuriken;
    case 'droneshot':
      return WEAPON_FX.trailDrone;
    case 'droneevoshot':
      return EVO_GOLD;
    case 'mine':
      return WEAPON_FX.trailMine;
    case 'ballista':
      return WEAPON_FX.trailBallista;
    case 'mgbullet':
      return WEAPON_FX.trailMg;
    case 'dagger':
      return WEAPON_FX.trailDagger;
    default:
      return WEAPON_FX.trailDefault;
  }
}

/** 从玩家位置沿角度开火 */
export function spawnProj(sys: WeaponsCore, 
  texture: string,
  angle: number,
  lv: WeaponLevel,
  dmg: number,
  pierce: number,
  radius: number,
  aoe = 0,
  speedOverride?: number,
  lifeOverride?: number,
  boomerang = false
): void {
  const p = sys.host.playerPos();
  spawnProjAt(sys, 
    texture,
    p.x + Math.cos(angle) * 22,
    p.y + Math.sin(angle) * 22,
    angle,
    lv,
    dmg,
    pierce,
    radius,
    aoe,
    speedOverride,
    lifeOverride,
    boomerang
  );
}

/** 回旋镖贴图在 scale 1 下的可视半径（BootScene 弧形外沿到贴图中心，约 14.4px） */
const BOOMERANG_ART_RADIUS = 14.4;

/** 从任意坐标开火：无人机与导弹分裂都走这里 */
export function spawnProjAt(sys: WeaponsCore, 
  texture: string,
  x: number,
  y: number,
  angle: number,
  lv: WeaponLevel,
  dmg: number,
  pierce: number,
  radius: number,
  aoe = 0,
  speedOverride?: number,
  lifeOverride?: number,
  boomerang = false
): void {
  const speed = speedOverride ?? lv.speed ?? 600;
  // 进化后的弹体换用该武器的觉醒强调色，贴图同步染色
  const evoColor = sys.active?.evo ? WEAPON_EVO_COLOR[sys.active.def.id] : undefined;
  const color = evoColor ?? projColor(sys, texture);
  const spr = sys.projPool.acquire();
  spr
    .setTexture(sys.host.tex(texture))
    .setPosition(x, y)
    .setDepth(7)
    .setVisible(true)
    .setActive(true)
    .setAlpha(1)
    .clearTint()
    .setRotation(angle)
    .setScale(
      texture === 'bullet' || texture === 'dagger'
        ? 1.5
        : texture === 'droneshot' || texture === 'droneevoshot'
          ? 1.15
          : texture === 'missile'
            ? 1.2
            : texture === 'mgbullet'
              ? 1.1
              : // 回旋镖：贴图缩放跟随判定半径，做到"看到的宽度就是打到的宽度"
                texture === 'boomerang'
                ? radius / BOOMERANG_ART_RADIUS
              : 1.25
    )
    .setBlendMode(sys.host.blendMode());

  if (evoColor !== undefined) spr.setTint(evoColor);

  const life = lifeOverride ?? (lv.range * sys.host.areaMul()) / speed;
  const fxK = damageFxIntensity(dmg);
  sys.projs.push({
    spr,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    dmg,
    pierce,
    radius,
    life,
    aoe,
    hit: new Set<Enemy>(),
    trailT: 0,
    color,
    boomerang,
    maxLife: life,
    spin: boomerang ? 13 : 0,
    owner: sys.active ?? undefined,
    fxK,
    glowT: 0,
    baseTex: texture,
  });
  // 开火点迸发：固定武器色火花，尺寸随伤害提高
  sys.host.fx.spark(x, y, color, 0.45 + 0.3 * fxK, 0.16);
}

export function aoeDamage(sys: WeaponsCore, x: number, y: number, radius: number, dmg: number): void {
  // 查询外扩容差：判定吃怪物半径，只按光圈半径查会漏掉擦边的壮汉 / Boss
  sys.host.hash().forEachNear(x, y, radius + HIT_QUERY_PAD, (e) => {
    if (e.hp <= 0) return;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 <= (radius + e.radius) ** 2) {
      sys.hit(e, dmg);
    }
  });
}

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
function fireParts(u: number, base: number): BurstPart[] {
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
  out.push(
    part('halo', { r0: 16 * u, r1: 62 * u, size: 13 * u, life: 0.34, color: WEAPON_FX.trailFire, alpha: 0.9 })
  );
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
function mineParts(u: number): BurstPart[] {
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
function frostParts(u: number): BurstPart[] {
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
  out.push(part('halo', { r0: 18 * u, r1: 86 * u, size: 12 * u, life: 0.42, delay: 0.05, color: 0xbfe9ff, alpha: 0.9 }));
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
function frostEchoParts(u: number): BurstPart[] {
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
function mineDropParts(u: number): BurstPart[] {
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

/** 记录一次性 AOE 形状，交给 draw() 逐帧衰减绘制 */
export function pushBurst(
  sys: WeaponsCore,
  kind: BurstFx['kind'],
  x: number,
  y: number,
  r: number,
  max: number,
  ang?: number,
  color?: number
): void {
  if (sys.bursts.length >= 24) sys.bursts.shift();
  const burst: BurstFx = { kind, x, y, r, t: max, max };
  if (kind === 'volt') burst.paths = voltPaths(sys, x, y, r);
  if (ang !== undefined) burst.ang = ang;
  if (color !== undefined) burst.color = color;
  // 粒子配方以 86 像素爆炸半径为基准，整体按实际半径缩放
  const u = r / 86;
  if (kind === 'fire') burst.parts = fireParts(u, color ?? WEAPON_FX.fire);
  if (kind === 'mine') burst.parts = mineParts(u);
  if (kind === 'mineDrop') burst.parts = mineDropParts(u);
  if (kind === 'frost') burst.parts = frostParts(u);
  if (kind === 'frostEcho') burst.parts = frostEchoParts(u);
  sys.bursts.push(burst);
}

/** 破城重弩命中：沿箭矢方向拉出钢青凿击痕 + 金属碎屑，与爆炸圆环明确区分 */
export function impactBallista(sys: WeaponsCore, x: number, y: number, ang: number): void {
  pushBurst(sys, 'pierce', x, y, 44, 0.22, ang);
  for (let i = 0; i < 4; i++) {
    const a = ang + Math.PI + (Math.random() - 0.5) * 1.6;
    sys.host.fx.spark(
      x + Math.cos(a) * 8,
      y + Math.sin(a) * 8,
      i % 2 === 0 ? WEAPON_FX.ballistaHi : WEAPON_HIT_COLOR.ballista,
      0.55,
      0.22
    );
  }
}

/** 闪电末端：6 条放射折线，生成时固定抖动 */
export function voltPaths(_sys: WeaponsCore, x: number, y: number, r: number): { x: number; y: number }[][] {
  const paths: { x: number; y: number }[][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
    const pts: { x: number; y: number }[] = [{ x, y }];
    for (let s = 1; s <= 3; s++) {
      const d = (r * s) / 3;
      const jitter = r * 0.16;
      pts.push({
        x: x + Math.cos(a) * d + (Math.random() - 0.5) * jitter,
        y: y + Math.sin(a) * d + (Math.random() - 0.5) * jitter,
      });
    }
    paths.push(pts);
  }
  return paths;
}

/** 火球 A · 爆燃：白闪 + 火团 + 柔边火带 + 星火 + 原地热雾；进化后可换用觉醒强调色 */
export function explodeFire(sys: WeaponsCore, x: number, y: number, radius: number, dmg: number, color?: number): void {
  pushBurst(sys, 'fire', x, y, radius, 0.75, undefined, color);
  sys.host.addHitstop(0.04, 120);
  sfx.play('fireBoom');
  aoeDamage(sys, x, y, radius, dmg);
}

/** 地雷 A · 钢片破片：白闪 + 柔边钢环 + 十字冲击 + 旋转钢片 + 火星，不做整圈圆环 */
export function explodeMine(sys: WeaponsCore, x: number, y: number, radius: number, dmg: number): void {
  pushBurst(sys, 'mine', x, y, radius, 0.62);
  sys.host.addHitstop(0.06, 120);
  sfx.play('mineBoom');
  aoeDamage(sys, x, y, radius, dmg);
}

/** 闪电末端：放射电弧 + 电火花，不铺圆环、不留烟 */
export function explodeVolt(sys: WeaponsCore, x: number, y: number, radius: number, dmg: number): void {
  pushBurst(sys, 'volt', x, y, radius, 0.22);
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2;
    sys.host.fx.spark(x + Math.cos(a) * radius * 0.5, y + Math.sin(a) * radius * 0.5, WEAPON_FX.voltHi, 0.6, 0.18);
  }
  sys.host.addHitstop(0.02, 80);
  sfx.play('zapBurst');
  aoeDamage(sys, x, y, radius, dmg);
}

/** 导弹过载加成：命中即按层数上限全额生效（不依赖飞行时间），每层 +35% */
export function chargeBonus(_sys: WeaponsCore, p: Proj): number {
  return chargeBonusMul(p.chargeMax);
}

/** 链式引爆：把连锁半径内的其他地雷引信直接归零 */
export function chainMines(sys: WeaponsCore, src: Proj): void {
  const r = src.aoe * (src.chainMul ?? 1);
  for (const o of sys.projs) {
    if (o === src || o.baseTex !== 'mine' || o.life <= 0.02) continue;
    if ((o.x - src.x) ** 2 + (o.y - src.y) ** 2 <= r * r) o.life = 0.01;
  }
}

export function fireChain(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  let cur = sys.nearestEnemy(p.x, p.y, lv.range * sys.host.areaMul());
  if (!cur) return false;

  const hitSet = new Set<Enemy>();
  hitSet.add(cur);
  const pts: { x: number; y: number }[] = [
    { x: p.x, y: p.y },
    { x: cur.x, y: cur.y },
  ];
  sys.hit(cur, lv.dmg);

  let jumps = lv.jumps ?? 2;
  let hop = 0;
  while (jumps-- > 0) {
    const next = sys.nearestEnemy(cur.x, cur.y, lv.jumpRange ?? 160, hitSet);
    if (!next) break;
    hitSet.add(next);
    pts.push({ x: next.x, y: next.y });
    hop += 1;
    // 进化「天罚雷链」：整条连锁不再逐跳衰减
    sys.hit(next, lv.chainNoFalloff ? lv.dmg : lv.dmg * chainHopMul(hop));
    cur = next;
  }

  sys.lightningPts = pts;
  sys.lightningT = LIGHTNING_FX_TIME;
  // 每次施放重写分叉：上一发的电弧不能残留到这一发上
  sys.lightningForks.length = 0;
  // 落点表现：首段命中补一圈冲击环，后续落点补白色电弧火花，强化连锁路径
  const hitColor = WEAPON_HIT_COLOR.chain;
  sys.host.fx.ring(pts[1].x, pts[1].y, 48, hitColor);
  for (let i = 2; i < pts.length; i++) {
    sys.host.fx.spark(pts[i].x, pts[i].y, 0xffffff, 0.72, 0.26);
    sys.host.fx.spark(pts[i].x, pts[i].y, hitColor, 0.9, 0.3);
  }
  // 进化「天罚雷链」：先在链尾分叉出 3 道全额闪电打向周边敌人
  if (lv.fork && lv.fork > 0) chainFork(sys, cur, lv, hitSet);
  // 末端爆裂：分叉结算完再补范围爆炸，避免爆炸先手清掉分叉目标
  if (lv.burst && lv.burst > 0) explodeVolt(sys, cur.x, cur.y, lv.burst, lv.dmg * 0.5);
  return true;
}

/**
 * 分叉闪电：从链尾向外发 n 道电弧，每道落在不同敌人身上。
 * 选靶优先本轮连锁没碰过的敌人，不够时回填其他周边敌人，不再复制链尾。
 */
export function chainFork(sys: WeaponsCore, from: Enemy, lv: WeaponLevel, hitSet: ReadonlySet<Enemy>): void {
  const count = lv.fork ?? 0;
  // 第一轮：避开链尾本身与已连锁过的敌人
  const primary = new Set<Enemy>([from, ...hitSet]);
  const preferred: Enemy[] = [];
  for (let i = 0; i < count; i++) {
    const next = sys.nearestEnemy(from.x, from.y, EVO_CHAIN_FORK_RANGE, primary);
    if (!next) break;
    primary.add(next);
    preferred.push(next);
  }
  // 第二轮：周边新目标不足 count 时，回填链尾周边的其他敌人，避免分叉退化成零长度电弧
  const fallback = new Set<Enemy>([from, ...preferred]);
  const spare: Enemy[] = [];
  for (let i = preferred.length; i < count; i++) {
    const next = sys.nearestEnemy(from.x, from.y, EVO_CHAIN_FORK_RANGE, fallback);
    if (!next) break;
    fallback.add(next);
    spare.push(next);
  }
  const color = WEAPON_EVO_COLOR.chain;
  for (const target of forkTargets(preferred, spare, count)) {
    sys.lightningForks.push([
      { x: from.x, y: from.y },
      { x: target.x, y: target.y },
    ]);
    sys.host.fx.spark(target.x, target.y, color, 0.85, 0.26);
    sys.hit(target, lv.dmg * EVO_CHAIN_FORK_RATIO);
  }
}

/** 冰霜脉冲本体：范围伤害 + 减速。echo 为 true 时使用向内收缩的回响表现 */
export function frostPulse(sys: WeaponsCore, x: number, y: number, radius: number, dmg: number, slow: number, slowDur: number, echo = false): void {
  if (echo) {
    // 回响：冰带从真实半径向内收，冰晶倒飞，与主脉冲的向外扩张形成反向读法
    pushBurst(sys, 'frostEcho', x, y, radius, 0.32);
  } else {
    // 主脉冲：吸冰粒 → 白闪 → 柔边冰环 + 冰晶；边界靠多层圆环羽化，不描硬环
    pushBurst(sys, 'frost', x, y, radius, 0.95);
  }
  sys.host.hash().forEachNear(x, y, radius + HIT_QUERY_PAD, (e) => {
    if (e.hp <= 0) return;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 > (radius + e.radius) ** 2) return;
    e.slowUntil = sys.host.now() + slowDur * 1000;
    e.slowMul = 1 - slow;
    sys.hit(e, dmg);
  });
}

export function fireFrost(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  // 全圆新星半径属于 AOE：全局射程卡只按提升量的 25% 折算，避免半径叠到屏幕级
  const radius = lv.range * circleRadiusMul(sys.host.areaMul());
  const slow = lv.slow ?? 0.35;
  const slowDur = lv.slowDur ?? 1.6;
  frostPulse(sys, p.x, p.y, radius, lv.dmg, slow, slowDur);
  // 回响：2 秒后在原位置再爆一次；进化「绝对零度」在此基础上多送一次 50% 伤害的回响
  for (const ratio of [lv.echo, lv.echoExtra]) {
    if (!ratio || ratio <= 0) continue;
    sys.frostEcho.push({
      t: 2,
      x: p.x,
      y: p.y,
      radius,
      dmg: lv.dmg * ratio,
      slow,
      slowDur,
      owner: sys.active ?? undefined,
    });
  }
  return true;
}

export function fireBoomerang(sys: WeaponsCore, lv: WeaponLevel): boolean {
  // 不索敌：始终朝玩家朝向的反方向掷出，折返时扫回身前
  const base = sys.host.facing() + Math.PI;
  const count = lv.count ?? 1;
  const speed = lv.speed ?? 540;
  const life = (2 * lv.range * sys.host.areaMul()) / speed;
  for (let i = 0; i < count; i++) {
    spawnProj(sys, 'boomerang', base + (i - (count - 1) / 2) * 0.4, lv, lv.dmg, 99, lv.width ?? 18, 0, speed, life, true);
    const proj = sys.projs[sys.projs.length - 1];
    // 回旋重斩：折返段加伤；接镖：回手时压缩剩余冷却
    proj.returnBonus = lv.secondHit ?? 0;
    proj.catchCd = lv.catchCd;
  }
  return true;
}

export function fireMine(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  const count = lv.count ?? 1;
  if (count <= 0) return false;
  const range = (lv.range ?? 120) * sys.host.areaMul();
  // 地雷爆炸半径属于 AOE：全局射程卡只按提升量的 25% 折算
  const aoe = (lv.aoe ?? 150) * circleRadiusMul(sys.host.areaMul());
  const fuse = lv.fuse ?? 1.25;
  // 连环布雷：雷数越多单雷伤害越低，按雷数线性衰减而不是逐级累乘
  const dmg = lv.dmg * mineDmgScale(count);
  const chainDet = lv.chainDet ?? 0;
  // 第一颗雷落在「按朝向回推一秒」的身后雷体圆内，跑动时正好留在脚后
  const first = mineSpawnPoints(
    p.x,
    p.y,
    sys.host.facing(),
    sys.host.playerSpeed(),
    1,
    MINE_BODY_RADIUS
  )[0];
  spawnMine(sys, first.x, first.y, dmg, aoe, fuse, chainDet);
  // 其余雷按原算法在玩家周围散开：方位均分 + 抖动，圆心距按爆炸半径 1~3 倍错开
  if (count > 1) {
    const pts = spreadMarks({
      cx: p.x,
      cy: p.y,
      count: count - 1,
      gap: () => spreadGap(aoe),
      minDist: range * 0.35,
      maxDist: range,
      angles: mineSpreadAngles(count).slice(1),
    });
    for (const pt of pts) spawnMine(sys, pt.x, pt.y, dmg, aoe, fuse, chainDet);
  }
  return true;
}

export function fireMissile(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  // 追踪弹索敌：Boss 在场时优先锁 Boss
  const target = sys.homingTarget(p.x, p.y, lv.range * sys.host.areaMul());
  if (!target) return false;
  const base = Math.atan2(target.y - p.y, target.x - p.x);
  spawnProj(sys, 'missile', base, lv, lv.dmg, 0, 8);
  const proj = sys.projs[sys.projs.length - 1];
  proj.homing = true;
  proj.turn = 4;
  proj.target = target;
  // 蓄势：飞行中叠层加伤；连追：命中后转向下一个目标
  proj.chargeMax = lv.chargeMax ?? 0;
  proj.retarget = lv.retarget ?? 0;
  // 进化「蜂群导弹」：首个目标吃额外伤害倍率，多出的连追次数由 retarget 提供
  proj.firstHitMul = lv.firstHitMul;
  return true;
}

/** 绞肉漩涡：在玩家脚下生成一片持续牵引 + 周期绞杀的区域 */
export function fireVortex(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  // 漩涡是圆形范围，全局射程卡按 25% 折算半径
  const radius = lv.range * circleRadiusMul(sys.host.areaMul());
  const dur = lv.dur ?? 1.2;
  const tick = lv.tick ?? 0.2;
  sys.vortices.push({
    x: p.x,
    y: p.y,
    r: radius,
    t: dur,
    dur,
    tick,
    tickT: tick,
    dmg: lv.dmg,
    pull: lv.pull ?? 0,
    collapse: lv.collapse ?? 0,
    // 坍缩只来自进化「奇点」，据此切换暗核吸积盘绘制
    singular: (lv.collapse ?? 0) > 0,
    owner: sys.active ?? undefined,
    spin: 0,
  });
  sys.host.fx.ring(p.x, p.y, radius, WEAPON_FX.vortex);
  return true;
}

/** 破城重弩：锁定射程内生命最高的目标（通常为 Boss / 精英）射出重弩 */
export function fireBallista(sys: WeaponsCore, lv: WeaponLevel): boolean {
  const p = sys.host.playerPos();
  const range = lv.range * sys.host.areaMul();
  // 用对象持有目标，避免闭包赋值导致 TS 控制流把变量收窄成 null
  const pick: { e: Enemy | null } = { e: null };
  let bestHp = 0;
  sys.host.hash().forEachNear(p.x, p.y, range, (e) => {
    if (e.hp <= 0) return;
    if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > range * range) return;
    if (e.hp <= bestHp) return;
    bestHp = e.hp;
    pick.e = e;
  });
  if (!pick.e) return false;
  const ang = Math.atan2(pick.e.y - p.y, pick.e.x - p.x);
  spawnProj(sys, 'ballista', ang, lv, lv.dmg, lv.pierce ?? 0, 8);
  const proj = sys.projs[sys.projs.length - 1];
  // 破甲：命中后让目标在一段时间内承受更多伤害
  proj.vuln = lv.vuln ?? 0;
  proj.vulnDur = lv.vulnDur ?? 4;
  return true;
}

export function spawnMine(sys: WeaponsCore, x: number, y: number, dmg: number, aoe: number, fuse: number, chainMul: number): void {
  // 进化「地雷风暴」：雷体与拖尾换成觉醒强调色
  const evoColor = sys.active?.evo ? WEAPON_EVO_COLOR.mine : undefined;
  const spr = sys.projPool.acquire();
  spr
    .setTexture(sys.host.tex('mine'))
    .setPosition(x, y)
    .setDepth(6)
    .setVisible(true)
    .setActive(true)
    .setAlpha(1)
    .setRotation(0)
    .setScale(1.1)
    .clearTint()
    .setBlendMode(Phaser.BlendModes.NORMAL);
  if (evoColor !== undefined) spr.setTint(evoColor);
  // 布雷瞬间的落地尘与火星：每颗雷落地都给一次明确反馈
  pushBurst(sys, 'mineDrop', x, y, 42, 0.4);
  sys.projs.push({
    spr,
    x,
    y,
    vx: 0,
    vy: 0,
    dmg,
    pierce: 0,
    radius: MINE_BODY_RADIUS,
    life: fuse,
    maxLife: fuse,
    aoe,
    hit: new Set<Enemy>(),
    trailT: 99,
    color: evoColor ?? 0xffb066,
    boomerang: false,
    spin: 0,
    timed: true,
    chainMul,
    owner: sys.active ?? undefined,
    fxK: damageFxIntensity(dmg),
    glowT: 99,
    baseTex: 'mine',
  });
  // 布雷点迸发：固定钢灰 + 琥珀火花，提示地雷已就位
  sys.host.fx.spark(x, y, WEAPON_FX.mineAccent, 0.55 + 0.2 * damageFxIntensity(dmg), 0.18);
}

/** 随身无人机：在玩家身边随机漂移（不走远、不旋转），各自锁定最近的敌人射击 */
export function updateDrone(sys: WeaponsCore, w: WeaponState, lv: WeaponLevel, dt: number): void {
  const count = lv.count ?? 2;
  sys.syncBlades(w, count);
  // 刚进化时把已有无人机贴图换成淡金版本
  const tex = sys.host.tex(w.evo ? 'droneevo' : 'drone');
  for (let i = 0; i < w.blades.length; i++) {
    if (w.blades[i].texture.key !== tex) w.blades[i].setTexture(tex);
  }
  const p = sys.host.playerPos();
  const drift = w.drift ?? (w.drift = []);
  for (let i = 0; i < count; i++) {
    const d = drift[i];
    d.t -= dt;
    if (!d.ready) {
      d.ready = true;
      const a = Math.random() * Math.PI * 2;
      d.x = p.x + Math.cos(a) * 30;
      d.y = p.y + Math.sin(a) * 30;
      d.t = 0;
    }
    if (d.t <= 0) {
      // 0.8~1.5 秒换一个点，落点限制在玩家 20~46 距离内
      d.t = 0.8 + Math.random() * 0.7;
      const a = Math.random() * Math.PI * 2;
      const r = 20 + Math.random() * 26;
      d.tx = p.x + Math.cos(a) * r;
      d.ty = p.y + Math.sin(a) * r;
    }
    const k = Math.min(1, dt * 3.4);
    d.x += (d.tx - d.x) * k;
    d.y += (d.ty - d.y) * k;
    w.blades[i].setPosition(d.x, d.y).setRotation(0);
  }

  w.timer -= dt;
  if (w.timer > 0) return;
  const range = lv.range * sys.host.areaMul();
  // 进化「蜂群矩阵」：弹体获得自瞄追踪；穿透值来自进化配置的 pierceAdd
  const homing = !!w.evo;
  const pierce = lv.pierce ?? 0;
  const chosen = new Set<Enemy>();
  let fired = false;
  for (let i = 0; i < count; i++) {
    const d = drift[i];
    const target = sys.nearestEnemy(d.x, d.y, range, chosen) ?? sys.nearestEnemy(d.x, d.y, range);
    if (!target) break;
    chosen.add(target);
    const ang = Math.atan2(target.y - d.y, target.x - d.x);
    spawnProjAt(sys, homing ? 'droneevoshot' : 'droneshot', d.x, d.y, ang, lv, lv.dmg, pierce, 6, 0, 720);
    if (homing) {
      const proj = sys.projs[sys.projs.length - 1];
      proj.homing = true;
      proj.turn = 5;
      proj.target = target;
      proj.evoTrail = true;
    }
    fired = true;
  }
  if (fired) {
    w.timer = lv.cd * sys.host.cdMul();
    sfx.play('shoot');
  }
}

export function updateOrbit(sys: WeaponsCore, w: WeaponState, lv: WeaponLevel, dt: number): void {
  // 角速度 3 rad/s（原 4.2 的约 71%）；进化「剑刃风暴」×1.5，攻速同样转化为旋速（不再有每怪固定冷却）
  w.angle += (3 * (lv.spinMul ?? 1) * dt) / sys.host.cdMul();
  const p = sys.host.playerPos();
  // 环绕半径按全局射程卡提升量的 50% 折算，避免刀刃被甩出屏幕
  const radius = lv.range * orbitRadiusMul(sys.host.areaMul());
  const count = lv.count ?? 2;
  const width = lv.width ?? 26;
  const bladeR = width / 2;
  sys.syncBlades(w, count);
  const frame = sys.frameSeq;
  for (let i = 0; i < count; i++) {
    const a = w.angle + (i * Math.PI * 2) / count;
    const bx = p.x + Math.cos(a) * radius;
    const by = p.y + Math.sin(a) * radius;
    const blade = w.blades[i];
    blade.setPosition(bx, by).setRotation(a).setScale(1.5 * (width / 26));
    sys.host.hash().forEachNear(bx, by, bladeR + HIT_QUERY_PAD, (e) => {
      if (e.hp <= 0) return;
      const rr = bladeR + e.radius;
      if ((e.x - bx) ** 2 + (e.y - by) ** 2 > rr * rr) return;
      // 同一段接触只结算一次；刀锋离开后再次扫到才算新命中
      if (!orbitContactNew(e.orbitTouchFrame, frame)) return;
      e.orbitTouchFrame = frame;
      sys.hit(e, lv.dmg);
    });
  }
}