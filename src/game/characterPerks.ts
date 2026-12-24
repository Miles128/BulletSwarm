import Phaser from 'phaser';
import { CHARACTER_BY_ID } from './config';
import type { CharacterPerk } from './types';
import type { Enemy } from './entities';
import { ObjectPool, hideSprite } from './pool';
import type { SpatialHash } from './spatial';
import type { FxSystem } from './fx';
import {
  chainTargetList,
  circleOverlap,
  createPerkClock,
  fanAngles,
  nearestTargetIndex,
  perkDamageScale,
  ringAngles,
  shouldTriggerEmber,
  stepPerkProj,
  strikePoints,
  strongestTargetIndex,
  tickPerkClock,
} from './rules';
import type { PerkClock, PerkProjMotion } from './rules';
import { sfx } from '../audio/sfx';

/** 专属特技弹体在屏上限：超出后暂停发射新弹体，避免特殊弹幕挤占性能预算 */
const PERK_PROJ_CAP = 48;
/** 弹体碰撞查询的基础余量（像素） */
const PROJ_QUERY_PAD = 48;
/** 闪电折线的淡出时长（秒） */
const BOLT_FX_TIME = 0.28;

interface PerkProj extends PerkProjMotion {
  spr: Phaser.GameObjects.Image;
  baseTex: string;
  color: number;
  dmg: number;
  radius: number;
  pierce: number;
  /** >0 表示命中或寿命结束时爆炸的半径 */
  aoe: number;
  exploded: boolean;
  hit: Set<Enemy>;
}

interface AirStrikeSlot {
  x: number;
  y: number;
  t: number;
  warn: number;
  radius: number;
  dmg: number;
  color: number;
}

export interface CharacterPerkHost {
  tex: (key: string) => string;
  blendMode: () => Phaser.BlendModes;
  playerPos: () => { x: number; y: number };
  now: () => number;
  elapsed: () => number;
  enemies: () => readonly Enemy[];
  hash: () => SpatialHash<Enemy>;
  dealDamage: (e: Enemy, base: number, color?: number, fxK?: number) => number;
  fx: FxSystem;
  banner: (title: string, sub: string) => void;
}

/**
 * 角色专属机制运行时：每个角色绑定一种自动机制（characters.json 的 perk）。
 * 负责冷却触发、特技弹体池推进与命中、空袭预警与爆炸、闪电链与冰环/震地表现。
 * 所有伤害统一走 dealDamage（自动继承全局增伤、暴击、连杀与掉落）。
 */
export class CharacterPerkSystem {
  private characterId = 'ranger';
  private perk: CharacterPerk | undefined;
  private clock: PerkClock = { cd: 0, guardCd: 0 };
  private introShown = false;

  private readonly projPool: ObjectPool<Phaser.GameObjects.Image>;
  private readonly projs: PerkProj[] = [];
  private readonly strikes: AirStrikeSlot[] = [];
  /** 闪电链线段：复用固定槽位避免每次落雷 new 数组 */
  private readonly boltSegs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  private boltT = 0;
  private readonly zoneGfx: Phaser.GameObjects.Graphics;
  private readonly boltGfx: Phaser.GameObjects.Graphics;
  /** AOE 收集目标的复用数组：先收集再结算，避免在 hash 查询回调里嵌套查询 */
  private readonly scratch: Enemy[] = [];

