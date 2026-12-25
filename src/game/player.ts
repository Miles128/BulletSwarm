import Phaser from 'phaser';
import type { Enemy } from './entities';
import type { UltimateDef } from './types';
import { ULTIMATE_BY_ID } from './config';
import { curseRegenTick, executeDamage, highestHpIndex, sanctuaryRegen, smiteDamage, ultimateCooldown } from './rules';
import { ultimateCdLevel } from './ultimates';
import {
  BASE_SPEED,
  BURN_DPS,
  BURN_TICK,
  CONTACT_CD,
  CONTACT_PAD,
  HIT_COOLDOWN,
  PLAYER_BLOCK_RADIUS,
  REGEN_INTERVAL,
  THORN_KNOCKBACK,
  ULT_GUARD_HEAL,
  ULT_GUARD_TICK,
  ULT_SANCTUARY_REGEN_DURATION,
  ULT_SANCTUARY_REGEN_TICK,
  ULT_SMITE_BOSS_MUL,
  UNDYING_HEAL,
} from './constants';
import type { MetaProgress } from './meta';
import type { RunState } from './runState';
import type { FxSystem } from './fx';
import type { Ui } from '../ui/ui';
import { sfx } from '../audio/sfx';

/** 玩家操作输入：键盘按键由 GameScene 持有，触屏以方向向量单独给出 */
export interface PlayerInput {
  cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  wasd: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  /** 冲刺 */
  space: Phaser.Input.Keyboard.Key;
  shift: Phaser.Input.Keyboard.Key;
  /** 静音 */
  mute: Phaser.Input.Keyboard.Key;
  /** 切换皮肤 */
  theme: Phaser.Input.Keyboard.Key;
  /** 释放大招 */
  ult: Phaser.Input.Keyboard.Key;
  /** 触屏输出（-1 ~ 1，无输入为 0）：按住屏幕任意位置朝该方向移动 */
  touch: { x: number; y: number };
}

/** 玩家系统依赖：场景注入单局状态、敌人列表与结算入口 */
export interface PlayerHost {
  /** 当前单局状态：重开时整体替换，必须每次现取 */
  run: () => RunState;
  player: () => Phaser.GameObjects.Image;
  input: () => PlayerInput;
  ui: Ui;
  fx: FxSystem;
  /** 局外存档：读取大招冷却强化等级 */
  meta: () => MetaProgress;
  /** 本局是否进行中：开始页与结算后不响应大招 */
  running: () => boolean;
  /** 场上敌人列表：烫伤 / 处决 / 天罚共用 */
  enemies: () => readonly Enemy[];
  killEnemy: (e: Enemy) => void;
  dealDamage: (e: Enemy, base: number, color?: number, fxK?: number) => number;
  addHitstop: (sec: number, throttleMs: number) => void;
  /** 阵亡流程留在 GameScene：复活询问与结算都在那里 */
  endRun: () => void;
  updateHud: () => void;
  /** 冲刺成功钩子：供角色专属机制（如镖客冲刺甩镖）与场地玩法使用 */
  onDash?: () => void;
  /** 随机地形阻挡：把玩家圆形碰撞体推出岩柱 */
  blockBody?: (body: { x: number; y: number }, radius: number) => void;
  toggleTheme: () => void;
  tex: (key: string) => string;
  blendMode: () => Phaser.BlendModes;
}

/** 冲刺持续时间与基础冷却（秒）：冷却会被「备用冲刺」的倍率放大 */
const DASH_TIME = 0.16;
const DASH_COOLDOWN = 2.2;

/**
 * 玩家系统：移动 / 冲刺、回血、自带烫伤、受击与全部大招效果。
 * 行为与拆分前完全一致，只是从 GameScene 迁出。
 */
