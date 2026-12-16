/**
 * 备用：已停用的两把武器「巨剑 sword」「穿刺激光 laser」。
 *
 * 主流程（数据 / 类型 / 开火 / 绘制 / 配色 / 图鉴）已全部与本文件脱钩，
 * 同目录的 disabledWeapons.json 保存它们的数据条目。恢复时按下面顺序搬回：
 * 1. disabledWeapons.json 的 weapons / evolutions / achievements 粘回 src/data 对应文件；
 * 2. types/combat.ts 的 WEAPON_IMPL_IDS 补回 'sword' / 'laser'，WeaponLevel 补回 burn、EvolutionEffects 补回 burnAdd；
 * 3. config/effects.ts 的 EFFECT_NUMERIC_KEYS 与 rules/evolution.ts 的 ADD_KEYS 补回 'burnAdd'，
 *    mergeEvolution 补回 burn 那一行；
 * 4. tables/weaponVisuals.ts 补回两把武器的命中色 / 进化色，ui/sprites.ts 的 WEAPON_ART 补回贴图映射；
 * 5. 把下面的 fireSword / fireLaser / 灼痕 / 光束 / 光弧逻辑搬回 weaponsFire.ts 与 weapons.ts，
 *    并在 fire 表、DIRECT_HIT_WEAPONS 与武器系统的字段 / reset / update / draw 里接回去。
 */
import Phaser from 'phaser';
import type { Enemy, WeaponState } from '../entities';
import type { WeaponLevel } from '../types';
import { WEAPON_FX } from '../theme';
import { circleRadiusMul } from '../rules';
import type { WeaponsHost } from '../weapons';

/** 停用武器的等级数据：主流程已移除灼痕字段，这里单独补回 */
export type DisabledWeaponLevel = WeaponLevel & { burn?: number };

/** 激光光束：一次开火的一组线段，按 beamT 逐帧衰减 */
export interface Beam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** 挥砍光弧：半径与起止角 */
export interface ArcShape {
  r: number;
  a0: number;
  a1: number;
}

/** 激光灼痕：沿光束留下持续伤害区域，按固定间隔结算 */
export interface BurnZone {
  x: number;
  y: number;
  ang: number;
  range: number;
  width: number;
  /** 每秒伤害 */
  dps: number;
  /** 剩余持续时间 */
  t: number;
  /** 距下次结算的倒计时 */
  tick: number;
  owner?: WeaponState;
}

/** 停用武器的宿主状态与能力：主流程已不再持有这些字段 */
export interface DisabledWeaponHost {
  readonly host: WeaponsHost;
  active: WeaponState | null;
  beams: Beam[];
  beamT: number;
  arcT: number;
  arcData: ArcShape;
  readonly burnZones: BurnZone[];
  nearestEnemy(x: number, y: number, range: number): Enemy | null;
  hit(e: Enemy, dmg: number): void;
}

/** 停用武器的特效状态：恢复时挂回武器系统，并在 reset() 里清空 */
export function createDisabledFx(): Pick<
  DisabledWeaponHost,
  'beams' | 'beamT' | 'arcT' | 'arcData' | 'burnZones'
> {
  return { beams: [], beamT: 0, arcT: 0, arcData: { r: 0, a0: 0, a1: 0 }, burnZones: [] };
}

export function fireSword(sys: DisabledWeaponHost, lv: DisabledWeaponLevel): boolean {
  const p = sys.host.playerPos();
  // 挥砍扇形半径属于 AOE：全局射程卡只按提升量的 25% 折算
  const range = lv.range * circleRadiusMul(sys.host.areaMul());
  // 自动朝最近的敌人挥砍，而不是固定朝向
  const target = sys.nearestEnemy(p.x, p.y, range + 60);
  if (target) sys.host.setFacing(Math.atan2(target.y - p.y, target.x - p.x));
  const facing = sys.host.facing();
  const half = Phaser.Math.DegToRad(lv.arc ?? 100) / 2;
  sys.host.hash().forEachNear(p.x, p.y, range, (e) => {
    if (e.hp <= 0) return;
    const x = e.x - p.x;
    const y = e.y - p.y;
    const d = Math.hypot(x, y);
    if (d > range + e.radius) return;
    const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(y, x) - facing));
    if (diff > half) return;
    sys.hit(e, lv.dmg);
    if (e.hp > 0 && d > 0) {
      e.x += (x / d) * 8;
      e.y += (y / d) * 8;
    }
  });
  sys.arcT = 0.14;
  sys.arcData = { r: range, a0: facing - half, a1: facing + half };
  return true;
}