  constructor(
    scene: Phaser.Scene,
    private readonly host: CharacterPerkHost
  ) {
    this.projPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('dagger')), hideSprite);
    this.zoneGfx = scene.add.graphics().setDepth(5);
    this.boltGfx = scene.add.graphics().setDepth(28);
  }

  /** 重开 / 切换角色：清空弹体与预警，按新角色初始化专属机制时钟 */
  configure(characterId: string): void {
    this.characterId = characterId;
    this.perk = CHARACTER_BY_ID.get(characterId)?.perk;
    this.clock = createPerkClock(this.perk);
    this.introShown = false;
    this.clearEntities();
  }

  reset(): void {
    this.clearEntities();
  }

  private clearEntities(): void {
    for (const p of this.projs) this.projPool.release(p.spr);
    this.projs.length = 0;
    this.strikes.length = 0;
    this.boltSegs.length = 0;
    this.boltT = 0;
    this.zoneGfx.clear();
    this.boltGfx.clear();
  }

  applyTheme(): void {
    for (const p of this.projs) p.spr.setTexture(this.host.tex(p.baseTex)).setBlendMode(this.host.blendMode());
  }

  /** 冲刺钩子：镖客的巨刃回旋可在冲刺时立即补掷一把 */
  onDash(): void {
    const perk = this.perk;
    if (!perk || perk.kind !== 'boomerangWave') return;
    const p = this.host.playerPos();
    const idx = nearestTargetIndex(this.host.enemies(), p.x, p.y, 520);
    if (idx < 0) return;
    const e = this.host.enemies()[idx];
    this.spawnBoomerang(
      perk.damage * perkDamageScale(this.host.elapsed()),
      perk.speed,
      perk.flyTime,
      Math.atan2(e.y - p.y, e.x - p.x)
    );
    this.clock.cd = perk.interval;
    this.announceOnce(perk);
  }

  /** 击杀钩子：炽瞳的余烬爆燃在击杀时按概率引爆尸体周边 */
  onKill(e: Enemy): void {
    const perk = this.perk;
    if (!perk || perk.kind !== 'emberBlast') return;
    if (!shouldTriggerEmber(perk.chance, this.clock.guardCd, Math.random())) return;
    this.clock.guardCd = perk.cooldown;
    this.explode(e.x, e.y, perk.radius, perk.damage * perkDamageScale(this.host.elapsed()), 0xff8a3d, e);
    this.announceOnce(perk);
  }

  private announceOnce(perk: CharacterPerk): void {
    if (this.introShown) return;
    this.introShown = true;
    this.host.banner(`${this.hostName()} · ${perk.title}`, perk.desc);
  }

  private hostName(): string {
    return CHARACTER_BY_ID.get(this.characterId)?.name ?? '角色';
  }

  update(dt: number): void {
    tickPerkClock(this.clock, dt);
    this.updateProjs(dt);
    this.updateStrikes(dt);
    this.updatePerkTrigger();
    this.drawZones();
    this.drawBolts(dt);
  }

  private updatePerkTrigger(): void {
    const perk = this.perk;
    if (!perk || perk.kind === 'emberBlast' || this.clock.cd > 0) return;
    const list = this.host.enemies();
    const p = this.host.playerPos();
    const scale = perkDamageScale(this.host.elapsed());

    switch (perk.kind) {
      case 'fanVolley': {
        const idx = nearestTargetIndex(list, p.x, p.y, 480);
        if (idx < 0) return;
        const target = list[idx];
        const baseAngle = Math.atan2(target.y - p.y, target.x - p.x);
        for (const a of fanAngles(baseAngle, perk.count, perk.spread)) {
          this.spawnLinear('dagger', a, perk.speed, 2.2, {
            dmg: perk.damage * scale,
            radius: 10,
            pierce: perk.pierce,
            aoe: 0,
            color: 0xfff1a8,
            scale: 1.05,
          });
        }
        sfx.play('shoot');
        break;
      }
      case 'starRing': {
        if (nearestTargetIndex(list, p.x, p.y, 480) < 0) return;
        for (const a of ringAngles(perk.count, this.host.elapsed())) {
          this.spawnLinear('shuriken', a, perk.speed, 2.0, {
            dmg: perk.damage * scale,
            radius: 11,
            pierce: perk.pierce,
            aoe: 0,
            color: 0x7bdff2,
            scale: 1.05,
          });
        }
        this.host.fx.ring(p.x, p.y, 70, 0x7bdff2);
        sfx.play('shoot');
        break;
      }
      case 'chainBolt': {
        const idx = nearestTargetIndex(list, p.x, p.y, perk.seekRange);
        if (idx < 0) return;
        const chain = chainTargetList(list, list[idx], perk.bounces, perk.range);
        for (let i = 0; i < chain.length; i++) {
          const e = chain[i];
          this.pushBolt(e.x, e.y - 180, e.x, e.y - e.radius * 0.4);
          if (i > 0) this.pushBolt(chain[i - 1].x, chain[i - 1].y, e.x, e.y);
          this.host.dealDamage(e, perk.damage * scale, 0xfff1a8, 1.15);
          this.host.fx.spark(e.x, e.y, 0xfff1a8, 1.2, 0.3);
        }
        sfx.play('crit');
        break;
      }
      case 'airStrike': {
        if (nearestTargetIndex(list, p.x, p.y, perk.seekRange) < 0) return;
        const pts = strikePoints(list, p.x, p.y, perk.seekRange, perk.count, perk.radius * 1.15);
        for (const pt of pts) {
          this.strikes.push({
            x: pt.x,
            y: pt.y,
            t: perk.warn,
            warn: perk.warn,
            radius: perk.radius,
            dmg: perk.damage * scale,
            color: 0xff9f43,
          });
        }
        sfx.play('shoot');
        break;
      }
      case 'boomerangWave': {
        const idx = nearestTargetIndex(list, p.x, p.y, 520);
        if (idx < 0) return;
        const target = list[idx];
        this.spawnBoomerang(perk.damage * scale, perk.speed, perk.flyTime, Math.atan2(target.y - p.y, target.x - p.x));
        sfx.play('shoot');
        break;
      }
      case 'heavyShell': {
        const idx = strongestTargetIndex(list, p.x, p.y, perk.seekRange);
        if (idx < 0) return;
        const target = list[idx];
        this.spawnLinear('missile', Math.atan2(target.y - p.y, target.x - p.x), perk.speed, 4.0, {
          dmg: perk.damage * scale,
          radius: 15,
          pierce: 0,
          aoe: perk.radius,
          color: 0xff8a3d,
          scale: 1.35,
        });
        sfx.play('shoot');
        break;
      }
      case 'frostPulse': {
        this.host.fx.ring(p.x, p.y, perk.radius, 0x7bdff2);
        for (let i = 0; i < 14; i++) this.host.fx.spark(p.x, p.y, 0xb8f2ff, 1.2, 0.45);
        const now = this.host.now();
        this.collectArea(p.x, p.y, perk.radius);
        for (const e of this.scratch) {
          if (e.hp <= 0) continue;
          e.slowUntil = now + perk.slowDur * 1000;
          e.slowMul = 1 - perk.slow;
          this.host.dealDamage(e, perk.damage * scale, 0x7bdff2, 0.9);
        }
        sfx.play('event');
        break;
      }
      case 'shieldQuake': {
        this.host.fx.ring(p.x, p.y, perk.radius, 0xffd166);
        for (let i = 0; i < 12; i++) this.host.fx.spark(p.x, p.y, 0xffd166, 1.3, 0.35);
        this.collectArea(p.x, p.y, perk.radius);
        for (const e of this.scratch) {
          if (e.hp <= 0) continue;
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          if (e.kind !== 'boss') {
            e.x += (dx / d) * perk.knockback;
            e.y += (dy / d) * perk.knockback;
          }
          this.host.dealDamage(e, perk.damage * scale, 0xffd166, 1.1);
        }
        sfx.play('event');
        break;
      }
      default:
        return;
    }
    this.announceOnce(perk);
    this.clock.cd = 'interval' in perk ? perk.interval : 0;
  }

  private spawnLinear(
    baseTex: string,
    angle: number,
    speed: number,
    life: number,
    opt: { dmg: number; radius: number; pierce: number; aoe: number; color: number; scale: number }
  ): void {
    if (this.projs.length >= PERK_PROJ_CAP) return;
    const pos = this.host.playerPos();
    this.spawnProj(baseTex, pos.x, pos.y, angle, speed, life, false, life, opt);
  }

  private spawnBoomerang(dmg: number, speed: number, flyTime: number, angle: number): void {
    if (this.projs.length >= PERK_PROJ_CAP) return;
    const pos = this.host.playerPos();
    this.spawnProj('boomerang', pos.x, pos.y, angle, speed, flyTime, true, flyTime, {
      dmg,
      radius: 24,
      pierce: 99,
      aoe: 0,
      color: 0xffd166,
      scale: 1.5,
    });
  }

  private spawnProj(
    baseTex: string,
    x: number,
    y: number,
    angle: number,
    speed: number,
    life: number,
    boomerang: boolean,
    flyTime: number,
    opt: { dmg: number; radius: number; pierce: number; aoe: number; color: number; scale: number }
  ): void {
    const spr = this.projPool.acquire();
    spr
      .setTexture(this.host.tex(baseTex))
      .setPosition(x, y)
      .setRotation(angle)
      .setScale(opt.scale)
      .setTint(opt.color)
      .setBlendMode(this.host.blendMode())
      .setDepth(14)
      .setAlpha(1)
      .setVisible(true)
      .setActive(true);
    const proj: PerkProj = {
      spr,
      baseTex,
      color: opt.color,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life,
      angle,
      speed,
      boomerang,
      flyTime,
      returning: false,
      dmg: opt.dmg,
      radius: opt.radius,
      pierce: opt.pierce,
      aoe: opt.aoe,
      exploded: false,
      hit: new Set<Enemy>(),
    };
    this.projs.push(proj);
  }

  private updateProjs(dt: number): void {
    const pos = this.host.playerPos();
    const hash = this.host.hash();
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      const justReturned = stepPerkProj(p, dt, pos);
      if (justReturned) p.hit.clear();
      p.spr.setPosition(p.x, p.y);
      if (p.boomerang) p.spr.setRotation(p.spr.rotation + dt * 12);
      else if (Math.hypot(p.vx, p.vy) > 1) p.spr.setRotation(Math.atan2(p.vy, p.vx));

      this.collectProjHits(p, hash);
      for (let k = 0; k < this.scratch.length; k++) {
        const e = this.scratch[k];
        if (e.hp <= 0 || p.hit.has(e)) continue;
        p.hit.add(e);
        if (p.aoe > 0) {
          this.explode(p.x, p.y, p.aoe, p.dmg, p.color);
          p.exploded = true;
          p.life = 0;
          break;
        }
        this.host.dealDamage(e, p.dmg, p.color, 1.05);
        if (p.pierce > 0) p.pierce -= 1;
        else {
          p.life = 0;
          break;
        }
      }
      this.scratch.length = 0;

      if (p.life <= 0) {
        // 炮弹未命中目标而寿命耗尽时，在终点也补一次爆炸
        if (p.aoe > 0 && !p.exploded) this.explode(p.x, p.y, p.aoe, p.dmg, p.color);
        p.hit.clear();
        this.projPool.release(p.spr);
        this.projs.splice(i, 1);
      }
    }
  }

  /** 弹体碰撞收集：去重与数量封顶，结果写入复用的 scratch 数组 */
  private collectProjHits(p: PerkProj, hash: SpatialHash<Enemy>): void {
    this.scratch.length = 0;
    const r = p.radius + PROJ_QUERY_PAD;
    hash.forEachNear(p.x, p.y, r, (e) => {
      if (e.hp <= 0 || p.hit.has(e)) return;
      if (!circleOverlap(p.x, p.y, p.radius, e.x, e.y, e.radius)) return;
      if (this.scratch.length < 12) this.scratch.push(e);
    });
  }

  /** 范围爆炸：只伤敌人，先收集目标再统一结算，避免嵌套遍历空间哈希 */
  private explode(x: number, y: number, radius: number, dmg: number, color: number, exclude?: Enemy): void {
    this.host.fx.ring(x, y, radius, color);
    for (let i = 0; i < 10; i++) this.host.fx.spark(x, y, color, 1.2, 0.35);
    this.collectArea(x, y, radius, exclude);
    for (const e of this.scratch) {
      if (e.hp > 0) this.host.dealDamage(e, dmg, color, 1.2);
    }
    sfx.play('explode');
  }

  private collectArea(x: number, y: number, radius: number, exclude?: Enemy): void {
    this.scratch.length = 0;
    this.host.hash().forEachNear(x, y, radius + PROJ_QUERY_PAD, (e) => {
      if (e.hp <= 0 || e === exclude) return;
      if (circleOverlap(x, y, radius, e.x, e.y, e.radius)) this.scratch.push(e);
    });
  }

  private updateStrikes(dt: number): void {
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      s.t -= dt;
      if (s.t > 0) continue;
      this.strikes.splice(i, 1);
      this.explode(s.x, s.y, s.radius, s.dmg, s.color);
    }
  }

  private drawZones(): void {
    const g = this.zoneGfx;
    g.clear();
    for (const s of this.strikes) {
      const ratio = s.warn > 0 ? 1 - Math.max(0, s.t) / s.warn : 1;
      g.fillStyle(s.color, 0.1 + ratio * 0.16).fillCircle(s.x, s.y, s.radius);
      g.lineStyle(2.5, s.color, 0.85).strokeCircle(s.x, s.y, s.radius);
      g.lineStyle(3, 0xffffff, 0.8).strokeCircle(s.x, s.y, s.radius * ratio);
    }
  }

  private pushBolt(x1: number, y1: number, x2: number, y2: number): void {
    this.boltSegs.push({ x1, y1, x2, y2 });
    this.boltT = BOLT_FX_TIME;
  }

  private drawBolts(dt: number): void {
    const g = this.boltGfx;
    g.clear();
    if (this.boltT <= 0 || this.boltSegs.length === 0) {
      if (this.boltSegs.length > 0) this.boltSegs.length = 0;
      return;
    }
    this.boltT = Math.max(0, this.boltT - dt);
    const alpha = this.boltT / BOLT_FX_TIME;
    for (const s of this.boltSegs) {
      const mx = (s.x1 + s.x2) * 0.5 + 14;
      const my = (s.y1 + s.y2) * 0.5;
      g.lineStyle(6, 0x46d8ff, alpha * 0.45)
        .lineBetween(s.x1, s.y1, mx, my)
        .lineBetween(mx, my, s.x2, s.y2);
      g.lineStyle(2.5, 0xfff8d6, alpha).lineBetween(s.x1, s.y1, mx, my).lineBetween(mx, my, s.x2, s.y2);
    }
    if (this.boltT <= 0) this.boltSegs.length = 0;
  }
}
