import Phaser from 'phaser';
import { CHARACTER_BY_ID, CHARACTERS, TERRAIN_FEATURES, THREAT_EVENTS } from '../game/config';
import type { AchievementDef, CharacterDef, UltimateKindId } from '../game/types';
import type { FxSystem } from '../game/fx';
import type { EnemySystem } from '../game/enemies';
import type { WeaponsSystem } from '../game/weapons';
import type { LootSystem } from '../game/loot';
import type { RunState } from '../game/runState';
import { createRunState } from '../game/runState';
import type { MetaProgress, RunResult } from '../game/meta';
import { recordRun } from '../game/meta';
import { metaBonusTotals } from '../game/metaUpgrades';
import { analyzeRun, saveBalanceEntry, weaponSamples } from '../game/balance';
import { ultimateUnlocked } from '../game/ultimates';
import { BASE_HP, CD_MUL_FLOOR, REVIVE_HEAL, REVIVE_IFRAME, REVIVE_MAX } from '../game/constants';
import { reviveCost, startCardDraws, threatLevel, threatTotalXp, characterStats } from '../game/rules';
import { threatUnlocks } from '../game/threatUnlocks';
import { sfx } from '../audio/sfx';
import type { Ui } from '../ui/ui';

/**
 * 单局生命周期与死亡 / 结算流程所需场景状态。
 * 场景以自身实例满足该接口：可变单局状态走 get / set，动作走回调，避免本模块反向持有场景字段。
 */
export interface RunFlowHost {
  /** 场景本体：暂停 / 恢复与相机操作 */
  readonly hostScene: Phaser.Scene;
  readonly ui: Ui;
  readonly fx: FxSystem;
  readonly enemySystem: EnemySystem;
  readonly weapons: WeaponsSystem;
  readonly loot: LootSystem;
  readonly player: Phaser.GameObjects.Image;
  getRun(): RunState;
  setRun(run: RunState): void;
  getMeta(): MetaProgress;
  setMeta(meta: MetaProgress): void;
  getRunning(): boolean;
  setRunning(running: boolean): void;
  /** 当前是否为不写入存档的无限模式 */
  getInfinite(): boolean;
  getCharacterId(): string;
  getUltimateId(): UltimateKindId | null;
  /** 本局实时解锁的成就：结算页按「本局新成就」汇总 */
  getLiveUnlocked(): AchievementDef[];
  /** 清空 HUD / 成就节流计时与实时成就缓存 */
  resetRunCounters(): void;
  /** 清空上一局残留的绘制层（闪电 / 弧光） */
  clearRunLayers(): void;
  /** 重置场地互动与角色专属机制系统（重开时随清场一起执行） */
  resetFieldSystems?(): void;
  /** 按当前角色 id 初始化专属机制 */
  configureCharacterPerks?(characterId: string): void;
  /** 恢复场景并清空按键：暂停期间按下的键不会同步状态，恢复后必须清空避免卡键 */
  resumeScene(): void;
  /** 清空触屏移动方向 */
  clearTouchInput(): void;
  /** 局外「遗产」的随机属性卡 */
  applyRandomStatBuff(): string;
  updateHud(): void;
  quitToMenu(): void;
}

/** 重开一局：清场 → 数值复位 → 角色 / 局外加成，三段顺序不可调换 */
export function resetRun(host: RunFlowHost): void {
  releaseRunObjects(host);
  resetRunState(host);
  applyRunSetup(host);
}

/** 清空上一局的实体与特效：先归还对象池，再清数组 */
function releaseRunObjects(host: RunFlowHost): void {
  host.enemySystem.reset();
  host.ui.hideEventAlert();
  host.ui.hideBossWarning();
  host.loot.reset();
  host.fx.clear();
  host.weapons.reset();
  host.clearRunLayers();
  host.resetFieldSystems?.();
}

/** 局内状态整体重建：新增字段由 RunState 的类型强制给出默认值 */
function resetRunState(host: RunFlowHost): void {
  const meta = host.getMeta();
  host.setRun(createRunState(meta.threatPoints, meta.threatXpRemainder, host.getInfinite()));
  host.resetRunCounters();
  host.ui.setPaused(false);
}

