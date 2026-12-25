import Phaser from 'phaser';
import {
  PLAYER_BLOCK_RADIUS,
  TERRAIN_FEATURE_GLOBAL_GAP,
  TERRAIN_PILLAR_GONE_DIST,
  TERRAIN_TRAP_SPAWN_MAX,
  TERRAIN_TRAP_SPAWN_MIN,
} from './constants';
import type { BossHazard, Enemy } from './entities';
import type { FxSystem } from './fx';
import type { SpatialHash } from './spatial';
import { scatterMarks } from './threatEvents';
import {
  planRollerSpawns,
  pointBlocked,
  pointBlockedByWalls,
  resolveCircleInto,
  resolveWallInto,
  terrainFeatureCount,
  terrainFeatureDamage,
  terrainFeatureFirstAt,
  terrainFeatureInterval,
  terrainFeatureRadius,
  terrainFeatureSpawnChance,
  terrainFeatureUnlocked,
  terrainPillarDuration,
  terrainPillarMaxActive,
  terrainRollerSpeed,
  terrainSpikeActive,
  terrainWallDuration,
  terrainWallLength,
  terrainWallMaxActive,
  terrainWallSpeed,
} from './rules/terrain';
import type { TerrainFeatureDef } from './types';
import { TERRAIN_FEATURES } from './config';
import { drawTerrain } from './terrainDraw';
import { sfx } from '../audio/sfx';

/** 阻挡岩柱：圆形碰撞体 + 剩余寿命 */
export interface TerrainPillar {
  x: number;
  y: number;
  radius: number;
  ttl: number;
  color: number;
}

/** 缓行石墙：整段胶囊形石墙沿固定方向缓慢漂移，剩余寿命到期后碎裂 */
export interface TerrainWall {
  x: number;
  y: number;
  /** 墙体延长线方向（弧度） */
  angle: number;
  /** 墙长的一半 */
  halfLen: number;
  /** 半厚（碰撞半径） */
  radius: number;
  vx: number;
  vy: number;
  ttl: number;
  color: number;
}

export type SpikePhase = 'warn' | 'idle' | 'active';

/** 地刺机关：预警后按 active / idle 交替弹刺，轮数用尽后消失 */
export interface TerrainSpikeTrap {
  x: number;
  y: number;
  radius: number;
  dmg: number;
  color: number;
  phase: SpikePhase;
  phaseT: number;
  /** 预警总时长（用于画收缩圈） */
  warnT: number;
  /** 剩余弹刺轮数 */
  left: number;
  activeT: number;
  idleT: number;
  tickT: number;
  tickInterval: number;
}

/** 随机地形系统依赖：玩家状态、敌人空间索引、危险区数组与表现层 */
export interface TerrainFieldHost {
  playerPos: () => { x: number; y: number };
  playerInvulnerable: () => boolean;
  damagePlayer: (dmg: number) => void;
  hash: () => SpatialHash<Enemy>;
  dealDamage: (e: Enemy, base: number, color?: number, fxK?: number) => number;
  /** 敌人系统持有的危险区数组：随机滚石直接复用 boulder 危险区 */
  hazards: BossHazard[];
  threat: () => number;
  fx: FxSystem;
  banner: (title: string, sub: string) => void;
  width: () => number;
  height: () => number;
}

/**
 * 随机地形系统：按跨局威胁等级逐步解锁并强化三种随机地形。
 * - 岩柱：阻挡玩家 / 敌人移动与双方弹道，有寿命并会碎裂；
 * - 随机滚石：从视野外随机方向滚入，复用 BossHazard 的 boulder 结算与预警；
 * - 地刺机关：预警后周期性弹刺，同时伤害玩家与范围内的敌人。
 * 数量、出现频率、尺寸、速度、持续与伤害全部随威胁等级成长（参数在 terrain-features.json）。
 */
export class TerrainFieldSystem {
  readonly pillars: TerrainPillar[] = [];
  readonly walls: TerrainWall[] = [];
  readonly traps: TerrainSpikeTrap[] = [];
  /** 各随机地形距离下一次可出现的冷却；归零后才参与全局判定 */
  private readonly timers = new Map<string, number>();
  /** 下一次全局判定的倒计时：任意两次随机地形出现至少间隔 TERRAIN_FEATURE_GLOBAL_GAP 秒 */
  private spawnTimer = 0;
  /** 就绪地形之间的轮换游标，避免单一地形长期占满出现机会 */
  private pickIndex = 0;
  private readonly announced = new Set<string>();
  private readonly pillarGfx: Phaser.GameObjects.Graphics;
  private readonly trapGfx: Phaser.GameObjects.Graphics;
  private readonly scratch: Enemy[] = [];
  private animT = 0;
  private drawParity = 0;

