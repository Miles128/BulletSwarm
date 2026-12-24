import type { Enemy } from '../game/entities';
import type { RunState } from '../game/runState';
import type { FxSystem } from '../game/fx';
import type { EnemySystem } from '../game/enemies';
import type { LootSystem } from '../game/loot';
import type { Ui } from '../ui/ui';
import { BOSS_TIMES, COMBO_WINDOW, LEECH_BOSS_MULT, LEECH_ELITE_MULT } from '../game/constants';
import {
  lifestealAccrue,
  lifestealCap,
  lifestealHeal,
  lifestealKillHeal,
  rollDamage,
  vulnDamageMul,
} from '../game/rules';
import { canExecute } from '../game/rareCards';
import { WEAPON_FX } from '../game/theme';
import { sfx } from '../audio/sfx';

/**
 * 战斗结算编排所需场景能力：伤害 / 击杀 / 吸血 / 连杀都只经这里落地。
 * 场景以自身实例满足该接口，战斗流程不反向持有场景其他字段。
 */
export interface CombatHost {
  readonly ui: Ui;
  readonly fx: FxSystem;
  readonly enemySystem: EnemySystem;
  readonly loot: LootSystem;
  readonly player: { readonly x: number; readonly y: number };
  getRun(): RunState;
  /** 毫秒时间戳 */
  now(): number;
  addHitstop(sec: number, throttleMs: number): void;
  damagePlayer(dmg: number): void;
  /** 赏金契约 / 即时卡：弹卡牌翻面队列（实现见 sceneCards.ts） */
  applyInstantCard(): void;
  /** 角色专属击杀钩子（如炽瞳余烬爆燃），由场景转发给 CharacterPerkSystem */
  onCharacterKill?: (e: Enemy) => void;
  updateHud(): void;
}

/** 伤害统一结算：暴击 / 减益 / 特效 / 处决 / 灵魂链接 / 击杀收尾 */
export function dealDamage(
  host: CombatHost,
  e: Enemy,
  base: number,
  color: number = WEAPON_FX.damage,
  fxK = 1
): number {
  if (e.hp <= 0) return 0;
  const run = host.getRun();
  const now = host.now();
  // 破甲减益：命中目标处于减益期时按倍率放大本次伤害
  const vulnMul = vulnDamageMul(e.vulnMul, e.vulnUntil, now);
  // 局外「锋刃」走独立倍率，不参与局内增伤卡的加成展示
  const { dmg, crit } = rollDamage(base * run.metaDmgMul * vulnMul, {
    dmgBonus: run.dmgMul - 1,
    critChance: run.critChance,
    critMult: run.critMult,
  });

  e.hp -= dmg;
  run.meters.dmg += dmg;
  e.flashUntil = now + 70;
  // 受击只压一层浅粉 tint，不刷白，密集怪群下也不会闪成一片
  e.spr.setTint(0xffd6e0);
  host.fx.text(e.x, e.y - e.radius - 8, String(dmg), crit ? '#ffd166' : '#ffffff', crit ? 1.6 : 1);

  // 命中特效只跟武器自身伤害走：局内增伤卡 / 暴击倍率不会放大火花数量与尺寸
  const scale = 0.72 + 0.5 * fxK;
  if (crit) {
    for (let i = 0; i < 5; i++) host.fx.spark(e.x, e.y, WEAPON_FX.critSpark, scale * 1.15, 0.32);
  } else if (host.fx.sparkCount < 70) {
    const n = fxK >= 1.5 ? 3 : fxK >= 1.2 ? 2 : 1;
    for (let i = 0; i < n; i++) host.fx.spark(e.x, e.y, color, scale, 0.2 + 0.08 * fxK);
  }

  if (crit) {
    sfx.play('crit');
    host.addHitstop(0.02, 120);
  } else {
    sfx.play('hit');
  }

  const eff = run.rareEffects;
  // 灵魂链接：把本次伤害的一部分溅射给最近的另一名敌人
  if (eff.splashRatio > 0 && e.hp > 0) splashSoul(host, e, dmg);

  // 处决者：普通 / 精英生命低于阈值时命中即斩杀，并回复少量生命
  if (e.kind !== 'boss' && canExecute(e.hp, e.maxHp, eff.executeThreshold)) {
    e.hp = 0;
    const heal = Math.max(1, Math.round(run.maxHp * eff.executeHealPct));
    run.hp = Math.min(run.maxHp, run.hp + heal);
    host.fx.text(e.x, e.y - e.radius - 24, '斩杀', '#ff6b6b', 1.3);
    host.fx.text(host.player.x, host.player.y - 30, `+${heal}`, '#7bd88f');
  }

  if (e.hp <= 0) killEnemy(host, e);
  return dmg;
}

