import Phaser from 'phaser';
import type { Enemy, Proj, VortexZone, WeaponState } from './entities';
import type { WeaponImplId, WeaponLevel, WeaponMod } from './types';
import { EVOLUTION_BY_WEAPON, WEAPONS } from './config';
import {
  damageFxIntensity,
  homingTargetWins,
  resolveWeapon,
  trackLevelSum,
  vortexPullScale,
  vortexPullStep,
} from './rules';
import { EVO_LEVELS_REQUIRED, HIT_QUERY_PAD } from './constants';
import { WEAPON_FX } from './theme';
import { EVO_GOLD, WEAPON_EVO_COLOR, WEAPON_HIT_COLOR } from './tables/weaponVisuals';
import { ObjectPool, hideSprite } from './pool';
import type { FxSystem } from './fx';
import type { SpatialHash } from './spatial';
import { sfx } from '../audio/sfx';
import {
  aoeDamage,
  fireBallista,
  fireBoomerang,
  fireChain,
  fireDagger,
  fireFireball,
  fireFrost,
  frostPulse,
  fireMachineGun,
  fireMine,
  fireMissile,
  fireSpread,
  fireVortex,
  attackBurst,
  chainMines,
  chargeBonus,
  explodeFire,
  explodeMine,
  impactBallista,
  updateDrone,
  updateOrbit,
} from './weaponsFire';
import type { WeaponsCore } from './weaponsFire';
import { drawWeapons } from './weaponsDraw';

/** 冰霜回响：延迟 2 秒在原地点第二发脉冲 */
export interface FrostEcho {
  t: number;
  x: number;
  y: number;
  radius: number;
  dmg: number;
  slow: number;
  slowDur: number;
  owner?: WeaponState;
}

/** 爆炸粒子类型：光团 / 光带 / 星形火星 / 圆点 / 冰晶 / 钢片 / 定向光条 / 冰针 / 雪花 / 十字 */
export type BurstPartKind =
  'glow' | 'halo' | 'spark' | 'dot' | 'shard' | 'plate' | 'streak' | 'spike' | 'snow' | 'cross';

/** 爆炸粒子：生成时定好方向、速度与寿命，绘制期按闭式位移推进 */
export interface BurstPart {
  kind: BurstPartKind;
  /** 粒子颜色 */
  color: number;
  /** 指向角度（弧度），向外粒子兼作发射方向 */
  ang: number;
  /** 初速（像素 / 秒） */
  sp: number;
  /** 速度衰减（1/秒）：越大越快停住 */
  drag: number;
  /** 尺寸（像素） */
  size: number;
  /** 起飞延迟（秒） */
  delay: number;
  /** 自转速度（弧度 / 秒） */
  spin: number;
  /** 单体寿命（秒），超过后不再绘制 */
  life: number;
  /** 初始透明度，生命末期线性淡出 */
  alpha: number;
  /** 半径起止：光团 / 光带 / 雪花 / 冰针 / 光条用 */
  r0: number;
  r1: number;
  /** 长度：十字 / 光条用 */
  len: number;
  /** 起点距离：外圈雪花与向内吸附的冰粒用 */
  dist0: number;
  /** 是否从 dist0 向中心收（霜爆吸冰粒） */
  inward: boolean;
}

/** 一次性 AOE 形状：只影响视觉，伤害半径由 explode 系列方法结算 */
export interface BurstFx {
  kind: 'fire' | 'mine' | 'mineDrop' | 'volt' | 'frost' | 'frostEcho' | 'pierce';
  x: number;
  y: number;
  r: number;
  /** 剩余时间 / 总时长（秒） */
  t: number;
  max: number;
  /** 电弧放射折线：生成时固定，避免逐帧随机抖动变成噪点 */
  paths?: { x: number; y: number }[][];
  /** 有向冲击（重弩凿击痕）的方向弧度 */
  ang?: number;
  /** 径向抛射的碎片：只向外飞散，不带重力与向上偏置 */
  parts?: BurstPart[];
  /** 覆盖主色（火球进化后的强调色） */
  color?: number;
}

