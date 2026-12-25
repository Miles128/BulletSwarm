import Phaser from 'phaser';
import type { CoinDrop, Enemy, Pickup } from './entities';
import type { AttractConfig, PickupKind } from './drops';
import { SUPPLY_DROPS, coinDropPlan, coinPouchValue, pickGemStat, specialDrops, stepDrop } from './drops';
import { ObjectPool, hideSprite } from './pool';
import { coinGain, comboXpBonus } from './rules';
import { GEM_BONUS, HEAL_MIN, HEAL_RATIO, MEDKIT_HEAL_RATIO } from './constants';
import { UPGRADES } from './config';
import type { RunState } from './runState';
import type { FxSystem } from './fx';
import type { UpgradeDef } from './types';
import { sfx } from '../audio/sfx';

/** 金币磁吸参数：固定半径，避免每帧新建对象 */
const COIN_ATTRACT: AttractConfig = {
  magnetAfter: 1.5,
  radius: 100,
  baseSpeed: 220,
  speedGain: 6,
  pickRadius: 18,
  // 金币已合并经验，沿用较快的磁吸速度，击杀后立刻补上资源和经验（再加速 20%）
  speedMul: 1.8,
};

const PICKUP_ATTRACT: AttractConfig = {
  magnetAfter: 0.6,
  radius: 140,
  baseSpeed: 240,
  speedGain: 6,
  pickRadius: 24,
};

/** 宝箱与回血包：直接落在地图上不磁吸，需要玩家走近拾取 */
const GROUND_ATTRACT: AttractConfig = {
  magnet: false,
  magnetAfter: 0,
  radius: 0,
  baseSpeed: 0,
  speedGain: 0,
  pickRadius: 30,
};

/** 场上金币上限，超过后直接结算，避免合并后成型也堆满屏幕 */
const COIN_DROP_CAP = 500;

/** 场上掉落物上限，超过后金币直接入账，避免大量怪物同时死亡时丢奖励 */
const PICKUP_DROP_CAP = 40;

/** 掉落物对应的贴图名（不含主题前缀） */
export function pickupTexture(kind: PickupKind): string {
  if (kind === 'heal') return 'medkit';
  if (kind === 'gem') return 'gem';
  if (kind === 'coins') return 'coinbag';
  if (kind === 'chest') return 'chest';
  return 'ticket';
}

/** 掉落系统依赖：场景注入玩家位置、单局状态与升级结算入口 */
export interface LootHost {
  /** 按逻辑键取当前主题贴图 key */
  tex: (key: string) => string;
  /** 玩家当前位置（掉落物磁吸目标） */
  playerPos: () => { x: number; y: number };
  /** 当前单局状态：重开时整体替换，必须每次现取 */
  run: () => RunState;
  fx: FxSystem;
  /** 金币附带的经验：走升级判定 */
  gainXp: (n: number) => void;
  /** 抽奖宝箱与额外抽卡：由 GameScene 的升级面板实现 */
  openChest: () => void;
  /** bossReward 为 true 表示首领掉落的抽卡券：四选一稀有卡概率翻倍 */
  queueExtraPick: (bossReward?: boolean) => void;
  /** 属性宝石复用升级卡的定义与结算 */
  applyStatUpgrade: (up: UpgradeDef, fromCard?: boolean) => void;
  updateHud: () => void;
}

/**
 * 掉落系统：金币（合并经验）与怪物宝物的掉落、磁吸、拾取结算。
 * 所有数值与行为与拆分前完全一致，只是从 GameScene 迁出。
 */
export class LootSystem {
  private readonly coinsArr: CoinDrop[] = [];
  private readonly pickups: Pickup[] = [];
  private readonly coinPool: ObjectPool<Phaser.GameObjects.Image>;
  private readonly pickupPool: ObjectPool<Phaser.GameObjects.Image>;
  /** 磁吸参数按实例各存一份：稀有卡「拾荒者」会放大半径，不能改模块常量 */
  private readonly coinAttract: AttractConfig = { ...COIN_ATTRACT };
  private readonly pickupAttract: AttractConfig = { ...PICKUP_ATTRACT };
  private readonly groundAttract: AttractConfig = { ...GROUND_ATTRACT };