/** 灵魂链接：对目标 250 范围内最近的另一名敌人溅射伤害，溅射不再连锁 */
function splashSoul(host: CombatHost, from: Enemy, dmg: number): void {
  const run = host.getRun();
  const eff = run.rareEffects;
  let best: Enemy | null = null;
  let bestDist = eff.splashRadius * eff.splashRadius;
  const list = host.enemySystem.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e === from || e.hp <= 0) continue;
    const dx = e.x - from.x;
    const dy = e.y - from.y;
    const dist = dx * dx + dy * dy;
    if (dist > bestDist) continue;
    bestDist = dist;
    best = e;
  }
  if (!best) return;
  const splash = Math.max(1, Math.round(dmg * eff.splashRatio));
  best.hp -= splash;
  run.meters.dmg += splash;
  best.flashUntil = host.now() + 70;
  best.spr.setTint(0xbfa8ff);
  host.fx.text(best.x, best.y - best.radius - 8, String(splash), '#c4b5fd', 0.9);
  if (best.hp <= 0) killEnemy(host, best);
}

/** 吸血：击杀时按「初始生命」比例攒进血池（精英 / 首领有倍率），攒满 1 点才回血；每秒最多回「层数 × 1%」当前最大生命 */
function applyLifestealOnKill(host: CombatHost, e: Enemy): void {
  const run = host.getRun();
  if (run.leechStacks <= 0) return;
  // 每秒额度按真实时间恢复，最多攒满 1 秒
  const cap = lifestealCap(run.maxHp, run.leechStacks);
  const now = host.now();
  run.leechBudget = lifestealAccrue(run.leechBudget, cap, (now - run.leechBudgetAt) / 1000);
  run.leechBudgetAt = now;
  if (run.hp >= run.maxHp) {
    run.leechPool = 0;
    return;
  }
  const mult = e.kind === 'boss' ? LEECH_BOSS_MULT : e.kind === 'elite' ? LEECH_ELITE_MULT : 1;
  run.leechPool += lifestealKillHeal(run.baseStats.maxHp, run.leechStacks, mult);
  if (run.leechPool < 1) return;
  const tick = lifestealHeal(run.leechPool, run.leechBudget);
  run.leechPool = tick.pool;
  run.leechBudget = tick.budget;
  if (tick.heal <= 0) return;
  run.hp = Math.min(run.maxHp, run.hp + tick.heal);
  if (run.hp >= run.maxHp) {
    run.leechPool = 0;
    run.leechBudget = cap;
  }
  // 飘字节流：密集击杀下只偶尔提示，避免刷屏
  if (now - run.leechTextAt >= 320) {
    run.leechTextAt = now;
    host.fx.text(host.player.x, host.player.y - 30, `+${tick.heal}`, '#7bd88f');
  }
  host.updateHud();
}

/** 击杀结算编排：计数 → 连杀 → 特效 → 掉落 → 通知敌人系统 → 特殊怪分支 */
export function killEnemy(host: CombatHost, e: Enemy): void {
  const run = host.getRun();
  e.spr.setVisible(false);
  run.kills += 1;
  const minute = Math.floor(run.elapsed / 60);
  run.killsByMinute[minute] = (run.killsByMinute[minute] ?? 0) + 1;
  addCombo(host);
  playKillBurst(host, e);
  host.loot.dropCoins(e.x, e.y, e.coins, e.xp);
  host.loot.dropSpecial(e);
  // 精英词缀：爆裂进入延迟爆炸，分裂就地生成小怪
  host.enemySystem.onEnemyKilled(e);
  sfx.play('kill');
  applyLifestealOnKill(host, e);
  applyBountyDrop(host, e);
  host.onCharacterKill?.(e);
  if (e.kind === 'bomber') explodeBomber(host, e);
  if (e.kind === 'boss') onBossDefeated(host, e);
}