/** 角色差异 + 局外升级加成，结算完写入 baseStats 供属性面板对比 */
function applyRunSetup(host: RunFlowHost): void {
  const run = host.getRun();
  const meta = host.getMeta();
  // 角色差异：初始武器 + 被动属性；跨局威胁等级再按效应分放大正收益
  const ch = (CHARACTER_BY_ID.get(host.getCharacterId()) ?? CHARACTERS[0]) as CharacterDef;
  const stats = characterStats(ch, run.threat);
  const bonus = metaBonusTotals(meta);
  run.speedMul = stats.speedMul * (1 + bonus.speed);
  // 坚韧与角色被动叠乘，留 0.1 下限防止数据误配成负伤害
  run.playerDmgTakenMul = Math.max(0.1, stats.dmgTakenMul * (1 - bonus.dmgTaken));
  run.maxHp = Math.round(BASE_HP * stats.hpMul * (1 + bonus.hp));
  run.hp = run.maxHp;
  run.metaRegen = bonus.regen;
  run.critChance = 0.2 + stats.critAdd;
  run.cdMul = Math.max(CD_MUL_FLOOR, stats.cdMul * (1 - bonus.cd));
  run.dmgMul = stats.dmgMul;
  run.regenStacks = stats.regen;
  run.weaponMods = stats.weaponMods;
  run.metaDmgMul = 1 + bonus.dmg;
  run.xpMul *= 1 + bonus.xp;
  run.undyingCharges = Math.round(bonus.revive);
  run.pickBonus = bonus.pick5;
  // 局外「鉴宝」：非首领宝物掉率 +1%/级，与威胁的 -4%/级 形成对冲
  run.dropMul = 1 + bonus.loot;
  // 角色专属机制随角色初始化（放在 resetFieldSystems 之后，防止被重开清场覆盖）
  host.configureCharacterPerks?.(ch.id);

  // 属性面板的对比基准：角色被动结算完成后的初始值
  run.baseStats.dmgMul = run.dmgMul;
  run.baseStats.cdMul = run.cdMul;
  run.baseStats.areaMul = run.areaMul;
  run.baseStats.critChance = run.critChance;
  run.baseStats.critMult = run.critMult;
  run.baseStats.bonusPierce = run.bonusPierce;
  run.baseStats.maxHp = run.maxHp;
  run.baseStats.regen = run.regenStacks;
  // 减伤基准取角色被动值，让局外「坚韧」与局内护甲卡一起计入面板减免比例
  run.baseStats.dmgTakenMul = stats.dmgTakenMul;

  host.player.setPosition(0, 0).setVisible(true).setAlpha(1).clearTint().setRotation(0);
  host.hostScene.cameras.main.centerOn(0, 0);

  host.weapons.add(ch.weapon);
  // 局外「遗产」：开局赠送随机属性卡，与局内属性卡共用同一套结算
  for (let i = 0; i < bonus.card; i++) host.applyRandomStatBuff();
  // 局外「开局」：抽卡次数记入 run.startPicks，选角确认后逐张弹四选一（与升级面板同池）
  run.startPicks += startCardDraws(Math.round(bonus.startCard), Math.random());
  // 本局大招：只有已解锁的才生效，未解锁时 HUD 不显示按钮
  const ult = host.getUltimateId();
  run.ultId = ult && ultimateUnlocked(meta, ult) ? ult : '';
  // 开局结算的生命变化不算治疗，采样基准对齐到正式开局
  run.meters.lastHp = run.hp;
  host.updateHud();
}

/** 开局提示当前跨局威胁等级与已解锁的地形事件 */
export function announceThreat(host: RunFlowHost): void {
  const run = host.getRun();
  if (run.infinite) {
    host.ui.showBanner(
      `无限模式 · 威胁 Lv.${run.threat}`,
      '局外升级全满级 · 全角色与大招解锁 · 不计入存档 · 首领无限循环'
    );
    return;
  }
  if (run.threat <= 0) return;
  const unlocked = [
    ...THREAT_EVENTS.filter((e) => e.unlockThreat <= run.threat).map((e) => e.label.split(' · ').pop() ?? e.label),
    ...TERRAIN_FEATURES.filter((f) => f.unlockThreat > 0 && f.unlockThreat <= run.threat).map((f) => f.name),
  ].join('、');
  const sub = unlocked
    ? `刷怪速度、敌人生命与伤害提高，宝物掉落率下降；${unlocked}已解锁`
    : '刷怪速度、敌人生命与伤害提高，宝物掉落率下降';
  host.ui.showBanner(`威胁等级 ${run.threat}`, sub);
}

/** 本局快照：局内实时成就检查与局末结算共用同一份口径 */
export function runSnapshot(host: RunFlowHost, victory: boolean): RunResult {
  const run = host.getRun();
  return {
    time: run.elapsed,
    kills: run.kills,
    coins: run.coins,
    maxCombo: run.bestCombo,
    bossKills: host.enemySystem.bossKills,
    // 威胁结算只吃本局原始经验，不受经验倍率与连杀加成影响
    xp: run.totalXp,
    victory,
    level: run.level,
    // 进阶超级版后 evoName 非空，按武器 id 记入跨局图鉴
    evolvedWeaponIds: host.weapons
      .list()
      .filter((w) => w.evoName !== undefined)
      .map((w) => w.def.id),
    curses: [...run.curseStacks.values()].reduce((sum, lv) => sum + lv, 0),
    revives: run.reviveCount,
    ultUses: run.ultUses,
    noHitTime: run.noHitT,
    healed: run.healedTotal,
    // 单把武器跨局累计伤害：进化后仍按原武器 id 归属
    weaponDamage: Object.fromEntries(host.weapons.list().map((w) => [w.def.id, w.dealt])),
  };
}