/** 武器系统依赖：场景注入玩家位置、空间索引、伤害结算与全局属性倍率 */
export interface WeaponsHost {
  /** 按逻辑键取当前主题贴图 key */
  tex: (key: string) => string;
  /** 当前主题的叠加混合模式 */
  blendMode: () => Phaser.BlendModes;
  /** 玩家当前位置（武器以玩家为原点开火） */
  playerPos: () => { x: number; y: number };
  /** 玩家当前移动速度（像素 / 秒）：布雷按朝向回推一秒前的位置 */
  playerSpeed: () => number;
  /** 当前帧重建后的空间哈希 */
  hash: () => SpatialHash<Enemy>;
  /** 表现层 */
  fx: FxSystem;
  /** 伤害结算（含暴击 / 加成倍率 / 击杀掉落），返回实际造成的伤害；color 为固定命中色，fxK 为武器自身伤害特效强度 */
  dealDamage: (e: Enemy, base: number, color?: number, fxK?: number) => number;
  /** 命中顿帧 */
  addHitstop: (sec: number, throttleMs: number) => void;
  /** 朝向：自动挥砍会临时改写玩家朝向 */
  facing: () => number;
  setFacing: (rad: number) => void;
  /** 全局属性倍率 */
  areaMul: () => number;
  cdMul: () => number;
  /** 角色对单把武器的专属倍率：只作用于该武器，缺省返回 undefined */
  weaponMod: (id: string) => WeaponMod | undefined;
  bonusPierce: () => number;
  /** 毫秒时间戳 */
  now: () => number;
  /** 随机地形阻挡：弹体是否撞上岩柱 */
  blockedAt?: (x: number, y: number, radius: number) => boolean;
}

/**
 * 每把武器的固定配色（命中 / 进化强调色）统一在 tables/weaponVisuals.ts 维护。
 */

/** 直接结算范围 / 射线伤害、不生成投射物的武器：开火时在玩家身边补一圈火花 */
const DIRECT_HIT_WEAPONS = new Set(['chain', 'frost']);

/**
 * 玩家武器系统：拥有武器状态、投射物对象池与闪电 / AOE 特效计时。
 * 所有数值来自 src/data/weapons.json，行为与拆分前完全一致。
 */
export class WeaponsSystem implements WeaponsCore {
  readonly weapons = new Map<string, WeaponState>();
  readonly projs: Proj[] = [];
  readonly projPool: ObjectPool<Phaser.GameObjects.Image>;

  lightningPts: { x: number; y: number }[] = [];
  /** 分叉闪电：链尾发散的多条电弧，与主电弧共用寿命 */
  lightningForks: { x: number; y: number }[][] = [];
  lightningT = 0;
  /** 一次性 AOE 形状：用 Graphics 绘制，避免每次爆炸新建贴图与 tween */
  readonly bursts: BurstFx[] = [];
  /** 冰霜回响：低频状态，用数组持有即可 */
  readonly frostEcho: FrostEcho[] = [];
  /** 绞肉漩涡：持续牵引 + 周期绞杀的区域 */
  readonly vortices: VortexZone[] = [];
  /** 当前伤害归属的武器：所有命中都经 hit() 累计到它身上 */
  active: WeaponState | null = null;
  /** 帧序号：环形刀刃用它区分同一段接触与新一次刀锋扫击 */
  frameSeq = 0;

  /**
   * 开火分发表：键与 types.ts 的 WEAPON_IMPL_IDS 一一对应，
   * 数据新增武器但漏写实现时会在编译期报缺键。
   */
  private readonly fireImpl: Record<WeaponImplId, (w: WeaponState, lv: WeaponLevel) => boolean> = {
    dagger: (_w, lv) => fireDagger(this, lv),
    spread: (_w, lv) => fireSpread(this, lv),
    fireball: (_w, lv) => fireFireball(this, lv),
    chain: (_w, lv) => fireChain(this, lv),
    frost: (_w, lv) => fireFrost(this, lv),
    boomerang: (_w, lv) => fireBoomerang(this, lv),
    mine: (_w, lv) => fireMine(this, lv),
    missile: (_w, lv) => fireMissile(this, lv),
    vortex: (_w, lv) => fireVortex(this, lv),
    ballista: (_w, lv) => fireBallista(this, lv),
    machinegun: (w, lv) => fireMachineGun(this, w, lv),
    // 持续型武器在 updateWeapons() 内驱动，没有单次开火
    orbit: () => false,
    drone: () => false,
  };

