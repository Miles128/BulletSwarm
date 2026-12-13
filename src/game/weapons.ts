import Phaser from 'phaser';
import type { Enemy, Proj, WeaponState } from './entities';
import type { WeaponLevel } from './types';
import { EVOLUTION_BY_WEAPON, WEAPONS } from './config';
import { chainHopMul, circleRadiusMul, maxedTracks, orbitRadiusMul, resolveWeapon } from './rules';
import { EVO_TRACKS_REQUIRED } from './constants';
import { WEAPON_FX } from './theme';
import { ObjectPool, hideSprite } from './pool';
import type { FxSystem } from './fx';
import type { SpatialHash } from './spatial';
import { sfx } from '../audio/sfx';

/** 冰霜回响：延迟 2 秒在原地点第二发脉冲 */
interface FrostEcho {
  t: number;
  x: number;
  y: number;
  radius: number;
  dmg: number;
  slow: number;
  slowDur: number;
  owner?: WeaponState;
}

/** 激光灼痕：沿光束留下持续伤害区域，按固定间隔结算 */
interface BurnZone {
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

/** 武器系统依赖：场景注入玩家位置、空间索引、伤害结算与全局属性倍率 */
export interface WeaponsHost {
  /** 按逻辑键取当前主题贴图 key */
  tex: (key: string) => string;
  /** 当前主题的叠加混合模式 */
  blendMode: () => Phaser.BlendModes;
  /** 玩家当前位置（武器以玩家为原点开火） */
  playerPos: () => { x: number; y: number };
  /** 当前帧重建后的空间哈希 */
  hash: () => SpatialHash<Enemy>;
  /** 表现层 */
  fx: FxSystem;
  /** 伤害结算（含暴击 / 加成倍率 / 击杀掉落），返回实际造成的伤害 */
  dealDamage: (e: Enemy, base: number) => number;
  /** 命中顿帧 */
  addHitstop: (sec: number, throttleMs: number) => void;
  /** 朝向：自动挥砍会临时改写玩家朝向 */
  facing: () => number;
  setFacing: (rad: number) => void;
  /** 全局属性倍率 */
  areaMul: () => number;
  cdMul: () => number;
  bonusPierce: () => number;
  /** 毫秒时间戳 */
  now: () => number;
}

/**
 * 玩家武器系统：拥有武器状态、投射物对象池与激光 / 闪电 / 挥砍特效计时。
 * 所有数值来自 src/data/weapons.json，行为与拆分前完全一致。
 */
export class WeaponsSystem {
  private readonly weapons = new Map<string, WeaponState>();
  private readonly projs: Proj[] = [];
  private readonly projPool: ObjectPool<Phaser.GameObjects.Image>;