/** 成就解锁文字提示：局内实时解锁与局末结算共用 */
export function toastAchievements(host: RunFlowHost, list: AchievementDef[]): void {
  for (const a of list) {
    host.ui.toast(`成就解锁 · ${a.name}${a.reward > 0 ? ` +${a.reward.toLocaleString('zh-CN')} 金币` : ''}`, 'ach');
  }
}

/** 阵亡：隐藏玩家并播放特效，还有复活次数就先询问 */
export function endRun(host: RunFlowHost): void {
  const run = host.getRun();
  run.over = true;
  host.setRunning(false);
  host.ui.hideEventAlert();
  host.ui.hideBossWarning();
  host.ui.setLowHp(0);
  run.lowHpFx = 0;
  host.player.setVisible(false);
  for (let i = 0; i < 14; i++) {
    host.fx.spark(host.player.x, host.player.y, host.fx.randomSparkColor(), 1, 0.45);
  }
  sfx.play('defeat');
  // 金币复活：本局还有次数就先询问；用尽或放弃后才进入结算
  if (run.reviveCount < REVIVE_MAX) {
    askRevive(host, reviveCost(run.elapsed, run.reviveCount, run.threat));
    return;
  }
  finishRun(host, false);
}

/** 阵亡询问：花本局金币原地复活，或直接结束本局 */
function askRevive(host: RunFlowHost, cost: number): void {
  const run = host.getRun();
  host.clearTouchInput();
  host.hostScene.scene.pause();
  host.ui.showRevive(
    {
      time: run.elapsed,
      coins: run.coins,
      cost,
      used: run.reviveCount,
      max: REVIVE_MAX,
      heal: REVIVE_HEAL,
    },
    () => {
      reviveAfterDeath(host, cost);
      host.resumeScene();
    },
    () => {
      host.resumeScene();
      finishRun(host, false);
    }
  );
}

/** 支付金币复活：回血、短暂无敌，并清空残留弹幕与延迟区域 */
function reviveAfterDeath(host: RunFlowHost, cost: number): void {
  const run = host.getRun();
  run.coins -= cost;
  run.reviveCount += 1;
  run.hp = Math.round(run.maxHp * REVIVE_HEAL);
  run.iframeT = Math.max(run.iframeT, REVIVE_IFRAME);
  host.player.setVisible(true);
  host.player.clearTint();
  run.playerFlashUntil = 0;
  host.enemySystem.clearThreats();
  host.fx.ring(host.player.x, host.player.y, 170, 0x7bdff2);
  for (let i = 0; i < 18; i++) {
    host.fx.spark(host.player.x, host.player.y, 0x7bdff2, 1.1, 0.4);
  }
  host.ui.showBanner('复活', `花费 ${cost} 金币 · 回复 ${Math.round(REVIVE_HEAL * 100)}% 生命 · 短暂无敌`);
  sfx.play('levelup');
  run.over = false;
  host.setRunning(true);
  host.updateHud();
}

/** 通关结算：彩色星屑 + 冲击环庆祝后展示结算页 */
function victory(host: RunFlowHost): void {
  host.getRun().over = true;
  host.setRunning(false);
  host.ui.hideEventAlert();
  host.ui.hideBossWarning();
  sfx.play('victory');
  // 不再使用全屏闪白，改为彩色星屑 + 冲击环庆祝
  host.fx.ring(host.player.x, host.player.y, 260, 0xffd166);
  for (let i = 0; i < 30; i++) {
    const c = i % 3 === 0 ? 0xffd166 : host.fx.randomSparkColor();
    host.fx.spark(host.player.x, host.player.y, c, 1 + Math.random() * 0.6, 0.5 + Math.random() * 0.3);
  }
  finishRun(host, true);
}

/** 击杀第 3 只首领后询问一次：立刻结算，或继续无尽挑战 */
export function askSettle(host: RunFlowHost): void {
  const run = host.getRun();
  // 无限模式没有 10 分钟结算点：击破第 3 只后直接继续每 3 分钟一只首领
  if (run.infinite) {
    run.reachedVictory = true;
    return;
  }
  run.settleOpen = true;
  run.reachedVictory = true;
  host.clearTouchInput();
  host.hostScene.scene.pause();
  host.ui.showSettle(
    { time: run.elapsed, kills: run.kills, level: run.level, coins: run.coins },
    () => {
      run.settleOpen = false;
      host.ui.hideOverlay();
      host.resumeScene();
      victory(host);
    },
    () => {
      run.settleOpen = false;
      host.ui.hideOverlay();
      host.resumeScene();
      host.ui.showBanner('继续战斗 · 无尽模式', '首领将每 3 分钟出现一次');
    }
  );
}