  constructor(
    private readonly scene: Phaser.Scene,
    readonly host: WeaponsHost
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

  /** 武器命中色：进化后换成更高亮的强调色，与卡牌升级的纯数值叠加区分开 */
  weaponColor(id: string, evolved: boolean): number | undefined {
    return evolved ? (WEAPON_EVO_COLOR[id] ?? EVO_GOLD) : WEAPON_HIT_COLOR[id];
  }

  /** 伤害统一出口：结算实际伤害后，记到当前归属武器的总伤害上 */
  hit(e: Enemy, dmg: number): void {
    const color = this.active ? this.weaponColor(this.active.def.id, !!this.active.evo) : undefined;
    // 特效强度只用武器自身伤害计算，不含局内增伤 / 暴击倍率
    const real = this.host.dealDamage(e, dmg, color, damageFxIntensity(dmg));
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
      cur: this.scaled(def.id, def.base),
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
   * 三条轨合计 8 级时自动进化，返回进化名（未触发返回 null）。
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

  /** 满级特效自动触发：三条轨合计 8 级且尚未进化时直接生效 */
  private tryEvolve(w: WeaponState): string | null {
    if (w.evo) return null;
    const evo = EVOLUTION_BY_WEAPON.get(w.def.id);
    if (!evo || trackLevelSum(w.trackLv) < EVO_LEVELS_REQUIRED) return null;
    w.evo = evo.effects;
    w.evoName = evo.name;
    this.refresh(w);
    return evo.name;
  }

  /** 轨道等级 + 进化效果落到当前数值，环绕武器同步刀片数量 */
  private refresh(w: WeaponState): void {
    w.cur = this.scaled(w.def.id, resolveWeapon(w.def, w.trackLv, w.evo));
    if (w.def.id === 'orbit') this.syncBlades(w, w.cur.count ?? 2);
  }

  /** 角色对单把武器的专属倍率：数值解析后叠乘，升级轨与进化自动继承 */
  private scaled(id: string, lv: WeaponLevel): WeaponLevel {
    const mod = this.host.weaponMod(id);
    if (!mod) return lv;
    return { ...lv, dmg: lv.dmg * (mod.dmgMul ?? 1), cd: lv.cd * (mod.cdMul ?? 1) };
  }

  /** 重开一局：投射物回池、刀片销毁、武器与特效计时清空 */
  reset(): void {
    for (const p of this.projs) this.projPool.release(p.spr);
    this.projs.length = 0;
    for (const w of this.weapons.values()) for (const b of w.blades) b.destroy();
    this.weapons.clear();
    this.lightningPts.length = 0;
    this.lightningForks.length = 0;
    this.lightningT = 0;
    this.bursts.length = 0;
    this.frostEcho.length = 0;
    this.vortices.length = 0;
    this.active = null;
  }

  /** 切换皮肤：投射物与刀片 / 无人机换贴图并重设混合模式 */
  applyTheme(): void {
    for (const p of this.projs) p.spr.setTexture(this.host.tex(p.baseTex)).setBlendMode(this.host.blendMode());
    for (const w of this.weapons.values()) {
      const tex = w.def.id === 'drone' ? (w.evo ? 'droneevo' : 'drone') : 'blade';
      for (const b of w.blades) b.setTexture(this.host.tex(tex)).setBlendMode(this.host.blendMode());
    }
  }

  /** 每帧推进开火计时与投射物飞行 */
  update(dt: number): void {
    this.frameSeq += 1;
    this.updateEchoes(dt);
    this.updateVortices(dt);
    this.updateWeapons(dt);
    this.updateProjectiles(dt);
  }

  /** 绞肉漩涡：每帧牵引范围内敌人，并按固定间隔结算绞杀伤害 */
  private updateVortices(dt: number): void {
    for (let i = this.vortices.length - 1; i >= 0; i--) {
      const z = this.vortices[i];
      z.t -= dt;
      z.spin += dt * 7;
      z.tickT -= dt;
      const hitTick = z.tickT <= 0;
      if (hitTick) z.tickT += z.tick;
      this.active = z.owner ?? null;
      this.host.hash().forEachNear(z.x, z.y, z.r + 80, (e) => {
        if (e.hp <= 0) return;
        const dx = z.x - e.x;
        const dy = z.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d > z.r + e.radius) return;
        // 牵引：首领免疫、精英半速，把怪逐步卷向中心
        const step = vortexPullStep(z.pull, vortexPullScale(e.kind, e.bossNo), dt, d);
        if (step > 0) {
          e.x += (dx / d) * step;
          e.y += (dy / d) * step;
        }
        if (hitTick) this.hit(e, z.dmg);
      });
      if (z.t <= 0) {
        // 进化「奇点」：消散瞬间坍缩，对残留范围内的敌人补一次大伤害
        if (z.collapse > 0) {
          this.active = z.owner ?? null;
          aoeDamage(this, z.x, z.y, z.r, z.dmg * z.collapse);
          // 坍缩爆发：径向火花代替硬圆环
          for (let s = 0; s < 10; s++) {
            const a = (s / 10) * Math.PI * 2;
            this.host.fx.spark(
              z.x + Math.cos(a) * z.r * 0.55,
              z.y + Math.sin(a) * z.r * 0.55,
              s % 2 === 0 ? WEAPON_FX.vortexHi : WEAPON_FX.vortex,
              1.1,
              0.26
            );
          }
        }
        this.vortices.splice(i, 1);
      }
    }
    this.active = null;
  }

  /** 冰霜回响：延迟到点后在原位置再爆一次 */
  private updateEchoes(dt: number): void {
    for (let i = this.frostEcho.length - 1; i >= 0; i--) {
      const e = this.frostEcho[i];
      e.t -= dt;
      if (e.t > 0) continue;
      this.frostEcho.splice(i, 1);
      this.active = e.owner ?? null;
      frostPulse(this, e.x, e.y, e.radius, e.dmg, e.slow, e.slowDur, true);
    }
    this.active = null;
  }

  /** 闪电 / AOE 形状的逐帧绘制（实现见 weaponsDraw.ts） */
  draw(gfx: Phaser.GameObjects.Graphics, dt: number): void {
    drawWeapons(this, gfx, dt);
  }

  syncBlades(w: WeaponState, count: number): void {
    const drone = w.def.id === 'drone';
    // 进化后的无人机换淡金贴图
    const tex = drone ? (w.evo ? 'droneevo' : 'drone') : 'blade';
    while (w.blades.length < count) {
      w.blades.push(
        this.scene.add
          .image(0, 0, this.host.tex(tex))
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
    // 进化后刀刃换用觉醒强调色（无人机已由 droneevo 贴图承担）
    const evoColor = w.evo && !drone ? (WEAPON_EVO_COLOR[w.def.id] ?? EVO_GOLD) : undefined;
    for (const b of w.blades) {
      if (evoColor !== undefined) b.setTint(evoColor);
      else b.clearTint();
    }
  }

  private updateWeapons(dt: number): void {
    for (const w of this.weapons.values()) {
      this.active = w;
      // 持有时间即 DPS 的分母：只要本帧在跑就算一次有效使用
      w.time += dt;
      const lv = w.cur;
      if (w.def.id === 'orbit') {
        updateOrbit(this, w, lv, dt);
        continue;
      }
      if (w.def.id === 'drone') {
        updateDrone(this, w, lv, dt);
        continue;
      }
      w.timer -= dt;
      if (w.timer > 0) continue;
      if (this.fire(w, lv)) {
        w.timer = lv.cd * this.host.cdMul();
        sfx.play('shoot');
        if (DIRECT_HIT_WEAPONS.has(w.def.id)) attackBurst(this, w, lv);
      }
    }
    this.active = null;
  }

  nearestEnemy(x: number, y: number, range: number, exclude?: Set<Enemy>): Enemy | null {
    let best: Enemy | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    // 查询半径外扩一个敌物体积余量，避免中心点在射程外的壮汉 / Boss 被判为不可达
    this.host.hash().forEachNear(x, y, range + HIT_QUERY_PAD, (e) => {
      if (e.hp <= 0) return;
      if (exclude && exclude.has(e)) return;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d > (range + e.radius) ** 2) return;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    });
    return best;
  }

  /** 追踪弹索敌：Boss 在场时优先咬 Boss，否则取射程内最近敌人 */
  homingTarget(x: number, y: number, range: number, exclude?: Set<Enemy>): Enemy | null {
    let best: Enemy | null = null;
    let bestBoss = false;
    let bestD = Number.POSITIVE_INFINITY;
    this.host.hash().forEachNear(x, y, range + HIT_QUERY_PAD, (e) => {
      if (e.hp <= 0) return;
      if (exclude && exclude.has(e)) return;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d > (range + e.radius) ** 2) return;
      const boss = e.bossNo > 0;
      if (!homingTargetWins(boss, d, bestBoss, bestD)) return;
      best = e;
      bestBoss = boss;
      bestD = d;
    });
    return best;
  }

  private fire(w: WeaponState, lv: WeaponLevel): boolean {
    return this.fireImpl[w.def.id](w, lv);
  }

  /** 开火迸发：在玩家身边撒一圈固定武器色火花，数量与尺寸随本次伤害提高 */
  private updateProjectiles(dt: number): void {
    const p0 = this.host.playerPos();
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      this.active = p.owner ?? null;
      p.life -= dt;
      this.steerProjectile(p, dt, p0);

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spr.setPosition(p.x, p.y);
      if (!p.homing) p.spr.setRotation(p.spr.rotation + p.spin * dt);
      // 导弹过载：未进化时飞行中每 0.25 秒叠 1 层，命中时按层数加伤；进化后命中直接满层
      if (p.homing && p.chargeMax && !p.chargeInstant) p.chargeT = (p.chargeT ?? 0) + dt;

      const fxK = p.fxK ?? 1;
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = 0.04;
        if (p.evoTrail) {
          // 进化无人机：尾迹明显加粗、加长，金色弹体在怪群里也拉得出尾巴
          this.host.fx.trail(p.x, p.y, p.color, 1.9, 0.3);
        } else {
          // 拖尾尺寸与寿命随伤害提高，后期高伤弹体在背景上更醒目
          this.host.fx.trail(p.x, p.y, p.color, 1.05 + 0.55 * (fxK - 0.6), 0.18 + 0.14 * (fxK - 0.6));
        }
      }
      // 高伤弹体飞行中额外撒固定色星火，伤害越高拖尾越浓；进化无人机固定撒金色星火
      p.glowT = (p.glowT ?? 0) - dt;
      if (!p.timed && p.glowT <= 0) {
        p.glowT = 0.16;
        if (fxK >= 1.12) this.host.fx.spark(p.x, p.y, p.color, 0.3 + 0.5 * (fxK - 0.6), 0.18);
        else if (p.evoTrail) this.host.fx.spark(p.x, p.y, p.color, 0.55, 0.24);
      }

      if (p.life <= 0) {
        if (p.aoe > 0) {
          // 落点爆炸按弹体来源使用各自的视觉签名，伤害结算完全一致
          if (p.baseTex === 'mine') explodeMine(this, p.x, p.y, p.aoe, p.dmg);
          else explodeFire(this, p.x, p.y, p.aoe, p.dmg, p.owner?.evo ? WEAPON_EVO_COLOR.fireball : undefined);
          // 链式引爆：本次爆炸把范围内的其他地雷一起点着
          if (p.chainMul && p.chainMul > 1) chainMines(this, p);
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
        p.spr.setScale(1.1 * k).setTint(p.color);
        continue;
      }

      // 落点弹体只等飞行时间，途中不触发接触爆炸
      if (p.ground) continue;

      // 岩柱阻挡：弹体撞上随机地形立即碎裂
      if (this.host.blockedAt?.(p.x, p.y, p.radius)) {
        this.host.fx.spark(p.x, p.y, p.color, 0.8, 0.22);
        this.projPool.release(p.spr);
        this.projs.splice(i, 1);
        continue;
      }

      if (this.resolveProjectileHit(p)) {
        this.projPool.release(p.spr);
        this.projs.splice(i, 1);
      }
    }
    this.active = null;
  }