/** 赏金契约：精英按概率、首领必定额外掉 1 张即时升级卡 */
function applyBountyDrop(host: CombatHost, e: Enemy): void {
  const eff = host.getRun().rareEffects;
  const chance = e.kind === 'boss' ? eff.bountyBoss : e.kind === 'elite' ? eff.bountyElite : 0;
  if (chance <= 0 || Math.random() >= chance) return;
  host.fx.text(e.x, e.y - e.radius - 26, '赏金', '#ffd166', 1.2);
  host.applyInstantCard();
}

/** 击杀彩纸：固定三色循环，所有主题下战斗反馈颜色保持一致 */
function playKillBurst(host: CombatHost, e: Enemy): void {
  const burst = e.kind === 'boss' ? 22 : e.kind === 'elite' ? 12 : 7;
  const colors = WEAPON_FX.killSparks;
  for (let i = 0; i < burst; i++) {
    const c = colors[i % colors.length];
    host.fx.spark(e.x, e.y, c, 0.8 + Math.random() * 0.8, 0.3 + Math.random() * 0.2);
  }
}

/** 自爆虫：死亡时原地爆炸，靠近会被波及（范围提示改用星火，不放大圆圈） */
function explodeBomber(host: CombatHost, e: Enemy): void {
  const radius = 90;
  for (let i = 0; i < 12; i++) {
    host.fx.spark(e.x, e.y, i % 2 === 0 ? 0xff8a5c : 0xffd166, 1.3, 0.35);
  }
  if (Math.hypot(host.player.x - e.x, host.player.y - e.y) < radius) {
    host.damagePlayer(e.dmg);
  }
}

/** 首领倒地：顿帧、大范围星火、横幅与结算预约 */
function onBossDefeated(host: CombatHost, e: Enemy): void {
  host.enemySystem.notifyBossKilled();
  host.addHitstop(0.12, 0);
  // 首领死亡改为大范围固定色星火，不再放大圆圈
  for (let i = 0; i < 28; i++) {
    const c = WEAPON_FX.killSparks[i % WEAPON_FX.killSparks.length];
    host.fx.spark(e.x, e.y, c, 1.2, 0.5);
  }
  host.ui.showBanner('首领击破', '掉落大量资源');
  sfx.play('levelup');
  const run = host.getRun();
  if (run.infinite) {
    // 无限模式跳过结算询问，第 3 只后仍按无尽首领节奏继续
    if (host.enemySystem.bossKills >= BOSS_TIMES.length) run.reachedVictory = true;
    return;
  }
  // 第 3 只（9 分钟）首领倒下即预约结算询问；继续游玩则转入每 3 分钟一只的无尽首领
  if (host.enemySystem.bossKills === BOSS_TIMES.length) run.settlePending = true;
}

/** 连杀计数：2 秒窗口内连续击杀累计，里程碑给飘字与音效 */
function addCombo(host: CombatHost): void {
  const run = host.getRun();
  const now = host.now();
  run.combo = now < run.comboUntil ? run.combo + 1 : 1;
  run.comboUntil = now + COMBO_WINDOW * 1000;
  if (run.combo > run.bestCombo) run.bestCombo = run.combo;
  if (run.combo === 10 || run.combo === 25 || run.combo === 50 || run.combo === 100 || run.combo === 200) {
    host.fx.text(host.player.x, host.player.y - 58, `${run.combo} 连杀！`, '#ffd166');
    host.fx.ring(host.player.x, host.player.y, 90, 0xffd166);
    sfx.play('crit');
  }
}

/** 连杀窗口过期清零 */
export function updateCombo(host: CombatHost): void {
  const run = host.getRun();
  if (run.combo > 0 && host.now() > run.comboUntil) run.combo = 0;
}