/** 局末结算：写入本地元进度并展示结算页；settled 表示玩家主动结算而非阵亡 */
export function finishRun(host: RunFlowHost, victory: boolean, settled = false): void {
  const run = host.getRun();
  if (run.infinite) {
    finishInfiniteRun(host, victory, settled);
    return;
  }
  const result = runSnapshot(host, victory);
  const prevMeta = host.getMeta();
  const prevThreat = prevMeta.threatPoints;
  const { meta, unlocked, carry } = recordRun({ ...result, victory: victory || run.reachedVictory });
  host.setMeta(meta);
  const threatGain = meta.threatPoints - prevThreat;
  host.ui.setLowHp(0);
  toastAchievements(host, unlocked);
  // 武器 DPS 与清怪速率分析：把本局追加进历史存档
  const report = analyzeRun({
    time: run.elapsed,
    kills: run.kills,
    killsByMinute: run.killsByMinute,
    // 进化后按进化名展示，DPS 仍归属原武器
    weapons: weaponSamples(host.weapons.list()),
  });
  saveBalanceEntry({
    at: Date.now(),
    time: run.elapsed,
    kills: run.kills,
    killRate: report.killRate,
    killTimeline: report.killTimeline,
    weapons: report.weapons,
  });
  const prevThreatLevel = threatLevel(threatTotalXp(prevMeta.threatPoints, prevMeta.threatXpRemainder));
  const nextThreatLevel = threatLevel(threatTotalXp(meta.threatPoints, meta.threatXpRemainder));
  const restart = () => {
    resetRun(host);
    host.setRunning(true);
    announceThreat(host);
  };
  // 局内实时解锁的成就同样计入本局「新成就」汇总
  const achievements = [...host.getLiveUnlocked(), ...unlocked].map((a) =>
    a.reward > 0 ? `${a.name} +${a.reward.toLocaleString('zh-CN')}` : a.name
  );
  const summary = {
    time: run.elapsed,
    kills: run.kills,
    coins: run.coins,
    level: run.level,
    maxCombo: run.bestCombo,
    bossKills: host.enemySystem.bossKills,
    victory,
    /** 已经杀掉第 3 只首领（结算过或之后继续挑战）都算通关 */
    cleared: run.reachedVictory,
    settled,
    weapons: report.weapons,
    killRate: report.killRate,
    killTimeline: report.killTimeline,
    // 方案 A：本局剩余金币的 50% 结转进钱包
    carry,
    wallet: meta.wallet,
    threatGain,
    threatXp: threatTotalXp(meta.threatPoints, meta.threatXpRemainder),
    threatLevelFrom: prevThreatLevel,
  };
  // 威胁升级：先播升级动画并列出解锁内容，再进入结算页
  if (nextThreatLevel > prevThreatLevel) {
    host.ui.showThreatUp(
      {
        from: prevThreatLevel,
        to: nextThreatLevel,
        groups: threatUnlocks(prevThreatLevel, nextThreatLevel),
      },
      () => host.ui.showGameOver(summary, restart, achievements, () => host.quitToMenu())
    );
    return;
  }
  host.ui.showGameOver(summary, restart, achievements, () => host.quitToMenu());
}

/**
 * 无限模式结算：只展示本局战绩，不写元进度 / 成就 / 钱包 / 平衡历史，
 * 重开仍保持无限模式（威胁 Lv.20 与全满配置）。
 */
function finishInfiniteRun(host: RunFlowHost, victory: boolean, settled: boolean): void {
  const run = host.getRun();
  const meta = host.getMeta();
  host.ui.setLowHp(0);
  const report = analyzeRun({
    time: run.elapsed,
    kills: run.kills,
    killsByMinute: run.killsByMinute,
    weapons: weaponSamples(host.weapons.list()),
  });
  const threatXp = threatTotalXp(meta.threatPoints, meta.threatXpRemainder);
  const threatLv = threatLevel(threatXp);
  const restart = () => {
    resetRun(host);
    host.setRunning(true);
    announceThreat(host);
  };
  host.ui.showGameOver(
    {
      time: run.elapsed,
      kills: run.kills,
      coins: run.coins,
      level: run.level,
      maxCombo: run.bestCombo,
      bossKills: host.enemySystem.bossKills,
      victory,
      cleared: run.reachedVictory,
      settled,
      infinite: true,
      weapons: report.weapons,
      killRate: report.killRate,
      killTimeline: report.killTimeline,
      carry: 0,
      wallet: meta.wallet,
      threatGain: 0,
      threatXp,
      threatLevelFrom: threatLv,
    },
    restart,
    [],
    () => host.quitToMenu()
  );
}