  constructor(
    scene: Phaser.Scene,
    private readonly host: LootHost
  ) {
    this.coinPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('coin')), hideSprite);
    this.pickupPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('medkit')), hideSprite);
  }

  /** 稀有卡拾取范围：每帧把磁吸半径 / 落地拾取距离刷成当前倍率，避免新建配置对象 */
  private applyPickupRange(): void {
    const mul = this.host.run().rareEffects.pickupRangeMul;
    this.coinAttract.radius = COIN_ATTRACT.radius * mul;
    this.pickupAttract.radius = PICKUP_ATTRACT.radius * mul;
    this.groundAttract.pickRadius = GROUND_ATTRACT.pickRadius * mul;
  }

  /** 重开一局：全部掉落物归还对象池 */
  reset(): void {
    for (const c of this.coinsArr) this.coinPool.release(c.spr);
    for (const p of this.pickups) this.pickupPool.release(p.spr);
    this.coinsArr.length = 0;
    this.pickups.length = 0;
  }

  /** 切换皮肤：已在场的掉落物换成本主题贴图 */
  applyTheme(): void {
    for (const c of this.coinsArr) c.spr.setTexture(this.host.tex('coin'));
    for (const p of this.pickups) p.spr.setTexture(this.host.tex(pickupTexture(p.kind)));
  }

  /**
   * 掉落金币，同时把该怪的经验挂在第一枚上：普通怪只掉一件，
   * 金币多的怪额外散落金币，保留开箱式金币雨。
   */
  dropCoins(x: number, y: number, n: number, xp = 0): void {
    const run = this.host.run();
    if (this.coinsArr.length >= COIN_DROP_CAP) {
      run.coins += n;
      if (xp > 0) {
        run.totalXp += xp;
        this.host.gainXp(xp);
      }
      return;
    }
    const plan = coinDropPlan(n);

    const push = (value: number, orbXp: number): void => {
      const spr = this.coinPool.acquire();
      const size = orbXp > 0 ? 1 + Math.min(orbXp, 30) * 0.012 : 1;
      spr
        .setTexture(this.host.tex('coin'))
        .setPosition(x, y)
        .setDepth(8)
        .setVisible(true)
        .setActive(true)
        .setAlpha(1)
        .setScale(size, size)
        .clearTint();
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 60;
      this.coinsArr.push({
        spr,
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        value,
        xp: orbXp,
        size,
        t: 0,
      });
    };

    for (let i = 0; i < plan.merged; i++) push(plan.mergedValue, i === 0 ? xp : 0);
    for (let i = 0; i < plan.extra; i++) push(1, 0);
  }

  updateCoins(dt: number): void {
    const run = this.host.run();
    const player = this.host.playerPos();
    this.applyPickupRange();
    for (let i = this.coinsArr.length - 1; i >= 0; i--) {
      const c = this.coinsArr[i];
      const picked = stepDrop(c, dt, player, this.coinAttract);

      // 金币翻转：绕竖轴转动的经典硬币动画，和圆形的怪一眼区分
      c.spr.setPosition(c.x, c.y).setScale(Math.cos(c.t * 6) * c.size, c.size);
      if (picked) {
        // 连杀加成：金币每 10 连 +10%（上限 +100%），经验每 20 连 +5%（上限 +50%）
        run.coins += coinGain(c.value, run.coinMul, run.combo);
        if (c.xp > 0) {
          run.totalXp += c.xp;
          this.host.gainXp(c.xp * run.xpMul * (1 + comboXpBonus(run.combo)));
        }
        this.coinPool.release(c.spr);
        this.coinsArr.splice(i, 1);
        sfx.play('coin');
      }
    }
  }

  /**
   * 首领结算前收尾：把场上剩余的金币与金币袋直接入账（金币面额、经验、诅咒与连杀加成都按拾取口径）。
   * 经验不在这里触发升级，交给调用方在结算前走完升级面板。
   */
  collectPendingLoot(): void {
    const run = this.host.run();
    for (let i = this.coinsArr.length - 1; i >= 0; i--) {
      const c = this.coinsArr[i];
      run.coins += coinGain(c.value, run.coinMul, run.combo);
      if (c.xp > 0) {
        run.totalXp += c.xp;
        run.xp += c.xp * run.xpMul * (1 + comboXpBonus(run.combo));
      }
      this.coinPool.release(c.spr);
      this.coinsArr.splice(i, 1);
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.kind !== 'coins') continue;
      this.gainPouch(p.value);
      this.pickupPool.release(p.spr);
      this.pickups.splice(i, 1);
    }
  }

  /** 怪物宝物掉落：首领 / 宝箱虫 / 精英 / 普通怪按各自规则抽取 */
  dropSpecial(e: Enemy): void {
    const run = this.host.run();
    for (const drop of specialDrops(e.kind, Math.random, run.threat, run.dropMul)) {
      const value = drop.kind === 'coins' ? coinPouchValue(e.kind, run.elapsed) : 0;
      const bossReward = e.kind === 'boss' && drop.kind === 'draw';
      this.dropPickup(e.x + drop.dx, e.y + drop.dy, drop.kind, value, bossReward);
    }
  }

  /** 空投补给：在落点周围生成固定组合的掉落物，不占用敌人空位 */
  dropSupply(x: number, y: number): void {
    SUPPLY_DROPS.forEach((kind, i) => {
      const a = (i / SUPPLY_DROPS.length) * Math.PI * 2;
      this.dropPickup(x + Math.cos(a) * 26, y + Math.sin(a) * 26, kind);
    });
    this.host.fx.ring(x, y, 72, 0x7bd88f);
    for (let i = 0; i < 8; i++) this.host.fx.spark(x, y, 0x7bd88f, 1, 0.45);
    sfx.play('coin');
  }

  dropPickup(x: number, y: number, kind: PickupKind, value = 0, bossReward = false): void {
    if (this.pickups.length > PICKUP_DROP_CAP) {
      // 场上掉落已满：金币直接入账，避免大量怪物同时死亡时丢奖励
      if (kind === 'coins') this.gainPouch(value);
      return;
    }
    const spr = this.pickupPool.acquire();
    spr
      .setTexture(this.host.tex(pickupTexture(kind)))
      .setPosition(x, y)
      .setDepth(8)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .clearTint()
      .setScale(1);
    const a = Math.random() * Math.PI * 2;
    const s = 20 + Math.random() * 40;
    this.pickups.push({
      spr,
      kind,
      value,
      scale: 1,
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      t: 0,
      bossReward,
    });
  }

  updatePickups(dt: number): void {
    const run = this.host.run();
    const player = this.host.playerPos();
    this.applyPickupRange();
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      // 本帧已因升级 / 卡牌弹出面板，剩余的掉落物留到恢复后处理
      if (run.levelUpOpen) break;
      const p = this.pickups[i];
      const ground = p.kind === 'heal' || p.kind === 'chest';
      const picked = stepDrop(p, dt, player, ground ? this.groundAttract : this.pickupAttract);

      p.spr.setPosition(p.x, p.y).setScale(p.scale * (1 + Math.sin(p.t * 8) * 0.1));
      if (picked) {
        this.collectPickup(p);
        this.pickupPool.release(p.spr);
        this.pickups.splice(i, 1);
      }
    }
  }

  private collectPickup(p: Pickup): void {
    const run = this.host.run();
    const player = this.host.playerPos();
    if (p.kind === 'heal') {
      // 医疗包固定按「初始生命」结算，不随升级后的生命上限膨胀
      const heal = Math.round(run.baseStats.maxHp * MEDKIT_HEAL_RATIO);
      run.hp = Math.min(run.maxHp, run.hp + heal);
      this.host.fx.text(player.x, player.y - 28, `+${heal}`, '#7bd88f');
      this.host.fx.ring(player.x, player.y, 54, 0x7bd88f);
      this.host.updateHud();
      return;
    }
    if (p.kind === 'coins') {
      const gain = this.gainPouch(p.value);
      this.host.fx.text(player.x, player.y - 28, `+${gain}`, '#ffd166');
      this.host.fx.ring(player.x, player.y, 54, 0xffd166);
      return;
    }
    if (p.kind === 'chest') {
      this.host.openChest();
      return;
    }
    if (p.kind === 'draw') {
      this.host.queueExtraPick(p.bossReward === true);
      return;
    }
    this.applyGemBuff();
  }

  /** 额外金币面额结算：受诅咒金币倍率与连杀加成影响 */
  private gainPouch(value: number): number {
    const run = this.host.run();
    const gain = coinGain(value, run.coinMul, run.combo);
    run.coins += gain;
    return gain;
  }

  /** 属性宝石：沿用升级卡的定义与结算，随机一项 +2%，对应属性满级后折算回血 */
  private applyGemBuff(): void {
    const run = this.host.run();
    const player = this.host.playerPos();
    const gem = pickGemStat();
    const up = UPGRADES.find((u) => u.id === gem.id);
    if (!up || (run.statStacks.get(up.id) ?? 0) >= up.max) {
      const heal = Math.max(HEAL_MIN, Math.round(run.maxHp * HEAL_RATIO));
      run.hp = Math.min(run.maxHp, run.hp + heal);
      this.host.fx.text(player.x, player.y - 28, `属性已满 +${heal}`, '#7bd88f');
    } else {
      this.host.applyStatUpgrade({ ...up, value: GEM_BONUS });
      this.host.fx.text(player.x, player.y - 28, `${up.name} +${Math.round(GEM_BONUS * 100)}%`, '#c4b5fd');
    }
    this.host.fx.ring(player.x, player.y, 60, 0xa78bfa);
    this.host.updateHud();
  }
}