  private lightningPts: { x: number; y: number }[] = [];
  private lightningT = 0;
  private beams: { x1: number; y1: number; x2: number; y2: number }[] = [];
  private beamT = 0;
  private arcT = 0;
  private arcData = { r: 0, a0: 0, a1: 0 };
  /** 冰霜回响与激光灼痕：低频状态，用数组持有即可 */
  private readonly frostEcho: FrostEcho[] = [];
  private readonly burnZones: BurnZone[] = [];
  /** 当前伤害归属的武器：所有命中都经 hit() 累计到它身上 */
  private active: WeaponState | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: WeaponsHost
  ) {
    this.projPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('bullet')), hideSprite);
  }

  /** 当前持有的武器（HUD / 升级卡池读取） */
  list(): WeaponState[] {
    return [...this.weapons.values()];
  }

  get(id: string): WeaponState | undefined {
    return this.weapons.get(id);
  }

  /** 伤害统一出口：结算实际伤害后，记到当前归属武器的总伤害上 */
  private hit(e: Enemy, dmg: number): void {
    const real = this.host.dealDamage(e, dmg);
    if (this.active && real > 0) this.active.dealt += real;
  }

  /** 升级卡池需要的武器视图 */
  views(): { id: string; tracks: number[] }[] {
    return this.list().map((w) => ({ id: w.def.id, tracks: [...w.trackLv] }));
  }

  add(id: string): void {
    const def = WEAPONS.find((w) => w.id === id);
    if (!def || this.weapons.has(id)) return;
    const state: WeaponState = {
      def,
      trackLv: def.tracks.map(() => 0),
      cur: def.base,
      timer: 0.25,
      angle: 0,
      blades: [],
      dealt: 0,
      time: 0,
    };
    this.weapons.set(id, state);
    if (id === 'orbit') this.syncBlades(state, def.base.count ?? 2);
  }

  /**
   * 某条升级轨升一级并重新结算数值。
   * 任意两条轨满级时自动进化，返回进化名（未触发返回 null）。
   */
  levelUp(weaponId: string, trackId: string): string | null {
    const w = this.weapons.get(weaponId);
    const index = w ? w.def.tracks.findIndex((t) => t.id === trackId) : -1;
    if (!w || index < 0) return null;
    const track = w.def.tracks[index];
    if (w.trackLv[index] >= track.levels.length) return null;
    w.trackLv[index] += 1;
    this.refresh(w);
    return this.tryEvolve(w);
  }

  /** 满级特效自动触发：两条轨满级且尚未进化时直接生效 */
  private tryEvolve(w: WeaponState): string | null {
    if (w.evo) return null;
    const evo = EVOLUTION_BY_WEAPON.get(w.def.id);
    if (!evo || maxedTracks(w.def, w.trackLv) < EVO_TRACKS_REQUIRED) return null;
    w.evo = evo.effects;
    w.evoName = evo.name;
    this.refresh(w);
    return evo.name;
  }

  /** 轨道等级 + 进化效果落到当前数值，环绕武器同步刀片数量 */
  private refresh(w: WeaponState): void {
    w.cur = resolveWeapon(w.def, w.trackLv, w.evo);
    if (w.def.id === 'orbit') this.syncBlades(w, w.cur.count ?? 2);
  }

  /** 重开一局：投射物回池、刀片销毁、武器与特效计时清空 */
  reset(): void {
    for (const p of this.projs) this.projPool.release(p.spr);
    this.projs.length = 0;
    for (const w of this.weapons.values()) for (const b of w.blades) b.destroy();
    this.weapons.clear();
    this.lightningPts.length = 0;
    this.lightningT = 0;
    this.beams.length = 0;
    this.beamT = 0;
    this.arcT = 0;
    this.arcData = { r: 0, a0: 0, a1: 0 };
    this.frostEcho.length = 0;
    this.burnZones.length = 0;
    this.active = null;
  }

  /** 切换皮肤：投射物与刀片 / 无人机换贴图并重设混合模式 */
  applyTheme(): void {
    for (const p of this.projs) p.spr.setTexture(this.host.tex(p.baseTex)).setBlendMode(this.host.blendMode());
    for (const w of this.weapons.values()) {
      const tex = w.def.id === 'drone' ? 'drone' : 'blade';
      for (const b of w.blades) b.setTexture(this.host.tex(tex)).setBlendMode(this.host.blendMode());
    }
  }

  /** 每帧推进开火计时与投射物飞行 */
  update(dt: number): void {
    this.updateEchoes(dt);
    this.updateBurn(dt);
    this.updateWeapons(dt);
    this.updateProjectiles(dt);
  }

  /** 冰霜回响：延迟到点后在原位置再爆一次 */
  private updateEchoes(dt: number): void {
    for (let i = this.frostEcho.length - 1; i >= 0; i--) {
      const e = this.frostEcho[i];
      e.t -= dt;
      if (e.t > 0) continue;
      this.frostEcho.splice(i, 1);
      this.active = e.owner ?? null;
      this.frostPulse(e.x, e.y, e.radius, e.dmg, e.slow, e.slowDur);
    }
    this.active = null;
  }

  /** 激光灼痕：按 0.25 秒一跳结算路径范围伤害 */
  private updateBurn(dt: number): void {
    for (let i = this.burnZones.length - 1; i >= 0; i--) {
      const z = this.burnZones[i];
      z.t -= dt;
      z.tick -= dt;
      if (z.tick <= 0) {
        z.tick += 0.25;
        this.active = z.owner ?? null;
        this.burnTick(z);
      }
      if (z.t <= 0) this.burnZones.splice(i, 1);
    }
    this.active = null;
  }

  private burnTick(z: BurnZone): void {
    const cos = Math.cos(z.ang);
    const sin = Math.sin(z.ang);
    const cx = z.x + cos * (z.range / 2);
    const cy = z.y + sin * (z.range / 2);
    this.host.hash().forEachNear(cx, cy, z.range / 2 + 60, (e) => {
      if (e.hp <= 0) return;
      const t = Phaser.Math.Clamp((e.x - z.x) * cos + (e.y - z.y) * sin, 0, z.range);
      const px = z.x + cos * t;
      const py = z.y + sin * t;
      if (Math.hypot(e.x - px, e.y - py) > z.width + e.radius) return;
      this.hit(e, z.dps * 0.25);
    });
  }

  /** 激光 / 闪电 / 挥砍光弧的逐帧绘制 */
  draw(gfx: Phaser.GameObjects.Graphics, arcGfx: Phaser.GameObjects.Graphics, dt: number): void {
    gfx.clear();
    if (this.beamT > 0) {
      this.beamT -= dt;
      const ba = Math.max(0, this.beamT / 0.2);
      // 青绿三光柱：外圈扩散、中段主色、核心高亮，形成可读的呼吸感
      for (const b of this.beams) {
        gfx.lineStyle(26, 0x2ee6a8, ba * 0.16).lineBetween(b.x1, b.y1, b.x2, b.y2);
        gfx.lineStyle(11, 0x5cffe8, ba * 0.42).lineBetween(b.x1, b.y1, b.x2, b.y2);
        gfx.lineStyle(4, 0xffffff, ba).lineBetween(b.x1, b.y1, b.x2, b.y2);
      }
    }
    if (this.lightningT > 0) {
      this.lightningT -= dt;
      const alpha = Math.max(0, this.lightningT / 0.13);
      const pts = this.lightningPts;
      if (pts.length > 1) {
        const zig: { x: number; y: number }[] = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          zig.push({
            x: (a.x + b.x) / 2 + (Math.random() - 0.5) * 20,
            y: (a.y + b.y) / 2 + (Math.random() - 0.5) * 20,
          });
          zig.push(b);
        }
        const drawBolt = (width: number, color: number, a: number): void => {
          gfx.lineStyle(width, color, a);
          gfx.beginPath();
          gfx.moveTo(zig[0].x, zig[0].y);
          for (let i = 1; i < zig.length; i++) gfx.lineTo(zig[i].x, zig[i].y);
          gfx.strokePath();
        };
        // 紫色三层光晕：外层放电、中层电浆、内层白芯
        drawBolt(16, 0xa26bff, alpha * 0.2);
        drawBolt(8, 0xc4a2ff, alpha * 0.45);
        drawBolt(3, 0xffffff, alpha);
      }
    }

    arcGfx.clear();
    if (this.arcT > 0) {
      this.arcT -= dt;
      const alpha = Math.max(0, this.arcT / 0.14);
      const p = this.host.playerPos();
      const ar = this.arcData.r * 0.8;
      // 先铺一层大范围光晕，再叠一道高亮刃光，让挥砍在密集怪群里也读得出来
      arcGfx.lineStyle(26, 0xffd166, alpha * 0.25);
      arcGfx.beginPath();
      arcGfx.arc(p.x, p.y, ar, this.arcData.a0, this.arcData.a1);
      arcGfx.strokePath();
      arcGfx.lineStyle(12, 0xffffff, alpha * 0.9);
      arcGfx.beginPath();
      arcGfx.arc(p.x, p.y, ar, this.arcData.a0, this.arcData.a1);
      arcGfx.strokePath();
    }
  }

  private syncBlades(w: WeaponState, count: number): void {
    const drone = w.def.id === 'drone';
    while (w.blades.length < count) {
      w.blades.push(
        this.scene.add
          .image(0, 0, this.host.tex(drone ? 'drone' : 'blade'))
          .setDepth(8)
          .setScale(drone ? 1.1 : 1.5)
          .setBlendMode(this.host.blendMode())
      );
      if (drone) {
        if (!w.drift) w.drift = [];
        w.drift.push({ x: 0, y: 0, tx: 0, ty: 0, t: 0, ready: false });
      }
    }
    while (w.blades.length > count) {
      w.blades.pop()?.destroy();
      if (drone) w.drift?.pop();
    }
  }

  private updateWeapons(dt: number): void {
    for (const w of this.weapons.values()) {
      this.active = w;
      // 持有时间即 DPS 的分母：只要本帧在跑就算一次有效使用
      w.time += dt;
      const lv = w.cur;
      if (w.def.id === 'orbit') {
        this.updateOrbit(w, lv, dt);
        continue;
      }
      if (w.def.id === 'drone') {
        this.updateDrone(w, lv, dt);
        continue;
      }
      w.timer -= dt;
      if (w.timer > 0) continue;
      if (this.fire(w, lv)) {
        w.timer = lv.cd * this.host.cdMul();
        sfx.play('shoot');
      }
    }
    this.active = null;
  }

  private nearestEnemy(x: number, y: number, range: number, exclude?: Set<Enemy>): Enemy | null {
    let best: Enemy | null = null;
    let bestD = range * range;
    this.host.hash().forEachNear(x, y, range, (e) => {
      if (e.hp <= 0) return;
      if (exclude && exclude.has(e)) return;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    });
    return best;
  }

  private fire(w: WeaponState, lv: WeaponLevel): boolean {
    switch (w.def.id) {
      case 'dagger':
        return this.fireDagger(lv);
      case 'spread':
        return this.fireSpread(lv);
      case 'fireball':
        return this.fireFireball(lv);
      case 'chain':
        return this.fireChain(lv);
      case 'frost':
        return this.fireFrost(lv);
      case 'sword':
        return this.fireSword(lv);
      case 'laser':
        return this.fireLaser(lv);
      case 'boomerang':
        return this.fireBoomerang(lv);
      case 'mine':
        return this.fireMine(lv);
      case 'missile':
        return this.fireMissile(lv, !!w.evo);
      default:
        return false;
    }
  }

  /** 正面扇形内最近的敌人：飞刀只打身前，身后敌人不索敌 */
  private nearestEnemyInArc(x: number, y: number, range: number, facing: number, half: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD = range * range;
    this.host.hash().forEachNear(x, y, range, (e) => {
      if (e.hp <= 0) return;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d >= bestD) return;
      const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(e.y - y, e.x - x) - facing));
      if (diff > half) return;
      bestD = d;
      best = e;
    });
    return best;
  }

  private fireDagger(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    const half = Phaser.Math.DegToRad(lv.arc ?? 90) / 2;
    const target = this.nearestEnemyInArc(p.x, p.y, lv.range * this.host.areaMul(), this.host.facing(), half);
    if (!target) return false;
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    const count = lv.count ?? 1;
    for (let i = 0; i < count; i++) {
      const off = count > 1 ? (i - (count - 1) / 2) * 0.07 : 0;
      this.spawnProj('dagger', base + off, lv, lv.dmg, (lv.pierce ?? 0) + this.host.bonusPierce(), 6);
      // 链杀追击：这把飞刀击杀后还能转向下一个目标
      this.projs[this.projs.length - 1].chainKill = lv.chainKill ?? 0;
    }
    return true;
  }

  private fireSpread(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    const target = this.nearestEnemy(p.x, p.y, lv.range * this.host.areaMul());
    if (!target) return false;
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    const count = lv.count ?? 5;
    const total = lv.spread ?? 0.62;
    for (let i = 0; i < count; i++) {
      // 扇形均分后再叠加 ±0.12 弧度的随机偏移，弹道不会像尺子量过一样整齐
      const jitter = (Math.random() - 0.5) * 0.24;
      const ang = base + (i / (count - 1) - 0.5) * total + jitter;
      this.spawnProj('shuriken', ang, lv, lv.dmg, (lv.pierce ?? 0) + this.host.bonusPierce(), 6);
    }
    return true;
  }

  private fireFireball(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    const target = this.nearestEnemy(p.x, p.y, lv.range * this.host.areaMul());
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
      this.spawnProj('fireball', ang, lv, lv.dmg, 0, 9, (lv.aoe ?? 80) * circleRadiusMul(this.host.areaMul()), speed, life);
      const proj = this.projs[this.projs.length - 1];
      proj.ground = true;
    }
    return true;
  }

  /** 各武器签名拖尾色：固定配色，不随主题漂移 */
  private projColor(texture: string): number {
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
      case 'mine':
        return WEAPON_FX.trailMine;
      case 'dagger':
        return WEAPON_FX.trailDagger;
      default:
        return WEAPON_FX.trailDefault;
    }
  }

  /** 从玩家位置沿角度开火 */
  private spawnProj(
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
    const p = this.host.playerPos();
    this.spawnProjAt(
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

  /** 从任意坐标开火：无人机与导弹分裂都走这里 */
  private spawnProjAt(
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
    const color = this.projColor(texture);
    const spr = this.projPool.acquire();
    spr
      .setTexture(this.host.tex(texture))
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
          : texture === 'droneshot'
            ? 1.15
            : texture === 'missile'
              ? 1.2
              : 1.25
      )
      .setBlendMode(this.host.blendMode());

    const life = lifeOverride ?? (lv.range * this.host.areaMul()) / speed;
    this.projs.push({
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
      owner: this.active ?? undefined,
      baseTex: texture,
    });
  }

  private updateProjectiles(dt: number): void {
    const p0 = this.host.playerPos();
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      this.active = p.owner ?? null;
      p.life -= dt;

      // 回旋镖：飞到一半后折返追击角色当前位置；折返段可再命中一次并吃双段加成
      if (p.boomerang && !p.returned && p.life < p.maxLife * 0.5) {
        p.returned = true;
        p.hit.clear();
        if (p.returnBonus) p.dmg *= 1 + p.returnBonus;
      }
      if (p.boomerang && p.returned) {
        const dx = p0.x - p.x;
        const dy = p0.y - p.y;
        const dd = Math.hypot(dx, dy) || 1;
        const sp = Math.hypot(p.vx, p.vy);
        p.vx = (dx / dd) * sp;
        p.vy = (dy / dd) * sp;
      }

      // 追踪导弹：目标死亡或丢失时重新索敌，按最大转向角速度咬上去
      if (p.homing) {
        if (!p.target || p.target.hp <= 0) {
          p.target = this.nearestEnemy(p.x, p.y, 360) ?? undefined;
        }
        if (p.target) {
          const cur = Math.atan2(p.vy, p.vx);
          const want = Math.atan2(p.target.y - p.y, p.target.x - p.x);
          const maxTurn = (p.turn ?? 4) * dt;
          const na = cur + Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - cur), -maxTurn, maxTurn);
          const sp = Math.hypot(p.vx, p.vy);
          p.vx = Math.cos(na) * sp;
          p.vy = Math.sin(na) * sp;
          p.spr.setRotation(na);
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spr.setPosition(p.x, p.y);
      if (!p.homing) p.spr.setRotation(p.spr.rotation + p.spin * dt);
      // 导弹蓄势：飞行中每 0.5 秒叠 1 层，命中时按层数加伤
      if (p.homing && p.chargeMax) p.chargeT = (p.chargeT ?? 0) + dt;

      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = 0.04;
        this.host.fx.trail(p.x, p.y, p.color);
      }

      if (p.life <= 0) {
        if (p.aoe > 0) {
          this.explode(p.x, p.y, p.aoe, p.dmg);
          // 链式引爆：本次爆炸把范围内的其他地雷一起点着
          if (p.chainMul && p.chainMul > 1) this.chainMines(p);
        }
        // 接镖：回旋镖回到手上时压缩剩余冷却
        if (p.boomerang && p.catchCd && p.owner) p.owner.timer *= p.catchCd;
        this.projPool.release(p.spr);
        this.projs.splice(i, 1);
        continue;
      }

      // 定点延迟弹体只等引信，不参与接触命中；等待期间做红橙脉冲提示
      if (p.timed) {
        const k = 1 + Math.sin((p.maxLife - p.life) * 14) * 0.12;
        p.spr.setScale(1.1 * k).setTint(0xffc06a);
        continue;
      }

      // 落点弹体只等飞行时间，途中不触发接触爆炸
      if (p.ground) continue;

      let done = false;
      let swapped = false;
      this.host.hash().forEachNear(p.x, p.y, 40, (e) => {
        if (done || swapped || e.hp <= 0 || p.hit.has(e)) return;
        const rr = p.radius + e.radius;
        if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > rr * rr) return;
        p.hit.add(e);
        if (p.aoe > 0) {
          this.explode(p.x, p.y, p.aoe, p.dmg);
          done = true;
          return;
        }
        this.hit(e, p.dmg * this.chargeBonus(p));
        if (p.split) this.splitMissile(p.x, p.y, p.splitDmg ?? p.dmg * 0.45, p.splitAoe ?? 60);
        // 连追：命中后不消失，直接转向下一个目标
        if ((p.retarget ?? 0) > 0) {
          const next = this.nearestEnemy(p.x, p.y, 360, p.hit);
          if (next) {
            p.retarget = (p.retarget ?? 0) - 1;
            p.target = next;
            p.chargeT = 0;
            p.life = Math.max(p.life, 0.6);
            p.maxLife = Math.max(p.maxLife, p.life);
            swapped = true;
            return;
          }
        }
        // 链杀追击：击杀后飞刀转向下一个目标，伤害减半
        if ((p.chainKill ?? 0) > 0 && e.hp <= 0) {
          const next = this.nearestEnemy(p.x, p.y, 360, p.hit);
          if (next) {
            p.chainKill = (p.chainKill ?? 0) - 1;
            const ang = Math.atan2(next.y - p.y, next.x - p.x);
            const sp = Math.hypot(p.vx, p.vy);
            p.vx = Math.cos(ang) * sp;
            p.vy = Math.sin(ang) * sp;
            p.dmg *= 0.5;
            p.life = Math.max(p.life, 0.45);
            p.maxLife = Math.max(p.maxLife, p.life);
            swapped = true;
            return;
          }
        }
        if (p.pierce > 0) p.pierce -= 1;
        else done = true;
      });

      if (done) {
        this.projPool.release(p.spr);
        this.projs.splice(i, 1);
      }
    }
    this.active = null;
  }

  private explode(x: number, y: number, radius: number, dmg: number): void {
    this.host.fx.ring(x, y, radius, WEAPON_FX.explode);
    this.host.addHitstop(0.035, 120);
    for (let i = 0; i < 6; i++) {
      this.host.fx.spark(x, y, WEAPON_FX.explodeSpark, 1.1, 0.3);
    }
    sfx.play('explode');
    this.host.hash().forEachNear(x, y, radius, (e) => {
      if (e.hp <= 0) return;
      if ((e.x - x) ** 2 + (e.y - y) ** 2 <= (radius + e.radius) ** 2) {
        this.hit(e, dmg);
      }
    });
  }

  /** 导弹蓄势加成：每 0.5 秒 1 层，每层 +5%，不超过层数上限 */
  private chargeBonus(p: Proj): number {
    if (!p.chargeMax || p.chargeMax <= 0) return 1;
    const stacks = Math.min(p.chargeMax, Math.floor((p.chargeT ?? 0) / 0.5));
    return 1 + stacks * 0.05;
  }

  /** 链式引爆：把连锁半径内的其他地雷引信直接归零 */
  private chainMines(src: Proj): void {
    const r = src.aoe * (src.chainMul ?? 1);
    for (const o of this.projs) {
      if (o === src || o.baseTex !== 'mine' || o.life <= 0.02) continue;
      if ((o.x - src.x) ** 2 + (o.y - src.y) ** 2 <= r * r) o.life = 0.01;
    }
  }

  private fireChain(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    let cur = this.nearestEnemy(p.x, p.y, lv.range * this.host.areaMul());
    if (!cur) return false;

    const hitSet = new Set<Enemy>();
    hitSet.add(cur);
    const pts: { x: number; y: number }[] = [
      { x: p.x, y: p.y },
      { x: cur.x, y: cur.y },
    ];
    this.hit(cur, lv.dmg);

    let jumps = lv.jumps ?? 2;
    let hop = 0;
    while (jumps-- > 0) {
      const next = this.nearestEnemy(cur.x, cur.y, lv.jumpRange ?? 160, hitSet);
      if (!next) break;
      hitSet.add(next);
      pts.push({ x: next.x, y: next.y });
      hop += 1;
      this.hit(next, lv.dmg * chainHopMul(hop));
      cur = next;
    }

    this.lightningPts = pts;
    this.lightningT = 0.13;
    // 末端爆裂：跳跃结束时在落点补一发范围爆炸
    if (lv.burst && lv.burst > 0) this.explode(cur.x, cur.y, lv.burst, lv.dmg * 0.6);
    return true;
  }

  /** 冰霜脉冲本体：范围伤害 + 减速。回响复用同一套表现与结算 */
  private frostPulse(x: number, y: number, radius: number, dmg: number, slow: number, slowDur: number): void {
    // 冰蓝双波纹 + 菱形冰晶，强化控场武器的范围读数
    this.host.fx.ring(x, y, radius, 0x9fe8ff);
    this.host.fx.ring(x, y, radius * 0.62, 0xd8f6ff);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.host.fx.spark(x + Math.cos(a) * radius * 0.82, y + Math.sin(a) * radius * 0.82, 0xd8f6ff, 0.9, 0.32);
    }
    this.host.hash().forEachNear(x, y, radius, (e) => {
      if (e.hp <= 0) return;
      if ((e.x - x) ** 2 + (e.y - y) ** 2 > (radius + e.radius) ** 2) return;
      e.slowUntil = this.host.now() + slowDur * 1000;
      e.slowMul = 1 - slow;
      this.hit(e, dmg);
    });
  }

  private fireFrost(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    // 全圆新星半径属于 AOE：全局射程卡只按提升量的 25% 折算，避免半径叠到屏幕级
    const radius = lv.range * circleRadiusMul(this.host.areaMul());
    const slow = lv.slow ?? 0.35;
    const slowDur = lv.slowDur ?? 1.6;
    this.frostPulse(p.x, p.y, radius, lv.dmg, slow, slowDur);
    // 回响：2 秒后在原位置再爆一次，伤害按回响比例结算
    if (lv.echo && lv.echo > 0) {
      this.frostEcho.push({
        t: 2,
        x: p.x,
        y: p.y,
        radius,
        dmg: lv.dmg * lv.echo,
        slow,
        slowDur,
        owner: this.active ?? undefined,
      });
    }
    return true;
  }

  private fireSword(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    // 挥砍扇形半径属于 AOE：全局射程卡只按提升量的 25% 折算
    const range = lv.range * circleRadiusMul(this.host.areaMul());
    // 自动朝最近的敌人挥砍，而不是固定朝向
    const target = this.nearestEnemy(p.x, p.y, range + 60);
    if (target) this.host.setFacing(Math.atan2(target.y - p.y, target.x - p.x));
    const facing = this.host.facing();
    const half = Phaser.Math.DegToRad(lv.arc ?? 100) / 2;
    this.host.hash().forEachNear(p.x, p.y, range, (e) => {
      if (e.hp <= 0) return;
      const x = e.x - p.x;
      const y = e.y - p.y;
      const d = Math.hypot(x, y);
      if (d > range + e.radius) return;
      const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(y, x) - facing));
      if (diff > half) return;
      this.hit(e, lv.dmg);
      if (e.hp > 0 && d > 0) {
        e.x += (x / d) * 8;
        e.y += (y / d) * 8;
      }
    });
    this.arcT = 0.14;
    this.arcData = { r: range, a0: facing - half, a1: facing + half };
    return true;
  }

  private fireLaser(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    const target = this.nearestEnemy(p.x, p.y, lv.range * this.host.areaMul());
    if (!target) return false;
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    const count = lv.count ?? 1;
    const range = lv.range * this.host.areaMul();
    const width = lv.width ?? 20;
    this.beams.length = 0;
    for (let i = 0; i < count; i++) {
      const ang = base + (i - (count - 1) / 2) * 0.22;
      const ex = p.x + Math.cos(ang) * range;
      const ey = p.y + Math.sin(ang) * range;
      this.beams.push({ x1: p.x, y1: p.y, x2: ex, y2: ey });
      this.host.hash().forEachNear((p.x + ex) / 2, (p.y + ey) / 2, range / 2 + 60, (e) => {
        if (e.hp <= 0) return;
        const t = Phaser.Math.Clamp((e.x - p.x) * Math.cos(ang) + (e.y - p.y) * Math.sin(ang), 0, range);
        const px = p.x + Math.cos(ang) * t;
        const py = p.y + Math.sin(ang) * t;
        if (Math.hypot(e.x - px, e.y - py) > width + e.radius) return;
        this.hit(e, lv.dmg);
      });
      // 灼痕：沿光束留下持续伤害区域，每秒 40% 激光伤害
      if (lv.burn && lv.burn > 0) {
        this.burnZones.push({
          x: p.x,
          y: p.y,
          ang,
          range,
          width,
          dps: lv.dmg * 0.4,
          t: lv.burn,
          tick: 0.25,
          owner: this.active ?? undefined,
        });
      }
    }
    this.beamT = 0.2;
    return true;
  }

  private fireBoomerang(lv: WeaponLevel): boolean {
    // 不索敌：始终朝玩家朝向的反方向掷出，折返时扫回身前
    const base = this.host.facing() + Math.PI;
    const count = lv.count ?? 1;
    const speed = lv.speed ?? 540;
    const life = (2 * lv.range * this.host.areaMul()) / speed;
    for (let i = 0; i < count; i++) {
      this.spawnProj('boomerang', base + (i - (count - 1) / 2) * 0.4, lv, lv.dmg, 99, 12, 0, speed, life, true);
      const proj = this.projs[this.projs.length - 1];
      // 双段：折返段加伤；接镖：回手时压缩剩余冷却
      proj.returnBonus = lv.secondHit ?? 0;
      proj.catchCd = lv.catchCd;
    }
    return true;
  }

  private fireMine(lv: WeaponLevel): boolean {
    const p = this.host.playerPos();
    const count = lv.count ?? 1;
    const range = (lv.range ?? 120) * this.host.areaMul();
    // 地雷爆炸半径属于 AOE：全局射程卡只按提升量的 25% 折算
    const aoe = (lv.aoe ?? 150) * circleRadiusMul(this.host.areaMul());
    const fuse = lv.fuse ?? 1.25;
    // 不索敌：在玩家周围随机取点布雷，不再锁定敌人位置
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = range * (0.35 + Math.random() * 0.65);
      this.spawnMine(p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist, lv.dmg, aoe, fuse, lv.chainDet ?? 0);
    }
    return count > 0;
  }

  private fireMissile(lv: WeaponLevel, split: boolean): boolean {
    const p = this.host.playerPos();
    const target = this.nearestEnemy(p.x, p.y, lv.range * this.host.areaMul());
    if (!target) return false;
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    this.spawnProj('missile', base, lv, lv.dmg, 0, 8);
    const proj = this.projs[this.projs.length - 1];
    proj.homing = true;
    proj.turn = 4;
    proj.target = target;
    // 蓄势：飞行中叠层加伤；连追：命中后转向下一个目标
    proj.chargeMax = lv.chargeMax ?? 0;
    proj.retarget = lv.retarget ?? 0;
    // 进化「蜂群导弹」：命中后分裂出 3 枚带小范围爆炸的追踪子弹
    if (split) {
      proj.split = true;
      proj.splitDmg = lv.dmg * 0.45;
      proj.splitAoe = 60;
    }
    return true;
  }

  private splitMissile(x: number, y: number, dmg: number, aoe: number): void {
    const chosen = new Set<Enemy>();
    for (let i = 0; i < 3; i++) {
      const target = this.nearestEnemy(x, y, 360, chosen) ?? this.nearestEnemy(x, y, 360);
      if (!target) break;
      chosen.add(target);
      const ang = Math.atan2(target.y - y, target.x - x);
      const lv: WeaponLevel = { dmg, cd: 1, range: 360, speed: 380, count: 1 };
      this.spawnProjAt('missile', x, y, ang, lv, dmg, 0, 7, aoe, 380, 1.4);
      const mini = this.projs[this.projs.length - 1];
      mini.homing = true;
      mini.turn = 6;
      mini.target = target;
    }
  }

  private spawnMine(x: number, y: number, dmg: number, aoe: number, fuse: number, chainMul: number): void {
    const spr = this.projPool.acquire();
    spr
      .setTexture(this.host.tex('mine'))
      .setPosition(x, y)
      .setDepth(6)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .setRotation(0)
      .setScale(1.1)
      .clearTint()
      .setBlendMode(Phaser.BlendModes.NORMAL);
    this.projs.push({
      spr,
      x,
      y,
      vx: 0,
      vy: 0,
      dmg,
      pierce: 0,
      radius: 14,
      life: fuse,
      maxLife: fuse,
      aoe,
      hit: new Set<Enemy>(),
      trailT: 99,
      color: 0xffb066,
      boomerang: false,
      spin: 0,
      timed: true,
      chainMul,
      owner: this.active ?? undefined,
      baseTex: 'mine',
    });
  }

  /** 随身无人机：在玩家身边随机漂移（不走远、不旋转），各自锁定最近的敌人射击 */
  private updateDrone(w: WeaponState, lv: WeaponLevel, dt: number): void {
    const count = lv.count ?? 2;
    this.syncBlades(w, count);
    const p = this.host.playerPos();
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
    const range = lv.range * this.host.areaMul();
    const chosen = new Set<Enemy>();
    let fired = false;
    for (let i = 0; i < count; i++) {
      const d = drift[i];
      const target = this.nearestEnemy(d.x, d.y, range, chosen) ?? this.nearestEnemy(d.x, d.y, range);
      if (!target) break;
      chosen.add(target);
      const ang = Math.atan2(target.y - d.y, target.x - d.x);
      this.spawnProjAt('droneshot', d.x, d.y, ang, lv, lv.dmg, 0, 6, 0, 720);
      fired = true;
    }
    if (fired) {
      w.timer = lv.cd * this.host.cdMul();
      sfx.play('shoot');
    }
  }

  private updateOrbit(w: WeaponState, lv: WeaponLevel, dt: number): void {
    // 环绕角速度 4.2 rad/s（原 2.8 的 1.5 倍）
    w.angle += 4.2 * dt;
    const p = this.host.playerPos();
    // 环绕半径按全局射程卡提升量的 50% 折算，避免刀刃被甩出屏幕
    const radius = lv.range * orbitRadiusMul(this.host.areaMul());
    const count = lv.count ?? 2;
    const width = lv.width ?? 26;
    const bladeR = width / 2;
    this.syncBlades(w, count);
    const now = this.host.now();
    for (let i = 0; i < count; i++) {
      const a = w.angle + (i * Math.PI * 2) / count;
      const bx = p.x + Math.cos(a) * radius;
      const by = p.y + Math.sin(a) * radius;
      const blade = w.blades[i];
      blade.setPosition(bx, by).setRotation(a).setScale(1.5 * (width / 26));
      this.host.hash().forEachNear(bx, by, bladeR + 40, (e) => {
        if (e.hp <= 0 || e.orbitUntil > now) return;
        const rr = bladeR + e.radius;
        if ((e.x - bx) ** 2 + (e.y - by) ** 2 > rr * rr) return;
        // 环绕刀刃的再次命中间隔同样吃攻速加成，与其它武器的冷却保持一致
        e.orbitUntil = now + lv.cd * 1000 * this.host.cdMul();
        this.hit(e, lv.dmg);
      });
    }
  }
}
