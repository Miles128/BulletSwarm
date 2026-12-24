import Phaser from 'phaser';
import {
  BARREL_BLAST_BASE_DMG,
  BARREL_BLAST_DMG_PER_MIN,
  BARREL_BLAST_RADIUS,
  BARREL_FIRST_AT,
  BARREL_GAP_MAX,
  BARREL_GAP_MIN,
  BARREL_GONE_DIST,
  BARREL_HP,
  BARREL_MAX_ON_SCREEN,
  BARREL_SPAWN_MAX,
  BARREL_SPAWN_MIN,
  BEACON_FIRST_AT,
  BEACON_GAP_MAX,
  BEACON_GAP_MIN,
  BEACON_LOSE_DIST,
  BEACON_RADIUS,
  BEACON_SPAWN_DIST,
  BEACON_TTL,
  BEACON_WAVE_COUNT,
  BEACON_WAVE_GAP,
  HUNT_DURATION,
  HUNT_FIRST_AT,
  HUNT_GAP_MAX,
  HUNT_GAP_MIN,
  HUNT_HP_MUL,
  SUPPLY_BOX_FIRST_AT,
  SUPPLY_BOX_GAP_MAX,
  SUPPLY_BOX_GAP_MIN,
  SUPPLY_BOX_GONE_DIST,
  SUPPLY_BOX_MAX,
} from './constants';
import type { Enemy, Proj } from './entities';
import { ObjectPool, hideSprite } from './pool';
import type { SpatialHash } from './spatial';
import type { FxSystem } from './fx';
import type { LootSystem } from './loot';
import type { EnemySystem } from './enemies';
import { coinPouchValue } from './drops';
import { spawnTuning } from './rules';
import {
  barrelDamage,
  createFieldTimers,
  distSq,
  nextGap,
  ringSpot,
  rollSupplyLoot,
  stepBeaconProgress,
  stepFleePosition,
} from './rules/fieldPlay';
import type { FieldTimers } from './rules/fieldPlay';
import { sfx } from '../audio/sfx';

const BARREL_RADIUS = 15;
const BOX_RADIUS = 17;
/** 追猎信使环绕玩家的目标距离与速度（相对玩家常速倍率，玩家直线追能追上） */
const HUNT_ORBIT_DIST_MIN = 300;
const HUNT_ORBIT_DIST_MAX = 380;
const HUNT_SPEED_RATIO = 0.88;

type PropKind = 'barrel' | 'box';

interface FieldProp {
  kind: PropKind;
  spr: Phaser.GameObjects.Image;
  x: number;
  y: number;
  hp: number;
  /** 已经对本桶结算过碰撞的投射物：同一颗弹体不会一帧扣光耐久 */
  hitSet: Set<Proj>;
}

interface BeaconState {
  active: boolean;
  x: number;
  y: number;
  progress: number;
  ttl: number;
  waveT: number;
}

export interface FieldPlayHost {
  tex: (key: string) => string;
  playerPos: () => { x: number; y: number };
  playerSpeed: () => number;
  dashActive: () => boolean;
  elapsed: () => number;
  threat: () => number;
  enemies: () => readonly Enemy[];
  hash: () => SpatialHash<Enemy>;
  projs: () => readonly Proj[];
  bossAlive: () => boolean;
  enemySystem: Pick<EnemySystem, 'spawnEnemy'>;
  loot: Pick<LootSystem, 'dropPickup'>;
  fx: FxSystem;
  banner: (title: string, sub: string) => void;
  toast: (msg: string) => void;
  eventAlert: (kind: string, title: string, sub: string, seconds: number, icon?: string, color?: number) => void;
  dealDamage: (e: Enemy, base: number, color?: number, fxK?: number) => number;
  addHitstop: (sec: number, throttleMs: number) => void;
}