  constructor(
    scene: Phaser.Scene,
    private readonly host: TerrainFieldHost
  ) {
    this.pillarGfx = scene.add.graphics().setDepth(4);
    this.trapGfx = scene.add.graphics().setDepth(3);
    this.resetTimers();
  }

  /** 重开 / 回开始页：清掉岩柱、机关与计时器 */
  reset(): void {
    this.pillars.length = 0;
    this.walls.length = 0;
    this.traps.length = 0;
    this.scratch.length = 0;
    this.animT = 0;
    this.pickIndex = 0;
    this.announced.clear();
    this.resetTimers();
    this.pillarGfx.clear();
    this.trapGfx.clear();
  }

  private resetTimers(): void {
    const threat = this.host.threat();
    this.timers.clear();
    let first = Infinity;
    for (const def of TERRAIN_FEATURES) {
      const firstAt = terrainFeatureFirstAt(def, threat);
      this.timers.set(def.id, firstAt);
      if (terrainFeatureUnlocked(def, threat)) first = Math.min(first, firstAt);
    }
    this.spawnTimer = Number.isFinite(first) ? first : 0;
  }

  /** 玩家 / 敌人移动后的阻挡结算：直接把 body 推出所有岩柱与缓行石墙，零临时对象分配 */
  collidePoint(body: { x: number; y: number }, radius: number): void {
    if (this.pillars.length > 0) resolveCircleInto(body, radius, this.pillars);
    if (this.walls.length > 0) resolveWallInto(body, radius, this.walls);
  }

  /** 弹道是否被岩柱或缓行石墙拦截 */
  blockedAt(x: number, y: number, radius: number): boolean {
    if (this.pillars.length > 0 && pointBlocked(x, y, radius, this.pillars)) return true;
    if (this.walls.length > 0 && pointBlockedByWalls(x, y, radius, this.walls)) return true;
    return false;
  }

  update(dt: number): void {
    this.animT += dt;
    this.updatePillars(dt);
    this.updateWalls(dt);
    this.updateSpawns(dt);
    this.updateTraps(dt);
    this.drawParity ^= 1;
    if (this.drawParity === 0) {
      drawTerrain(this.pillarGfx, this.trapGfx, this.pillars, this.walls, this.traps, this.animT);
    }
  }