export class PlayerController {
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: PlayerHost
  ) {}

  /** 冲刺瞬间锁定的航向：冲刺期间不再跟随输入拐弯 */
  private dashAngle = 0;

  /** 雷电冲刺：本段冲刺结束后是否还要在落点补一道雷 */
  private dashBoltPending = false;

  private get run(): RunState {
    return this.host.run();
  }

  private get player(): Phaser.GameObjects.Image {
    return this.host.player();
  }

  /** 合并键盘与触屏方向盘，返回归一化前的移动向量与长度 */
  private moveVector(input: PlayerInput): { x: number; y: number; len: number } {
    let ix = 0;
    let iy = 0;
    if (input.cursors.left.isDown || input.wasd.A.isDown) ix -= 1;
    if (input.cursors.right.isDown || input.wasd.D.isDown) ix += 1;
    if (input.cursors.up.isDown || input.wasd.W.isDown) iy -= 1;
    if (input.cursors.down.isDown || input.wasd.S.isDown) iy += 1;

    if (input.touch.x !== 0 || input.touch.y !== 0) {
      ix = input.touch.x;
      iy = input.touch.y;
    }

    const len = Math.hypot(ix, iy);
    if (len > 1) return { x: ix / len, y: iy / len, len: 1 };
    return { x: ix, y: iy, len };
  }

  /**
   * 冲刺：键盘（空格 / Shift）与触屏按钮共用入口。
   * 方向取当前输入，没有输入时沿当前朝向，冲刺期间航向锁定。
   */
  tryDash(): void {
    const run = this.run;
    if (!this.host.running() || run.over || run.paused || run.levelUpOpen || run.settleOpen) return;
    if (run.dashCharges <= 0) return;
    const eff = run.rareEffects;
    const move = this.moveVector(this.host.input());
    this.dashAngle = move.len > 0.01 ? Math.atan2(move.y, move.x) : run.facing;
    run.dashT = DASH_TIME;
    // 备用冲刺：先扣本次次数，冷却从下一次充能开始计
    run.dashCharges -= 1;
    if (run.dashCd <= 0) run.dashCd = DASH_COOLDOWN * eff.dashCdMul;
    run.iframeT = Math.max(run.iframeT, 0.35);
    // 战术撤退：冲刺结束后的减伤窗口从冲刺开始计，结束时正好剩满额时长
    if (eff.dashGuard > 0) run.dashGuardT = DASH_TIME + eff.dashGuardTime;
    // 雷电冲刺：起点立刻落雷，终点在冲刺结束时补一道
    if (eff.dashBoltDmg > 0) {
      this.dashBoltPending = true;
      this.strikeBolt(this.player.x, this.player.y, eff.dashBoltRadius, eff.dashBoltDmg);
    }
    sfx.play('dash');
    this.host.onDash?.();
  }

  /** 雷电冲刺的单道落雷：半径内的敌人各吃一次基础伤害 */
  private strikeBolt(x: number, y: number, radius: number, base: number): void {
    this.host.fx.ring(x, y, radius, 0xfff1a8);
    for (let i = 0; i < 10; i++) {
      this.host.fx.spark(x, y, i % 2 === 0 ? 0xfff1a8 : 0xffd166, 1.2, 0.35);
    }
    sfx.play('crit');
    const list = this.host.enemies().slice();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.hp <= 0) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const pad = radius + e.radius;
      if (dx * dx + dy * dy > pad * pad) continue;
      this.host.dealDamage(e, base, 0xfff1a8, 1.2);
    }
  }

  updatePlayer(dt: number): void {
    const run = this.run;
    const input = this.host.input();
    const move = this.moveVector(input);
    let ix = move.x;
    let iy = move.y;

    // 冲刺充能：只有次数不满时才走冷却；冷却归零补一层
    if (run.dashCharges < run.dashMaxCharges) {
      run.dashCd = Math.max(0, run.dashCd - dt);
      if (run.dashCd <= 0) {
        run.dashCharges += 1;
        if (run.dashCharges < run.dashMaxCharges) {
          run.dashCd = DASH_COOLDOWN * run.rareEffects.dashCdMul;
        }
      }
    } else {
      run.dashCd = 0;
    }
    const dashing = run.dashT > 0;
    run.dashT = Math.max(0, run.dashT - dt);
    // 雷电冲刺：冲刺结束的瞬间在落点补一道雷
    if (dashing && run.dashT === 0 && this.dashBoltPending) {
      this.dashBoltPending = false;
      const eff = run.rareEffects;
      this.strikeBolt(this.player.x, this.player.y, eff.dashBoltRadius, eff.dashBoltDmg);
    }
    run.dashGuardT = Math.max(0, run.dashGuardT - dt);
    if (run.thornCd > 0) run.thornCd = Math.max(0, run.thornCd - dt);
    if (input.mute.isDown && Phaser.Input.Keyboard.JustDown(input.mute)) {
      sfx.toggle();
      this.host.ui.setSfxMuted(sfx.isMuted);
    }
    if (Phaser.Input.Keyboard.JustDown(input.theme)) this.host.toggleTheme();
    if (Phaser.Input.Keyboard.JustDown(input.space) || Phaser.Input.Keyboard.JustDown(input.shift)) {
      this.tryDash();
    }

    if (run.dashT > 0) {
      ix = Math.cos(this.dashAngle);
      iy = Math.sin(this.dashAngle);
      run.facing = this.dashAngle;
    } else if (move.len > 0.01) {
      run.facing = Math.atan2(iy, ix);
    }

    const dashMul = 3.4 * run.rareEffects.dashDistanceMul;
    const speed = BASE_SPEED * run.speedMul * this.ultMoveSpeedMul() * (run.dashT > 0 ? dashMul : 1);
    this.player.x += ix * speed * dt;
    this.player.y += iy * speed * dt;
    this.host.blockBody?.(this.player, PLAYER_BLOCK_RADIUS);
    this.player.setRotation(run.facing);

    // 静如止水：有输入或正在冲刺都算移动，静止计时立刻清零
    if (run.dashT > 0 || move.len > 0.01) run.stillT = 0;
    else run.stillT += dt;

    this.updateShield(dt);

    run.iframeT = Math.max(0, run.iframeT - dt);
    run.contactT = Math.max(0, run.contactT - dt);
    if (run.playerFlashUntil && this.scene.time.now > run.playerFlashUntil) {
      this.player.clearTint();
      run.playerFlashUntil = 0;
    }
  }

  /** 相位护盾：按充能间隔逐层补盾，满层时计时归零 */
  private updateShield(dt: number): void {
    const run = this.run;
    const eff = run.rareEffects;
    if (eff.shieldMax <= 0 || run.shieldCharges >= eff.shieldMax) {
      run.shieldRechargeT = 0;
      return;
    }
    run.shieldRechargeT += dt;
    if (run.shieldRechargeT < eff.shieldRecharge) return;
    run.shieldRechargeT = 0;
    run.shieldCharges += 1;
    this.host.fx.text(this.player.x, this.player.y - 34, '护盾 +1', '#7bdff2');
    this.host.updateHud();
  }

  // ---------------- 大招 ----------------

  /** 当前装备的大招定义（未装备返回 undefined），HUD 也读这一份 */
  ultDef(): UltimateDef | undefined {
    return ULTIMATE_BY_ID.get(this.run.ultId);
  }

  /** 某个持续型大招是否正在生效 */
  private ultActive(kind: string): boolean {
    return this.run.ultKind === kind && this.run.ultBuffT > 0;
  }

  /** 狂暴：攻击间隔倍率（攻速 +value，即间隔 ×1/(1+value)） */
  ultAttackIntervalMul(): number {
    const def = this.ultDef();
    if (!def || !this.ultActive('frenzy')) return 1;
    return 1 / (1 + def.value);
  }

  /** 疾行：移动速度倍率（移速 +value） */
  ultMoveSpeedMul(): number {
    const def = this.ultDef();
    if (!def || !this.ultActive('rush')) return 1;
    return 1 + def.value;
  }

  /** 铁壁：受到伤害的倍率 */
  private ultDamageTakenMul(): number {
    const def = this.ultDef();
    if (!def || !this.ultActive('ironwall')) return 1;
    return Math.max(0.1, 1 - def.value);
  }

  /** 时滞：全场敌人减速倍率（1 = 不减速），首领在 enemies.ts 里再减半 */
  ultSlowMul(): number {
    const def = this.ultDef();
    if (!def || !this.ultActive('timelapse')) return 1;
    return Math.max(0, 1 - def.value);
  }

  /** 大招冷却与增益计时：铁壁 / 圣愈回血节拍、增益到期清理、R 键释放 */
  updateUltimate(dt: number): void {
    const run = this.run;
    if (run.ultCd > 0) run.ultCd = Math.max(0, run.ultCd - dt);
    if (run.ultBuffT > 0) {
      if (run.ultKind === 'ironwall') {
        run.ultTickT += dt;
        while (run.ultTickT >= ULT_GUARD_TICK) {
          run.ultTickT -= ULT_GUARD_TICK;
          if (run.hp < run.maxHp) {
            run.hp = Math.min(run.maxHp, run.hp + ULT_GUARD_HEAL);
            this.host.fx.text(this.player.x, this.player.y - 30, `+${ULT_GUARD_HEAL}`, '#7bd88f');
            this.host.updateHud();
          }
        }
      } else if (run.ultKind === 'sanctuary') {
        run.ultTickT += dt;
        while (run.ultTickT >= ULT_SANCTUARY_REGEN_TICK) {
          run.ultTickT -= ULT_SANCTUARY_REGEN_TICK;
          if (run.hp < run.maxHp) {
            const heal = sanctuaryRegen(run.maxHp);
            run.hp = Math.min(run.maxHp, run.hp + heal);
            this.host.fx.text(this.player.x, this.player.y - 30, `+${heal}`, '#7bd88f');
            this.host.updateHud();
          }
        }
      }
      run.ultBuffT = Math.max(0, run.ultBuffT - dt);
      if (run.ultBuffT <= 0) run.ultKind = '';
    }
    if (Phaser.Input.Keyboard.JustDown(this.host.input().ult)) this.tryUltimate();
  }

  /** 释放本局装备的大招：冷却就绪才生效，释放后立刻进入冷却 */
  tryUltimate(): void {
    const run = this.run;
    if (!this.host.running() || run.over || run.paused || run.levelUpOpen || run.settleOpen) return;
    const def = this.ultDef();
    if (!def) {
      this.host.ui.toast('本局未装备大招');
      return;
    }
    if (run.ultCd > 0) return;
    // 处决必须先锁定目标：场上无怪时不浪费冷却
    const executeTarget = def.id === 'execute' ? this.strongestEnemy() : null;
    if (def.id === 'execute' && !executeTarget) {
      this.host.ui.toast('场上没有可轰击的敌人');
      return;
    }
    // 冷却按局外强化等级计算：180 秒起，每级 -10 秒，最低 60 秒
    run.ultCd = ultimateCooldown(ultimateCdLevel(this.host.meta(), def.id));
    run.ultUses += 1;

    const px = this.player.x;
    const py = this.player.y;
    this.host.fx.ring(px, py, 200, def.color);
    for (let i = 0; i < 22; i++) {
      this.host.fx.spark(px, py, def.color, 1.1 + Math.random() * 0.5, 0.5);
    }
    this.host.ui.showBanner(`大招 · ${def.name}`, def.desc);
    sfx.play('bossRage');

    if (def.id === 'frenzy' || def.id === 'rush' || def.id === 'ironwall' || def.id === 'timelapse') {
      run.ultKind = def.id;
      run.ultBuffT = def.duration;
      run.ultTickT = 0;
    } else if (def.id === 'sanctuary') {
      // 圣愈：立即回满生命 + 3 秒无敌，随后进入 10 秒持续回血窗口
      const before = run.hp;
      run.hp = Math.min(run.maxHp, before + Math.max(1, Math.round(run.maxHp * def.value)));
      const healed = Math.round(run.hp - before);
      run.iframeT = Math.max(run.iframeT, def.duration);
      run.ultKind = 'sanctuary';
      run.ultBuffT = ULT_SANCTUARY_REGEN_DURATION;
      run.ultTickT = 0;
      if (healed > 0) this.host.fx.text(px, py - 44, `+${healed}`, '#7bd88f', 1.6);
    } else if (def.id === 'execute') {
      if (executeTarget) this.executeStrongest(executeTarget, def);
    } else {
      this.smiteAll(def);
    }
    this.host.updateHud();
  }

  /** 处决目标：场上当前生命最高的敌人，跳过已死亡待清理的目标 */
  private strongestEnemy(): Enemy | null {
    const list = this.host.enemies();
    const idx = highestHpIndex(list.map((e) => e.hp));
    return idx >= 0 ? list[idx] : null;
  }

  /** 处决：天降光柱轰击单体，按目标最大生命比例扣血（不吃增伤与暴击） */
  private executeStrongest(target: Enemy, def: UltimateDef): void {
    const beam = this.scene.add
      .image(target.x, target.y - 220, this.host.tex('dot'))
      .setDepth(31)
      .setBlendMode(this.host.blendMode())
      .setTint(def.color)
      .setScale(2.4, 14)
      .setAlpha(0.9);
    this.scene.tweens.add({
      targets: beam,
      y: target.y,
      scaleY: 4,
      alpha: 0,
      duration: 240,
      onComplete: () => beam.destroy(),
    });
    this.host.fx.ring(target.x, target.y, Math.max(120, target.radius * 3), def.color);
    for (let i = 0; i < 18; i++) {
      this.host.fx.spark(target.x, target.y, def.color, 1.2 + Math.random() * 0.6, 0.6);
    }

    const dmg = executeDamage(target.maxHp, def.value);
    target.hp -= dmg;
    this.run.meters.dmg += dmg;
    target.flashUntil = this.scene.time.now + 120;
    target.spr.setTint(0xffffff);
    this.host.fx.text(target.x, target.y - target.radius - 8, `-${dmg}`, '#ffd166', 1.8);
    this.host.fx.text(target.x, target.y - target.radius - 40, `${Math.round(def.value * 100)}%`, '#ff9f43', 1.3);
    sfx.play('crit');
    this.host.addHitstop(0.06, 0);
    if (target.hp <= 0) this.host.killEnemy(target);
  }

  /** 天罚：对屏幕内的敌人结算全屏伤害，首领只承受 50% */
  private smiteAll(def: UltimateDef): void {
    const base = smiteDamage(def.value, this.run.elapsed);
    const cam = this.scene.cameras.main.worldView;
    const pad = 80;
    // 击杀可能触发分裂等入场，固定长度遍历，新怪留到下一帧
    const list = this.host.enemies().slice();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.hp <= 0) continue;
      if (e.x < cam.x - pad || e.x > cam.right + pad || e.y < cam.y - pad || e.y > cam.bottom + pad) {
        continue;
      }
      const dmg = e.kind === 'boss' ? base * ULT_SMITE_BOSS_MUL : base;
      this.host.dealDamage(e, dmg, def.color, 1.4);
    }
  }

  // ---------------- 恢复 ----------------

  updateRegen(dt: number): void {
    const run = this.run;
    // 局内再生按层给整数，局外「再生」是每 4 秒 0.1 点的小数，两者共用一个节拍
    const perTick = run.regenStacks + run.metaRegen;
    if (perTick <= 0) {
      run.regenT = 0;
    } else {
      run.regenT += dt;
      while (run.regenT >= REGEN_INTERVAL) {
        run.regenT -= REGEN_INTERVAL;
        if (run.hp >= run.maxHp) continue;
        run.hp = Math.min(run.maxHp, run.hp + perTick);
        this.host.fx.text(this.player.x, this.player.y - 30, `+${Number(perTick.toFixed(1))}`, '#7bd88f');
        this.host.updateHud();
      }
    }

    // 诅咒回春：独立 5 秒节拍，与再生的 4 秒节拍互不影响
    const tick = curseRegenTick(run.curseRegenT, run.curseRegen, dt);
    run.curseRegenT = tick.t;
    if (tick.heal > 0 && run.hp < run.maxHp) {
      run.hp = Math.min(run.maxHp, run.hp + tick.heal);
      this.host.fx.text(this.player.x, this.player.y - 30, `+${tick.heal}`, '#7bd88f');
      this.host.updateHud();
    }

    // 静如止水：站定满 2 秒后按每秒 1% 最大生命回复，移动即中断
    const eff = run.rareEffects;
    if (eff.stillRegenPct <= 0 || run.stillT < eff.stillDelay) {
      run.stillHealT = 0;
      return;
    }
    run.stillHealT += dt;
    while (run.stillHealT >= 1) {
      run.stillHealT -= 1;
      if (run.hp >= run.maxHp) continue;
      const heal = Math.max(1, Math.round(run.maxHp * eff.stillRegenPct));
      run.hp = Math.min(run.maxHp, run.hp + heal);
      this.host.fx.text(this.player.x, this.player.y - 30, `+${heal}`, '#7bd88f');
      this.host.updateHud();
    }
  }

  /**
   * 自带烫伤：进入贴身攻击范围（与普通怪接触攻击同一判定）的敌人按节拍掉血。
   * 伤害随全局伤害加成提升，不走暴击 / 吸血，也不计入武器统计。
   */
  updateBurn(dt: number): void {
    const run = this.run;
    const mul = run.dmgMul * run.metaDmgMul;
    const dmg = Math.max(1, Math.round(BURN_DPS * BURN_TICK * mul));
    const list = this.host.enemies();
    // 固定长度：烫死目标可能触发分裂怪入场，新怪留到下一帧再结算
    const count = list.length;
    for (let i = 0; i < count; i++) {
      const e = list[i];
      if (e.hp <= 0) continue;
      const pad = e.radius + CONTACT_PAD;
      const dx = e.x - this.player.x;
      const dy = e.y - this.player.y;
      if (dx * dx + dy * dy > pad * pad) {
        // 离开贴身范围即清空节拍，重新贴上来立刻生效
        e.burnT = 0;
        continue;
      }
      e.burnT -= dt;
      if (e.burnT > 0) continue;
      e.burnT += BURN_TICK;
      e.hp -= dmg;
      run.meters.dmg += dmg;
      e.flashUntil = this.scene.time.now + 70;
      // Boss 前摇有自己的技能染色，烫伤只扣血不改色，避免预警色被盖掉
      if (e.kind !== 'boss') e.spr.setTint(0xffa94d);
      if (this.scene.time.now - run.burnTextAt >= 90) {
        run.burnTextAt = this.scene.time.now;
        this.host.fx.text(e.x, e.y - e.radius - 8, String(dmg), '#ffb347', 0.9);
      }
      if (e.hp <= 0) this.host.killEnemy(e);
    }
  }

  // ---------------- 受击 ----------------

  /** 普通怪贴身攻击：0.5 秒独立攻击间隔，共享受击间隔只负责同帧多怪保护 */
  tryContactAttack(dmg: number): boolean {
    const run = this.run;
    if (run.contactT > 0) return false;
    run.contactT = CONTACT_CD;
    this.damagePlayer(dmg);
    return true;
  }

  damagePlayer(dmg: number): void {
    const run = this.run;
    const eff = run.rareEffects;
    // 受击即打断无伤计时，供成就判定「连续不受伤时长」
    run.noHitT = 0;

    // 相位护盾：优先消耗一层，完全抵挡这次伤害
    if (run.shieldCharges > 0) {
      run.shieldCharges -= 1;
      run.shieldRechargeT = 0;
      if (run.iframeT < HIT_COOLDOWN) run.iframeT = HIT_COOLDOWN;
      run.playerFlashUntil = this.scene.time.now + 90;
      this.player.setTint(0x7bdff2);
      this.host.fx.ring(this.player.x, this.player.y, 120, 0x7bdff2);
      this.host.fx.text(this.player.x, this.player.y - 40, '护盾抵挡', '#7bdff2');
      sfx.play('hit');
      this.host.updateHud();
      return;
    }

    // 战术撤退：冲刺结束后的减伤窗口按乘区结算
    const guard = run.dashGuardT > 0 ? 1 - eff.dashGuard : 1;
    run.hp -= dmg * run.enemyDmgMul * run.playerDmgTakenMul * this.ultDamageTakenMul() * guard;
    // 旧版 1.1 秒无敌帧已关闭，只留极短间隔防止同帧被多只怪叠加结算
    if (run.iframeT < HIT_COOLDOWN) run.iframeT = HIT_COOLDOWN;
    run.playerFlashUntil = this.scene.time.now + 90;
    this.player.setTintFill(0xff6b6b);
    this.scene.cameras.main.shake(90, 0.004);
    run.combo = 0;
    run.comboUntil = 0;
    sfx.play('hurt');
    // 荆棘之心：受击就把周围敌人反打一波并推开，冷却由叠层缩短
    this.triggerThorns();
    if (run.hp <= 0) {
      // 局外「不屈」：每级一次免死，致死伤害被免疫并回复 35% 生命
      if (run.undyingCharges > 0) {
        run.undyingCharges -= 1;
        run.hp = Math.round(run.maxHp * UNDYING_HEAL);
        run.iframeT = Math.max(run.iframeT, 1.2);
        this.host.fx.text(this.player.x, this.player.y - 40, '不屈', '#ffd166', 1.8);
        this.host.fx.ring(this.player.x, this.player.y, 150, 0xffd166);
        const left = run.undyingCharges > 0 ? `（剩 ${run.undyingCharges} 次）` : '';
        this.host.ui.showBanner('不屈', `免于一死 · 回复 35% 生命${left}`);
        sfx.play('levelup');
        this.host.updateHud();
        return;
      }
      run.hp = 0;
      this.host.endRun();
    }
  }

  /** 荆棘之心：受击时对周围敌人造成基础伤害并沿远离玩家的方向击退 */
  private triggerThorns(): void {
    const run = this.run;
    const eff = run.rareEffects;
    if (eff.thornDmg <= 0 || run.thornCd > 0) return;
    const px = this.player.x;
    const py = this.player.y;
    run.thornCd = eff.thornCd;
    this.host.fx.ring(px, py, eff.thornRadius, 0xff6b6b);
    for (let i = 0; i < 12; i++) {
      this.host.fx.spark(px, py, 0xff6b6b, 1.1, 0.35);
    }
    // 击杀可能触发分裂怪入场，先拷一份列表，新怪留到下一帧
    const list = this.host.enemies().slice();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.hp <= 0) continue;
      const dx = e.x - px;
      const dy = e.y - py;
      const dist = Math.hypot(dx, dy);
      if (dist > eff.thornRadius + e.radius) continue;
      if (dist > 0.01) {
        e.x += (dx / dist) * THORN_KNOCKBACK;
        e.y += (dy / dist) * THORN_KNOCKBACK;
      }
      this.host.dealDamage(e, eff.thornDmg, 0xff6b6b, 1.2);
    }
  }
}