/**
 * 场地互动玩法系统：给走位一个「除了逃跑以外的理由」。
 * - 能量信标：站在圈内充能，充满给首领级稀有翻倍抽卡券与宝物，圈外缓慢掉进度，期间刷围攻怪。
 * - 爆破桶：玩家投射物打 2 下或冲刺撞击引爆，范围炸怪不伤己。
 * - 补给箱：玩家触碰或冲刺撞开直接掉金币袋 + 宝石/回血/抽卡券，小概率附赠抽奖宝箱。
 * - 限时追猎：25 秒内击杀逃跑信使掉抽奖宝箱等厚礼，超时信使化光逃跑不掉落。
 * 所有实体贴图走对象池，绘制共用一个 Graphics。
 */
export class FieldPlaySystem {
  private readonly timers: FieldTimers = createFieldTimers({
    beacon: BEACON_FIRST_AT,
    barrel: BARREL_FIRST_AT,
    box: SUPPLY_BOX_FIRST_AT,
    hunt: HUNT_FIRST_AT,
  });
  readonly beacon: BeaconState = { active: false, x: 0, y: 0, progress: 0, ttl: 0, waveT: BEACON_WAVE_GAP };
  readonly props: FieldProp[] = [];
  private readonly propPool: ObjectPool<Phaser.GameObjects.Image>;
  huntTarget: Enemy | null = null;
  private huntT = 0;
  private huntOrbitDir = 1;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private drawParity = 0;
  /** AOE 临时收集数组复用，避免爆炸时在 hash 回调里嵌套遍历 */
  private readonly scratch: Enemy[] = [];