export function fireLaser(sys: DisabledWeaponHost, lv: DisabledWeaponLevel): boolean {
  const p = sys.host.playerPos();
  const target = sys.nearestEnemy(p.x, p.y, lv.range * sys.host.areaMul());
  if (!target) return false;
  const base = Math.atan2(target.y - p.y, target.x - p.x);
  const count = lv.count ?? 1;
  const range = lv.range * sys.host.areaMul();
  const width = lv.width ?? 20;
  sys.beams.length = 0;
  for (let i = 0; i < count; i++) {
    const ang = base + (i - (count - 1) / 2) * 0.22;
    const ex = p.x + Math.cos(ang) * range;
    const ey = p.y + Math.sin(ang) * range;
    sys.beams.push({ x1: p.x, y1: p.y, x2: ex, y2: ey });
    // 首个命中点留一组反冲火花，表现「打穿了什么」
    let hitX = 0;
    let hitY = 0;
    let hitAny = false;
    sys.host.hash().forEachNear((p.x + ex) / 2, (p.y + ey) / 2, range / 2 + 60, (e) => {
      if (e.hp <= 0) return;
      const t = Phaser.Math.Clamp((e.x - p.x) * Math.cos(ang) + (e.y - p.y) * Math.sin(ang), 0, range);
      const px = p.x + Math.cos(ang) * t;
      const py = p.y + Math.sin(ang) * t;
      if (Math.hypot(e.x - px, e.y - py) > width + e.radius) return;
      if (!hitAny) {
        hitAny = true;
        hitX = px;
        hitY = py;
      }
      sys.hit(e, lv.dmg);
    });
    if (hitAny) {
      for (let k = 0; k < 3; k++) {
        sys.host.fx.spark(
          hitX,
          hitY,
          k % 2 === 0 ? WEAPON_FX.vortexHi : WEAPON_FX.vortex,
          0.7 + Math.random() * 0.4,
          0.2 + Math.random() * 0.12
        );
      }
    }
    // 束尾：径向溅射火花，替代硬圆环
    for (let k = 0; k < 4; k++) {
      sys.host.fx.spark(
        ex,
        ey,
        k % 2 === 0 ? WEAPON_FX.vortexHi : WEAPON_FX.vortex,
        0.8 + Math.random() * 0.5,
        0.22 + Math.random() * 0.14
      );
    }
    // 灼痕：沿光束留下持续伤害区域，每秒 50% 激光伤害
    if (lv.burn && lv.burn > 0) {
      sys.burnZones.push({
        x: p.x,
        y: p.y,
        ang,
        range,
        width,
        dps: lv.dmg * 0.5,
        t: lv.burn,
        tick: 0.25,
        owner: sys.active ?? undefined,
      });
    }
  }
  sys.beamT = 0.2;
  return true;
}

/** 激光灼痕：按 0.25 秒一跳结算路径范围伤害 */
export function updateBurn(sys: DisabledWeaponHost, dt: number): void {
  for (let i = sys.burnZones.length - 1; i >= 0; i--) {
    const z = sys.burnZones[i];
    z.t -= dt;
    z.tick -= dt;
    if (z.tick <= 0) {
      z.tick += 0.25;
      sys.active = z.owner ?? null;
      burnTick(sys, z);
    }
    if (z.t <= 0) sys.burnZones.splice(i, 1);
  }
  sys.active = null;
}

function burnTick(sys: DisabledWeaponHost, z: BurnZone): void {
  const cos = Math.cos(z.ang);
  const sin = Math.sin(z.ang);
  const cx = z.x + cos * (z.range / 2);
  const cy = z.y + sin * (z.range / 2);
  sys.host.hash().forEachNear(cx, cy, z.range / 2 + 60, (e) => {
    if (e.hp <= 0) return;
    const t = Phaser.Math.Clamp((e.x - z.x) * cos + (e.y - z.y) * sin, 0, z.range);
    const px = z.x + cos * t;
    const py = z.y + sin * t;
    if (Math.hypot(e.x - px, e.y - py) > z.width + e.radius) return;
    sys.hit(e, z.dps * 0.25);
  });
}

/** 激光光束 + 挥砍光弧的逐帧绘制（恢复后由武器系统 draw() 调用） */
export function drawDisabledFx(
  sys: DisabledWeaponHost,
  gfx: Phaser.GameObjects.Graphics,
  arcGfx: Phaser.GameObjects.Graphics,
  dt: number
): void {
  if (sys.beamT > 0) {
    sys.beamT -= dt;
    const ba = Math.max(0, sys.beamT / 0.2);
    // 青绿三光柱：外圈扩散、中段主色、核心高亮，形成可读的呼吸感
    for (const b of sys.beams) {
      gfx.lineStyle(26, WEAPON_FX.vortex, ba * 0.16).lineBetween(b.x1, b.y1, b.x2, b.y2);
      gfx.lineStyle(11, WEAPON_FX.vortexHi, ba * 0.42).lineBetween(b.x1, b.y1, b.x2, b.y2);
      gfx.lineStyle(4, 0xffffff, ba).lineBetween(b.x1, b.y1, b.x2, b.y2);
    }
  }

  arcGfx.clear();
  if (sys.arcT > 0) {
    sys.arcT -= dt;
    const alpha = Math.max(0, sys.arcT / 0.14);
    const p = sys.host.playerPos();
    const ar = sys.arcData.r * 0.8;
    // 先铺一层大范围光晕，再叠一道高亮刃光，让挥砍在密集怪群里也读得出来
    arcGfx.lineStyle(26, 0xffd166, alpha * 0.25);
    arcGfx.beginPath();
    arcGfx.arc(p.x, p.y, ar, sys.arcData.a0, sys.arcData.a1);
    arcGfx.strokePath();
    arcGfx.lineStyle(12, 0xffffff, alpha * 0.9);
    arcGfx.beginPath();
    arcGfx.arc(p.x, p.y, ar, sys.arcData.a0, sys.arcData.a1);
    arcGfx.strokePath();
  }
}