  private updatePillars(dt: number): void {
    if (!this.pillars.length) return;
    const pos = this.host.playerPos();
    const gone2 = TERRAIN_PILLAR_GONE_DIST * TERRAIN_PILLAR_GONE_DIST;
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      p.ttl -= dt;
      const dx = p.x - pos.x;
      const dy = p.y - pos.y;
      const expired = p.ttl <= 0;
      if (!expired && dx * dx + dy * dy <= gone2) continue;
      if (expired) {
        this.host.fx.ring(p.x, p.y, p.radius + 12, p.color);
        for (let k = 0; k < 4; k++) this.host.fx.spark(p.x, p.y, p.color, 0.9, 0.3);
      }
      this.pillars.splice(i, 1);
    }
  }

  private updateWalls(dt: number): void {
    if (!this.walls.length) return;
    const pos = this.host.playerPos();
    const gone2 = TERRAIN_PILLAR_GONE_DIST * TERRAIN_PILLAR_GONE_DIST;
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i];
      w.ttl -= dt;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      const dx = w.x - pos.x;
      const dy = w.y - pos.y;
      const expired = w.ttl <= 0;
      if (!expired && dx * dx + dy * dy <= gone2) continue;
      if (expired) {
        this.host.fx.ring(w.x, w.y, w.halfLen + w.radius, w.color);
        for (let k = 0; k < 5; k++) this.host.fx.spark(w.x, w.y, w.color, 1, 0.35);
      }
      this.walls.splice(i, 1);
    }
  }

  private updateSpawns(dt: number): void {
    const threat = this.host.threat();
    for (const def of TERRAIN_FEATURES) {
      if (!terrainFeatureUnlocked(def, threat)) continue;
      const left = (this.timers.get(def.id) ?? 0) - dt;
      this.timers.set(def.id, Math.max(0, left));
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    // 全局判定：按间隔保底重置，任意两次随机地形出现至少相隔 TERRAIN_FEATURE_GLOBAL_GAP 秒
    this.spawnTimer = TERRAIN_FEATURE_GLOBAL_GAP;
    const eligible: TerrainFeatureDef[] = [];
    for (const def of TERRAIN_FEATURES) {
      if (!terrainFeatureUnlocked(def, threat)) continue;
      if ((this.timers.get(def.id) ?? 0) <= 0) eligible.push(def);
    }
    if (eligible.length === 0) return;
    if (Math.random() >= terrainFeatureSpawnChance(threat)) return;
    const def = eligible[this.pickIndex % eligible.length];
    this.pickIndex++;
    this.spawnFeature(def, threat);
    // 同种地形再次出现需等自身冷却结束，且不低于配置的最短间隔
    const interval = Math.max(def.intervalMin, terrainFeatureInterval(def, threat) * (0.8 + Math.random() * 0.4));
    this.timers.set(def.id, interval);
  }

  private spawnFeature(def: TerrainFeatureDef, threat: number): void {
    if (def.kind === 'pillar') this.spawnPillars(def, threat);
    else if (def.kind === 'wall') this.spawnWalls(def, threat);
    else if (def.kind === 'roller') this.spawnRollers(def, threat);
    else this.spawnSpikes(def, threat);
  }

  private announceOnce(def: TerrainFeatureDef): void {
    if (this.announced.has(def.id)) return;
    this.announced.add(def.id);
    this.host.banner(`随机地形 · ${def.name}`, def.sub);
  }

  private spawnPillars(def: Extract<TerrainFeatureDef, { kind: 'pillar' }>, threat: number): void {
    const maxActive = terrainPillarMaxActive(def, threat);
    if (this.pillars.length >= maxActive) return;
    const pos = this.host.playerPos();
    const radius = terrainFeatureRadius(def, threat);
    const count = terrainFeatureCount(def, threat);
    const spots = scatterMarks({
      cx: pos.x,
      cy: pos.y,
      count,
      minR: def.spawnMin,
      maxR: def.spawnMax,
      gap: radius * 2 + 26,
    });
    let spawned = false;
    for (const pt of spots) {
      if (this.pillars.length >= maxActive) break;
      // 不与现有岩柱或玩家重叠：玩家脚下保持安全
      if (Math.hypot(pt.x - pos.x, pt.y - pos.y) < radius + PLAYER_BLOCK_RADIUS + 24) continue;
      let overlap = false;
      for (const p of this.pillars) {
        if (Math.hypot(pt.x - p.x, pt.y - p.y) < radius + p.radius + 10) {
          overlap = true;
          break;
        }
      }
      if (overlap) continue;
      const ttl = terrainPillarDuration(def, threat);
      this.pillars.push({ x: pt.x, y: pt.y, radius, ttl, color: def.color });
      this.host.fx.ring(pt.x, pt.y, radius + 10, def.color);
      this.host.fx.spark(pt.x, pt.y, def.color, 1.1, 0.35);
      spawned = true;
    }
    if (spawned) {
      this.announceOnce(def);
      sfx.play('cast');
    }
  }

  private spawnWalls(def: Extract<TerrainFeatureDef, { kind: 'wall' }>, threat: number): void {
    const maxActive = terrainWallMaxActive(def, threat);
    if (this.walls.length >= maxActive) return;
    const pos = this.host.playerPos();
    const radius = terrainFeatureRadius(def, threat);
    const baseLen = terrainWallLength(def, threat);
    const speed = terrainWallSpeed(def, threat);
    const duration = terrainWallDuration(def, threat);
    const count = terrainFeatureCount(def, threat);
    const short = Math.min(this.host.width(), this.host.height());
    const spawnDist = short * 0.42 + baseLen * 0.5 + 20;
    let spawned = false;
    for (let i = 0; i < count && this.walls.length < maxActive; i++) {
      // 随机漂移方向、墙长 ±15% 与横向偏移：每次出现的走位封锁各不相同
      const drift = Math.random() * Math.PI * 2;
      const dirX = Math.cos(drift);
      const dirY = Math.sin(drift);
      const halfLen = baseLen * 0.5 * (0.85 + Math.random() * 0.3);
      const lateral = (Math.random() - 0.5) * short * 0.3;
      const x = pos.x - dirX * spawnDist - dirY * lateral;
      const y = pos.y - dirY * spawnDist + dirX * lateral;
      this.walls.push({
        x,
        y,
        angle: drift + Math.PI * 0.5,
        halfLen,
        radius,
        vx: dirX * speed,
        vy: dirY * speed,
        ttl: duration,
        color: def.color,
      });
      this.host.fx.ring(x, y, halfLen * 0.6, def.color);
      this.host.fx.spark(x, y, def.color, 1.1, 0.4);
      spawned = true;
    }
    if (spawned) {
      this.announceOnce(def);
      sfx.play('cast');
    }
  }

  private spawnRollers(def: Extract<TerrainFeatureDef, { kind: 'roller' }>, threat: number): void {
    const pos = this.host.playerPos();
    const radius = terrainFeatureRadius(def, threat);
    const speed = terrainRollerSpeed(def, threat);
    const dmg = terrainFeatureDamage(def, threat);
    const count = terrainFeatureCount(def, threat);
    const spawnDist = Math.min(this.host.width(), this.host.height()) * 0.5 + 20;
    const travel = (spawnDist * 2 + 240) / speed;
    const plans = planRollerSpawns(pos.x, pos.y, count, radius, spawnDist);
    for (const plan of plans) {
      this.host.hazards.push({
        kind: 'boulder',
        x: plan.x,
        y: plan.y,
        t: def.warn + travel,
        delay: def.warn,
        radius,
        dmg,
        color: def.color,
        vx: Math.cos(plan.angle) * speed,
        vy: Math.sin(plan.angle) * speed,
        warnT: def.warn,
        spin: Math.random() * Math.PI * 2,
        tickT: 0,
        tickInterval: def.tickInterval,
      });
    }
    this.announceOnce(def);
  }

  private spawnSpikes(def: Extract<TerrainFeatureDef, { kind: 'spike' }>, threat: number): void {
    const pos = this.host.playerPos();
    const radius = terrainFeatureRadius(def, threat);
    const dmg = terrainFeatureDamage(def, threat);
    const count = terrainFeatureCount(def, threat);
    const activeT = terrainSpikeActive(def, threat);
    const spots = scatterMarks({
      cx: pos.x,
      cy: pos.y,
      count,
      minR: TERRAIN_TRAP_SPAWN_MIN,
      maxR: TERRAIN_TRAP_SPAWN_MAX,
      gap: radius * 2 + 20,
    });
    let spawned = false;
    for (const pt of spots) {
      // 机关不藏在岩柱下面
      let covered = false;
      for (const p of this.pillars) {
        if (Math.hypot(pt.x - p.x, pt.y - p.y) < radius + p.radius + 10) {
          covered = true;
          break;
        }
      }
      if (covered) continue;
      this.traps.push({
        x: pt.x,
        y: pt.y,
        radius,
        dmg,
        color: def.color,
        phase: 'warn',
        phaseT: def.warn,
        warnT: def.warn,
        left: def.cycles,
        activeT,
        idleT: def.cycleIdle,
        tickT: 0,
        tickInterval: def.tickInterval,
      });
      spawned = true;
    }
    if (spawned) {
      this.announceOnce(def);
      sfx.play('warning');
    }
  }

  private updateTraps(dt: number): void {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      t.phaseT -= dt;
      if (t.phase === 'active') {
        t.tickT -= dt;
        if (t.tickT <= 0) {
          t.tickT = t.tickInterval;
          this.hitTrap(t);
        }
        if (t.phaseT > 0) continue;
        t.left -= 1;
        if (t.left <= 0) {
          this.host.fx.ring(t.x, t.y, t.radius, t.color);
          this.traps.splice(i, 1);
          continue;
        }
        t.phase = 'idle';
        t.phaseT = t.idleT;
        continue;
      }
      if (t.phaseT > 0) continue;
      // 预警或收刺结束：进入下一轮弹刺
      t.phase = 'active';
      t.phaseT = t.activeT;
      t.tickT = 0;
      this.host.fx.ring(t.x, t.y, t.radius, t.color);
      sfx.play('cast');
    }
  }

  private hitTrap(t: TerrainSpikeTrap): void {
    const p = this.host.playerPos();
    const pr = t.radius;
    if (!this.host.playerInvulnerable()) {
      const dx = p.x - t.x;
      const dy = p.y - t.y;
      if (dx * dx + dy * dy <= pr * pr) this.host.damagePlayer(t.dmg);
    }
    // 地刺也伤敌：先收集再结算，避免在空间哈希回调里触发击杀改写列表
    this.scratch.length = 0;
    this.host.hash().forEachNear(t.x, t.y, t.radius + 48, (e) => {
      if (e.hp <= 0) return;
      const rr = t.radius + e.radius;
      const dx = e.x - t.x;
      const dy = e.y - t.y;
      if (dx * dx + dy * dy <= rr * rr) this.scratch.push(e);
    });
    for (let i = 0; i < this.scratch.length; i++) {
      const e = this.scratch[i];
      if (e.hp > 0) this.host.dealDamage(e, t.dmg, t.color, 0.8);
    }
    this.scratch.length = 0;
    for (let k = 0; k < 3; k++) this.host.fx.spark(t.x, t.y, t.color, 0.9, 0.25);
  }
}