  /** 弹体转向：回旋镖折返与追踪导弹寻敌 */
  private steerProjectile(p: Proj, dt: number, player: { x: number; y: number }): void {
    // 回旋镖：飞到一半后折返追击角色当前位置；折返段可再命中一次并吃双段加成
    if (p.boomerang && !p.returned && p.life < p.maxLife * 0.5) {
      p.returned = true;
      p.hit.clear();
      if (p.returnBonus) p.dmg *= 1 + p.returnBonus;
    }
    if (p.boomerang && p.returned) {
      const dx = player.x - p.x;
      const dy = player.y - p.y;
      const dd = Math.hypot(dx, dy) || 1;
      const sp = Math.hypot(p.vx, p.vy);
      p.vx = (dx / dd) * sp;
      p.vy = (dy / dd) * sp;
    }

    // 追踪导弹：目标死亡或丢失时重新索敌（Boss 优先），按最大转向角速度咬上去
    if (p.homing) {
      if (!p.target || p.target.hp <= 0) {
        p.target = this.homingTarget(p.x, p.y, 360) ?? undefined;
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
  }

  /** 接触命中结算：单帧只处理一个目标，返回 true 表示弹体耗尽 */
  private resolveProjectileHit(p: Proj): boolean {
    let done = false;
    let swapped = false;
    // 查询半径跟随命中半径按比例外扩，同时不小于「命中半径 + 敌物体积余量」，避免大体型擦边漏判
    const qr = Math.min(Math.max(p.radius * 2, p.radius + HIT_QUERY_PAD), 200);
    this.host.hash().forEachNear(p.x, p.y, qr, (e) => {
      if (done || swapped || e.hp <= 0 || p.hit.has(e)) return;
      const rr = p.radius + e.radius;
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > rr * rr) return;
      p.hit.add(e);
      if (p.aoe > 0) {
        // 接触即爆的只有自引导火球：用完整火团表现，与落点爆炸一致
        explodeFire(this, p.x, p.y, p.aoe, p.dmg, p.owner?.evo ? WEAPON_EVO_COLOR.fireball : undefined);
        done = true;
        return;
      }
      // 进化「蜂群导弹」：首个目标吃额外伤害倍率
      const firstMul = p.firstHitUsed ? 1 : (p.firstHitMul ?? 1);
      p.firstHitUsed = true;
      // 破城重弩：命中沿弹道补一道钢青凿击痕，和爆炸类武器区分开
      if (p.baseTex === 'ballista') impactBallista(this, p.x, p.y, Math.atan2(p.vy, p.vx));
      this.hit(e, p.dmg * chargeBonus(this, p) * firstMul);
      // 破城重弩：命中后施加破甲减益，刷新持续时间但不叠加
      if (p.vuln && p.vuln > 0) {
        e.vulnMul = 1 + p.vuln;
        e.vulnUntil = this.host.now() + (p.vulnDur ?? 4) * 1000;
      }
      // 连追：命中后不消失，直接转向下一个目标（Boss 优先）
      if ((p.retarget ?? 0) > 0) {
        const next = this.homingTarget(p.x, p.y, 360, p.hit);
        if (next) {
          p.retarget = (p.retarget ?? 0) - 1;
          p.target = next;
          // 过载层数跨目标保留，和连追形成正协同
          // 连追每跳伤害 ×0.65，避免 4 次全额连追把单体伤害推到标准卡之上
          p.dmg *= 0.65;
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
      else if (!p.pierceAll) done = true;
    });
    return done;
  }

  /** AOE 伤害结算：所有爆炸共用，只负责范围判定，表现由各武器自行决定 */
}