  constructor(
    scene: Phaser.Scene,
    private readonly host: FieldPlayHost
  ) {
    this.propPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('barrel')), hideSprite);
    this.gfx = scene.add.graphics().setDepth(5);
  }

  /** 重开 / 回开始页：清掉桶、补给箱、信标与计时器；追猎怪本体已由 enemySystem.reset() 回收，这里只清引用 */
  reset(): void {
    for (const p of this.props) this.releaseProp(p);
    this.props.length = 0;
    this.beacon.active = false;
    this.huntTarget = null;
    this.huntT = 0;
    this.timers.beaconIn = BEACON_FIRST_AT;
    this.timers.barrelIn = BARREL_FIRST_AT;
    this.timers.boxIn = SUPPLY_BOX_FIRST_AT;
    this.timers.huntIn = HUNT_FIRST_AT;
    this.gfx.clear();
  }

  applyTheme(): void {
    for (const p of this.props) {
      p.spr.setTexture(this.host.tex(p.kind === 'barrel' ? 'barrel' : 'supplybox'));
    }
  }

  update(dt: number): void {
    this.updateProps(dt);
    this.updateBeacon(dt);
    this.updateHunt(dt);
    this.drawParity ^= 1;
    if (this.drawParity === 0) this.draw();
  }

  // ---------------- 可破坏场景物：爆破桶与补给箱 ----------------

  private updateProps(dt: number): void {
    const pos = this.host.playerPos();
    this.timers.barrelIn -= dt;
    if (this.timers.barrelIn <= 0) {
      this.timers.barrelIn = nextGap(BARREL_GAP_MIN, BARREL_GAP_MAX);
      this.spawnBarrelBatch();
    }
    this.timers.boxIn -= dt;
    if (this.timers.boxIn <= 0) {
      this.timers.boxIn = nextGap(SUPPLY_BOX_GAP_MIN, SUPPLY_BOX_GAP_MAX);
      this.spawnSupplyBox();
    }

    const dashing = this.host.dashActive();
    const projs = this.host.projs();
    this.blastQueue.length = 0;
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      const d2 = distSq(p.x, p.y, pos.x, pos.y);
      const maxGone = p.kind === 'barrel' ? BARREL_GONE_DIST : SUPPLY_BOX_GONE_DIST;
      if (d2 > maxGone * maxGone) {
        this.removePropAt(i);
        continue;
      }
      if (p.kind === 'box') {
        // 玩家贴近（或冲刺经过）即开启补给箱
        const touch = BOX_RADIUS + (dashing ? 38 : 26);
        if (d2 <= touch * touch) {
          this.openSupplyBox(p);
          this.removePropAt(i);
        }
        continue;
      }

      // 爆破桶：冲刺撞击立即引爆；投射物累计命中 BARREL_HP 次引爆
      const dashTouch = BARREL_RADIUS + (dashing ? 32 : 0);
      if (dashing && d2 <= dashTouch * dashTouch) {
        this.blastQueue.push(p);
        continue;
      }
      for (let k = 0; k < projs.length; k++) {
        const pr = projs[k];
        if (pr.life <= 0 || pr.timed || pr.ground || p.hitSet.has(pr)) continue;
        const rr = BARREL_RADIUS + pr.radius;
        if (distSq(pr.x, pr.y, p.x, p.y) > rr * rr) continue;
        p.hitSet.add(pr);
        p.hp -= 1;
        this.host.fx.spark(p.x, p.y, 0xffd166, 1, 0.25);
        if (p.hp <= 0) break;
      }
      if (p.hp <= 0) this.blastQueue.push(p);
      else p.spr.setAlpha(p.hp < BARREL_HP ? 0.75 : 1);
    }
    // 循环结束后统一引爆：explodeBarrel 会连带移除相邻桶，因此引爆前检查桶是否还在场
    for (const b of this.blastQueue) {
      if (this.props.includes(b)) this.explodeBarrel(b);
    }
    this.blastQueue.length = 0;
  }

  private readonly blastQueue: FieldProp[] = [];

  private spawnBarrelBatch(): void {
    const pos = this.host.playerPos();
    const batch = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < batch; i++) {
      if (this.countProps('barrel') >= BARREL_MAX_ON_SCREEN) break;
      const pt = ringSpot(pos.x, pos.y, BARREL_SPAWN_MIN, BARREL_SPAWN_MAX);
      this.spawnProp('barrel', pt.x, pt.y);
    }
  }

  private spawnSupplyBox(): void {
    if (this.countProps('box') >= SUPPLY_BOX_MAX) return;
    const pos = this.host.playerPos();
    const pt = ringSpot(pos.x, pos.y, 210, 380);
    this.spawnProp('box', pt.x, pt.y);
    this.host.fx.text(pt.x, pt.y - 26, '补给箱', '#7bd88f', 0.95);
  }

  private spawnProp(kind: PropKind, x: number, y: number): void {
    const spr = this.propPool.acquire();
    spr
      .setTexture(this.host.tex(kind === 'barrel' ? 'barrel' : 'supplybox'))
      .setPosition(x, y)
      .setDepth(7)
      .setScale(1)
      .setRotation(0)
      .setAlpha(1)
      .setVisible(true)
      .setActive(true)
      .clearTint();
    this.props.push({
      kind,
      spr,
      x,
      y,
      hp: BARREL_HP,
      hitSet: this.freeHitSets.pop() ?? new Set<Proj>(),
    });
  }

  private readonly freeHitSets: Array<Set<Proj>> = [];

  private countProps(kind: PropKind): number {
    let n = 0;
    for (const p of this.props) if (p.kind === kind) n++;
    return n;
  }

  private releaseProp(p: FieldProp): void {
    p.hitSet.clear();
    if (this.freeHitSets.length < BARREL_MAX_ON_SCREEN + 4) this.freeHitSets.push(p.hitSet);
    this.propPool.release(p.spr);
  }

  private removePropAt(index: number): void {
    const p = this.props[index];
    this.props.splice(index, 1);
    this.releaseProp(p);
  }

  private openSupplyBox(p: FieldProp): void {
    const kinds = rollSupplyLoot();
    kinds.forEach((kind, i) => {
      const a = (i / kinds.length) * Math.PI * 2;
      const value = kind === 'coins' ? coinPouchValue('elite', this.host.elapsed()) : 0;
      this.host.loot.dropPickup(p.x + Math.cos(a) * 20, p.y + Math.sin(a) * 20, kind, value);
    });
    this.host.fx.ring(p.x, p.y, 64, 0x7bd88f);
    for (let i = 0; i < 8; i++) this.host.fx.spark(p.x, p.y, 0x7bd88f, 1.1, 0.35);
    this.host.fx.text(p.x, p.y - 26, '补给开启', '#7bd88f');
    sfx.play('chestWin');
  }

  /** 引爆爆破桶：先 BFS 收集爆炸半径内互相波及的桶，一次性全部移除，再统一结算爆炸伤害 */
  private explodeBarrel(seed: FieldProp): void {
    const r = BARREL_BLAST_RADIUS;
    const batch: FieldProp[] = [seed];
    for (let i = 0; i < batch.length; i++) {
      const cur = batch[i];
      for (const other of this.props) {
        if (other.kind !== 'barrel' || batch.includes(other)) continue;
        if (distSq(other.x, other.y, cur.x, cur.y) <= r * r) batch.push(other);
      }
    }
    const positions = batch.map((b) => ({ x: b.x, y: b.y }));
    for (let i = this.props.length - 1; i >= 0; i--) {
      if (batch.includes(this.props[i])) this.removePropAt(i);
    }

    const dmg = barrelDamage(BARREL_BLAST_BASE_DMG, BARREL_BLAST_DMG_PER_MIN, this.host.elapsed());
    sfx.play('explode');
    for (const pos of positions) {
      this.host.fx.ring(pos.x, pos.y, r, 0xff7a3d);
      for (let i = 0; i < 16; i++) this.host.fx.spark(pos.x, pos.y, i % 2 === 0 ? 0xff7a3d : 0xffd166, 1.4, 0.4);
      // 先收集目标再结算伤害，避免在 hash 回调里嵌套触发其他爆炸
      this.scratch.length = 0;
      this.host.hash().forEachNear(pos.x, pos.y, r + 40, (e) => {
        if (e.hp <= 0) return;
        if (distSq(e.x, e.y, pos.x, pos.y) <= (r + e.radius) * (r + e.radius)) this.scratch.push(e);
      });
      for (const e of this.scratch) {
        if (e.hp > 0) this.host.dealDamage(e, dmg, 0xff9f43, 1.35);
      }
      this.scratch.length = 0;
    }
    this.host.addHitstop(0.025, 160);
  }

  // ---------------- 能量信标（站点充能） ----------------

  private updateBeacon(dt: number): void {
    if (!this.beacon.active) {
      this.timers.beaconIn = Math.max(0, this.timers.beaconIn - dt);
      if (this.timers.beaconIn <= 0 && !this.host.bossAlive()) {
        const pos = this.host.playerPos();
        const a = Math.random() * Math.PI * 2;
        this.beacon.active = true;
        this.beacon.x = pos.x + Math.cos(a) * BEACON_SPAWN_DIST;
        this.beacon.y = pos.y + Math.sin(a) * BEACON_SPAWN_DIST;
        this.beacon.progress = 0;
        this.beacon.ttl = BEACON_TTL;
        this.beacon.waveT = BEACON_WAVE_GAP;
        this.host.banner('能量信标出现', `站在光圈充能至 100%，获得首领级稀有翻倍抽卡券 · 限时 ${BEACON_TTL} 秒`);
        this.host.eventAlert('beacon', '信标 · 能量充能', '站入青色光圈充能，离开会缓慢掉进度', 2.4, '信', 0x46d8ff);
        sfx.play('event');
      }
      return;
    }

    const b = this.beacon;
    const pos = this.host.playerPos();
    b.ttl -= dt;
    const dist2 = distSq(b.x, b.y, pos.x, pos.y);
    if (dist2 > BEACON_LOSE_DIST * BEACON_LOSE_DIST) {
      this.host.fx.text(b.x, b.y - 30, '信号丢失', '#7bdff2');
      this.closeBeacon(false, '能量信标已丢失');
      return;
    }
    const inside = dist2 <= BEACON_RADIUS * BEACON_RADIUS;
    b.progress = stepBeaconProgress(b.progress, inside, dt);

    // 守点围攻：每隔几秒从信标外围刷一波疾行者向圈内压过来
    b.waveT -= dt;
    if (b.waveT <= 0) {
      b.waveT += BEACON_WAVE_GAP;
      const cap = spawnTuning(this.host.elapsed(), this.host.threat()).cap;
      const room = Math.max(0, Math.min(BEACON_WAVE_COUNT, cap - this.host.enemies().length));
      for (let i = 0; i < room; i++) {
        const angle = (i / Math.max(1, room)) * Math.PI * 2 + Math.random() * 0.4;
        const x = b.x + Math.cos(angle) * 250;
        const y = b.y + Math.sin(angle) * 250;
        this.host.enemySystem.spawnEnemy('runner', false, { x, y }, undefined, angle);
      }
    }

    if (b.progress >= 100) {
      this.rewardBeacon(b.x, b.y);
      this.closeBeacon(true, '');
    } else if (b.ttl <= 0) {
      this.host.fx.text(b.x, b.y - 30, '信标消散', '#c4b5fd');
      this.closeBeacon(false, '能量信标充能超时');
    }
  }

  private closeBeacon(completed: boolean, msg: string): void {
    this.beacon.active = false;
    this.timers.beaconIn = nextGap(BEACON_GAP_MIN, BEACON_GAP_MAX);
    if (!completed && msg) this.host.toast(msg);
  }

  private rewardBeacon(x: number, y: number): void {
    this.host.fx.ring(x, y, 170, 0x46d8ff);
    for (let i = 0; i < 20; i++) this.host.fx.spark(x, y, 0x46d8ff, 1.3, 0.5);
    // 首领级抽卡券（稀有卡概率翻倍）+ 属性宝石 + 金币袋，掉在信标中心由磁吸吸入
    this.host.loot.dropPickup(x, y, 'draw', 0, true);
    this.host.loot.dropPickup(x, y - 16, 'gem');
    this.host.loot.dropPickup(x, y + 16, 'coins', coinPouchValue('elite', this.host.elapsed()));
    this.host.banner('信标充能完成', '获得首领级抽卡券（稀有概率翻倍）+ 属性宝石 + 金币袋');
    sfx.play('evolve');
  }

  // ---------------- 限时追猎 ----------------

  private updateHunt(dt: number): void {
    if (!this.huntTarget) {
      this.timers.huntIn = Math.max(0, this.timers.huntIn - dt);
      if (this.timers.huntIn <= 0 && !this.host.bossAlive()) {
        this.spawnHuntTarget();
      }
      return;
    }

    const e = this.huntTarget;
    if (e.hp <= 0) {
      // 已被玩家击杀：掉落丰厚追猎奖励（击杀本身掉的金币经验照常保留）
      this.huntTarget = null;
      this.timers.huntIn = nextGap(HUNT_GAP_MIN, HUNT_GAP_MAX);
      this.host.loot.dropPickup(e.x, e.y, 'chest');
      this.host.loot.dropPickup(e.x - 18, e.y, 'gem');
      this.host.loot.dropPickup(e.x + 18, e.y, 'draw');
      this.host.fx.ring(e.x, e.y, 140, 0xffd166);
      this.host.banner('追猎成功', '信使掉落抽奖宝箱 + 属性宝石 + 额外抽卡券');
      sfx.play('levelup');
      return;
    }

    this.huntT -= dt;
    if (this.huntT <= 0) {
      // 超时逃跑：hp 置 0 但不走 killEnemy，由下一帧 cleanupEnemies 回池，不掉落不计击杀
      e.hp = 0;
      e.hunted = false;
      e.spr.setVisible(false);
      this.host.fx.ring(e.x, e.y, 90, 0xffd166);
      this.host.fx.text(e.x, e.y - 32, '信使逃脱', '#ffd166', 1.15);
      this.huntTarget = null;
      this.timers.huntIn = nextGap(HUNT_GAP_MIN, HUNT_GAP_MAX);
      return;
    }

    const pos = this.host.playerPos();
    const speed = this.host.playerSpeed() * HUNT_SPEED_RATIO;
    const next = stepFleePosition(e, pos, speed, this.huntOrbitDir, dt);
    // 每几秒换一次环绕方向，让追猎路线更有曲折感
    this.huntOrbitTimer -= dt;
    if (this.huntOrbitTimer <= 0) {
      this.huntOrbitTimer = 3.2;
      this.huntOrbitDir = -this.huntOrbitDir;
    }
    // 保持 e.strafeDir 干净，仅驱动坐标
    e.x = next.x;
    e.y = next.y;
    e.spr.setPosition(e.x, e.y).setRotation(Math.atan2(e.y - pos.y, e.x - pos.x));
  }

  private huntOrbitTimer = 3.2;

  private spawnHuntTarget(): void {
    const pos = this.host.playerPos();
    const pt = ringSpot(pos.x, pos.y, HUNT_ORBIT_DIST_MIN, HUNT_ORBIT_DIST_MAX);
    const e = this.host.enemySystem.spawnEnemy('runner', false, pt);
    e.hunted = true;
    e.hp = Math.round(e.hp * HUNT_HP_MUL);
    e.maxHp = e.hp;
    e.coins = e.coins * 3;
    e.xp = e.xp * 4;
    e.spr.setScale(1.3);
    this.huntTarget = e;
    this.huntT = HUNT_DURATION;
    this.huntOrbitDir = Math.random() < 0.5 ? -1 : 1;
    this.huntOrbitTimer = 3.2;
    this.host.banner('限时追猎 · 黄金信使', `25 秒内击杀逃跑的金色光环信使，获得抽奖宝箱！`);
    this.host.eventAlert('hunt', '追猎 · 黄金信使', '追击头顶金色倒计时环的逃跑信使', 2.6, '猎', 0xffd166);
    sfx.play('elite');
  }

  // ---------------- 纯绘制层 ----------------

  private draw(): void {
    const g = this.gfx;
    g.clear();
    if (this.beacon.active) {
      const b = this.beacon;
      const ratio = Math.max(0, Math.min(1, b.progress / 100));
      g.fillStyle(0x46d8ff, 0.07 + ratio * 0.12).fillCircle(b.x, b.y, BEACON_RADIUS);
      g.lineStyle(3, 0x46d8ff, 0.8).strokeCircle(b.x, b.y, BEACON_RADIUS);
      // 充能进度弧：从正上方顺时针绘制
      if (ratio > 0.005) {
        g.lineStyle(6, 0xffd166, 0.95);
        g.beginPath();
        g.arc(b.x, b.y, BEACON_RADIUS - 9, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
        g.strokePath();
      }
      // 中心信标水晶
      g.fillStyle(0x46d8ff, 1).fillTriangle(b.x, b.y - 18, b.x - 11, b.y, b.x + 11, b.y);
      g.fillStyle(0x46d8ff, 0.85).fillTriangle(b.x, b.y + 18, b.x - 11, b.y, b.x + 11, b.y);
      g.lineStyle(2, 0xffffff, 0.9).strokeCircle(b.x, b.y, 22);
    }

    if (this.huntTarget && this.huntTarget.hp > 0) {
      const e = this.huntTarget;
      const ratio = Math.max(0, Math.min(1, this.huntT / HUNT_DURATION));
      g.lineStyle(4, 0xffd166, 0.95);
      g.beginPath();
      g.arc(e.x, e.y, e.radius + 12, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
      g.strokePath();
      g.lineStyle(2, 0xffd166, 0.35).strokeCircle(e.x, e.y, e.radius + 18);
    }
  }
}
