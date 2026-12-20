import Phaser from 'phaser';
import BootScene from './BootScene';
import { CHARACTERS, ULTIMATE_BY_ID, ULTIMATES } from '../game/config';
import type { AchievementDef, UltimateKindId } from '../game/types';
import { FxSystem } from '../game/fx';
import type { Enemy } from '../game/entities';
import {
  BASE_SPEED,
  BOSS_TIMES,
  COMBO_WINDOW,
  LEECH_BOSS_MULT,
  LEECH_ELITE_MULT,
} from '../game/constants';
import {
  lifestealAccrue,
  lifestealCap,
  lifestealHeal,
  lifestealKillHeal,
  rollDamage,
  vulnDamageMul,
} from '../game/rules';
import { createRunState } from '../game/runState';
import type { RunState } from '../game/runState';
import { canExecute } from '../game/rareCards';
import { WeaponsSystem } from '../game/weapons';
import { EnemySystem } from '../game/enemies';
import { PlayerController } from '../game/player';
import { PlayerAura } from '../game/playerAura';
import { LootSystem } from '../game/loot';
import { sfx } from '../audio/sfx';
import { checkLiveAchievements, loadMeta } from '../game/meta';
import type { MetaProgress, RunResult } from '../game/meta';
import { buyMetaUpgrade } from '../game/metaUpgrades';
import {
  buyUltimate,
  loadUltimateChoice,
  saveUltimateChoice,
  ultimateUnlocked,
  upgradeUltimateCd,
} from '../game/ultimates';
import { weaponDpsList, weaponScore } from '../game/balance';
import {
  THEMES,
  THEME_BY_ID,
  WEAPON_FX,
  loadTheme,
  readableTextColor,
  rerollThemeColors,
  saveTheme,
  syncDocumentTheme,
} from '../game/theme';
import type { ThemeId } from '../game/theme';
import { clampViewZoom, loadViewZoom, saveViewZoom } from '../game/prefs';
import { renderPixelRatio } from '../game/hiDpi';
import { clearSpriteCache } from '../ui/sprites';
import type { Ui } from '../ui/ui';
import { clearTouch, playerInput, setupInput } from './sceneInput';
import type { InputHost } from './sceneInput';
import { keepAwake } from '../game/wakeLock';
import {
  announceThreat as flowAnnounceThreat,
  askSettle as flowAskSettle,
  endRun as flowEndRun,
  finishRun as flowFinishRun,
  resetRun as flowResetRun,
  runSnapshot as flowRunSnapshot,
  toastAchievements as flowToastAchievements,
} from './runFlow';
import type { RunFlowHost } from './runFlow';
import {
  applyInstantCard as cardsApplyInstantCard,
  applyRandomStatBuff as cardsApplyRandomStatBuff,
  applyStatUpgrade as cardsApplyStatUpgrade,
  gainXp as cardsGainXp,
  levelUp as cardsLevelUp,
  openStartPick as cardsOpenStartPick,
  openChest as cardsOpenChest,
  queueExtraPick as cardsQueueExtraPick,
  statRows as cardsStatRows,
  updateMeters as cardsUpdateMeters,
} from './sceneCards';
import type { CardsHost } from './sceneCards';
import { StartDemo } from './startDemo';

/** 触屏短按也走的最小步长时间（毫秒），避免轻点点不出位移 */
/** 场外特效表现层（火花 / 拖尾 / 冲击环 / 飘字）自行创建，掉落物磁吸参数见 loot.ts */
export default class GameScene extends Phaser.Scene implements InputHost, RunFlowHost, CardsHost {
  /** 输入模块通过该别名拿到场景本体（避免与 Phaser 自带的 scene 插件重名） */
  get hostScene(): Phaser.Scene {
    return this;
  }

  ui!: Ui;
  player!: Phaser.GameObjects.Image;
  private bg!: Phaser.GameObjects.TileSprite;
  /** 背景远层：只铺大色块与极少点缀，按相机 0.35 倍速滚动做纵深 */
  private bgFar!: Phaser.GameObjects.TileSprite;
  private lightning!: Phaser.GameObjects.Graphics;
  weapons!: WeaponsSystem;
  /** 敌人与刷怪系统（对象池 / Boss / 事件波 / 血条 / 空间哈希） */
  enemySystem!: EnemySystem;
  /** 玩家移动 / 受击 / 大招 */
  private playerCtl!: PlayerController;
  /** 玩家光环：随等级提升档位的表现层（详见 playerAura.ts） */
  aura!: PlayerAura;
  /** 掉落物（金币合并经验、宝物、空投补给） */
  loot!: LootSystem;

  /** 开始页背景的慢速游玩演示（纯表现层，开局即销毁） */
  private demo!: StartDemo;

  /** 特效表现层（火花 / 拖尾 / 冲击环 / 飘字），自带对象池 */
  fx!: FxSystem;

  private meta: MetaProgress = loadMeta();
  /** 本局全部可变状态：重开时整体替换，避免逐项复位漏字段 */
  run: RunState = createRunState(this.meta.threatPoints, this.meta.threatXpRemainder);

  private characterId = 'ranger';
  private running = false;
  /** 当前皮肤：糖果 / 霓虹，贴图键统一走 tex() */
  private theme: ThemeId = loadTheme();
  /** 画面缩放：主相机 zoom，设置面板可调并持久化 */
  private viewZoom = loadViewZoom();
  /** 开始页选择的大招：每局装备 1 个，选择结果跨局沿用 */
  private ultimateId: UltimateKindId | null = loadUltimateChoice();

  private hudAcc = 0;
  /** 局内成就检查节流计时：不用每帧读写 localStorage */
  private achAcc = 0;
  /** 本局进行中已经解锁的成就：结算页仍按「本局新成就」汇总 */
  private liveUnlocked: AchievementDef[] = [];

  cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  wasd!: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  keySpace!: Phaser.Input.Keyboard.Key;
  keyShift!: Phaser.Input.Keyboard.Key;
  keyM!: Phaser.Input.Keyboard.Key;
  keyT!: Phaser.Input.Keyboard.Key;
  keyR!: Phaser.Input.Keyboard.Key;
  /** 触屏移动方向（-1 ~ 1）：浮动摇杆的方向与幅度，松手归零 */
  readonly touch = { x: 0, y: 0, until: 0 };
  /** 摇杆原点（屏幕坐标）：手指按下点，拖动相对它换算方向与幅度 */
  readonly touchOrigin = { x: 0, y: 0 };
  /** 当前控制移动方向的手指 id，-1 表示没有 */
  touchPointer = -1;
  /** 本次按下的时间戳，用于短按补一小步 */
  touchDownAt = 0;

  constructor() {
    super('Game');
  }

  create(): void {
    this.ui = this.registry.get('ui') as Ui;
    this.ui.setSfxMuted(sfx.isMuted);
    this.ui.setVolume(sfx.volume);
    this.ui.setViewZoom(this.viewZoom);
    this.ui.onSfxToggle = () => {
      sfx.toggle();
      this.ui.setSfxMuted(sfx.isMuted);
    };
    // 设置面板：主题 / 换色 / 音量 / 画面缩放全部由这里落地
    this.ui.onThemeSelect = (id) => {
      if (id !== this.theme) this.applyTheme(id);
    };
    this.ui.onThemeReroll = () => this.rerollTheme();
    this.ui.onVolumeChange = (v) => sfx.setVolume(v);
    this.ui.onViewZoomChange = (z) => this.applyViewZoom(z);
    this.ui.onSettingsOpen = () => {
      // 局内打开设置先暂停，避免边调参数边挨打；已处于升级 / 暂停时不重复暂停
      if (this.running && !this.run.paused) this.pauseGame();
    };
    this.ui.onPauseToggle = () => {
      if (this.run.paused) this.resumeGame();
      else this.pauseGame();
    };
    // HUD 大招按钮与 R 键共用同一个释放入口
    this.ui.onUltUse = () => this.playerCtl.tryUltimate();
    // 触屏冲刺按钮与空格 / Shift 共用同一个入口
    this.ui.onDash = () => this.playerCtl.tryDash();
    this.ui.setPaused(false);

    this.bgFar = this.add
      .tileSprite(0, 0, 1, 1, this.tex('bgfar'))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(-30);

    this.bg = this.add
      .tileSprite(0, 0, 1, 1, this.tex('grid'))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(-20);
    this.layoutBackdrop(this.scale.width, this.scale.height);

    this.player = this.add.image(0, 0, this.tex('player')).setDepth(10);
    this.lightning = this.add.graphics().setDepth(30);

    // 画面缩放按设置里的偏好：相机 zoom 只改渲染比例，世界坐标与判定不受影响
    this.cameras.main.setZoom(this.viewZoom);
    // zoom 变化后可见世界大小跟着变，背景两层都要按最终 zoom 重新铺一次
    this.layoutBackdrop(this.scale.width, this.scale.height);
    this.cameras.main.setBackgroundColor(THEME_BY_ID[this.theme].bg);
    this.cameras.main.startFollow(this.player, true, 0.14, 0.14);

    syncDocumentTheme(this.theme);
    this.ui.setTheme(this.theme);

    this.makePools();
    this.fx.setTextStroke(THEME_BY_ID[this.theme].textStroke);
    this.fx.setFontFamily(THEME_BY_ID[this.theme].font);
    setupInput(this);
    this.scale.on('resize', (size: Phaser.Structs.Size) => {
      this.layoutBackdrop(size.width, size.height);
    });

    this.demo = new StartDemo({ scene: this, tex: (base) => this.tex(base) });

    this.showStart();
  }

  /** 背景铺满相机视口：相机缩小后可见世界变大，贴图尺寸要放大到 1/zoom 才不留边 */
  private layoutBackdrop(width: number, height: number): void {
    const zoom = this.cameras.main.zoom || 1;
    for (const layer of [this.bg, this.bgFar]) {
      layer.setSize(width / zoom, height / zoom).setPosition(width / 2, height / 2);
    }
  }

  /** 设置面板调画面缩放：立即生效、持久化，并同步背景与演示层边界 */
  private applyViewZoom(z: number): void {
    this.viewZoom = clampViewZoom(z);
    saveViewZoom(this.viewZoom);
    this.cameras.main.setZoom(this.viewZoom);
    // 相机缩放变化后，飘字纹理的分辨率要跟着重算
    this.fx.setTextResolution(this.viewZoom * renderPixelRatio());
    this.layoutBackdrop(this.scale.width, this.scale.height);
    this.ui.setViewZoom(this.viewZoom);
  }

  /** 当前主题重新随机色相：保留质感，只换配色 */
  private rerollTheme(): void {
    rerollThemeColors(this.theme);
    // 贴图键不变但内容变了：按主题前缀重绘，并让主界面贴图缓存失效
    BootScene.repaintTheme(this, this.theme);
    clearSpriteCache();
    this.applyTheme(this.theme);
    this.ui.toast(`配色 · ${THEME_BY_ID[this.theme].name}`);
  }

  /** 展示开始页并等待玩家选角开局 */
  private showStart(): void {
    this.resetRun();
    // 开始页要压成暗底：把主题背景两层染暗，怪与弹幕才是亮的，避免整屏发灰
    this.bg.setTint(0x242032);
    this.bgFar.setTint(0x1a1626);
    this.cameras.main.setBackgroundColor(0x07060e);
    // 画布交给演示层：正式对局的玩家先收起来，避免和演示的玩家重影
    this.player.setVisible(false);
    this.aura.setVisible(false);
    this.demo.start();
    // 已解锁但没选（或选中的已失效）时，自动装备第一个已解锁的大招
    if (!this.ultimateId || !ultimateUnlocked(this.meta, this.ultimateId)) {
      const first = this.meta.ultimateUnlocks.find((id) => ULTIMATE_BY_ID.has(id));
      this.ultimateId = (first as UltimateKindId | undefined) ?? null;
    }
    this.ui.showStart(this.meta, CHARACTERS, this.characterId, ULTIMATES, this.ultimateId, {
      onStart: (charId) => {
        this.characterId = charId;
        // 正式对局接管画布，演示层连同补间一起清掉，背景恢复主题原色
        this.demo.stop();
        this.bg.clearTint();
        this.bgFar.clearTint();
        this.cameras.main.setBackgroundColor(THEME_BY_ID[this.theme].bg);
        this.resetRun();
        this.setRunning(true);
        this.updateHud();
        this.announceThreat();
        // 选角确认后立刻开始局外「开局」抽卡
        cardsOpenStartPick(this);
      },
      // 阅读型分页（强化 / 资料 / 成就）冻结背景演示，回到出战页再继续
      onTab: (tab) => this.demo.setPaused(tab !== 'play'),
      onBuy: (id) => {
        // 购买局外升级后立刻按新等级重算开局数值，返回新存档供面板刷新
        const next = buyMetaUpgrade(this.meta, id);
        if (!next) return null;
        this.meta = next;
        this.resetRun();
        return next;
      },
      onUltBuy: (id) => {
        // 解锁大招：扣钱包金币，解锁后直接装备
        const next = buyUltimate(this.meta, id as UltimateKindId);
        if (!next) return null;
        this.meta = next;
        this.ultimateId = id as UltimateKindId;
        saveUltimateChoice(this.ultimateId);
        this.resetRun();
        return next;
      },
      onUltUpgrade: (id) => {
        // 冷却强化一级
        const next = upgradeUltimateCd(this.meta, id as UltimateKindId);
        if (!next) return null;
        this.meta = next;
        this.resetRun();
        return next;
      },
      onUltSelect: (id) => {
        const hit = ULTIMATE_BY_ID.get(id);
        if (!hit) return;
        this.ultimateId = hit.id;
        saveUltimateChoice(hit.id);
      },
    });
  }

  private makePools(): void {
    // 特效层自带火花池与飘字池，主题变化通过闭包实时读取
    this.fx = new FxSystem(this, {
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
      textColor: (color) => this.textColor(color),
      sparkColors: () => THEME_BY_ID[this.theme].sparks,
    });
    // 飘字纹理按相机缩放 × 设备像素比生成，避免高 DPR 屏上数字被放大发虚
    this.fx.setTextResolution(this.viewZoom * renderPixelRatio());
    // 光环只读玩家坐标与等级，主题切换时按需换贴图
    this.aura = new PlayerAura(this, {
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
    });
    this.playerCtl = new PlayerController(this, {
      run: () => this.run,
      player: () => this.player,
      input: () => playerInput(this),
      ui: this.ui,
      fx: this.fx,
      meta: () => this.meta,
      running: () => this.running,
      enemies: () => this.enemySystem.enemies,
      killEnemy: (e) => this.killEnemy(e),
      dealDamage: (e, base, color, fxK) => this.dealDamage(e, base, color, fxK),
      addHitstop: (sec, throttle) => this.addHitstop(sec, throttle),
      endRun: () => this.endRun(),
      updateHud: () => this.updateHud(),
      toggleTheme: () => this.toggleTheme(),
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
    });
    this.enemySystem = new EnemySystem(this, {
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      playerSpeed: () => BASE_SPEED * this.run.speedMul,
      playerInvulnerable: () => this.run.iframeT > 0,
      damagePlayer: (dmg) => this.playerCtl.damagePlayer(dmg),
      tryContactAttack: (dmg) => this.playerCtl.tryContactAttack(dmg),
      elapsed: () => this.run.elapsed,
      threatLevel: () => this.run.threat,
      enemyHpMul: () => this.run.enemyHpMul,
      enemySpeedMul: () => this.run.enemySpeedMul,
      bossSpeedMul: () => this.run.bossSpeedMul,
      ultSlowMul: () => this.playerCtl.ultSlowMul(),
      fx: this.fx,
      addHitstop: (sec, throttle) => this.addHitstop(sec, throttle),
      banner: (title, sub) => this.ui.showBanner(title, sub),
      eventAlert: (kind, title, sub, seconds, icon, color) =>
        this.ui.showEventAlert(kind, title, sub, seconds, icon, color),
      supplyDrop: (x, y) => this.loot.dropSupply(x, y),
      bossWarning: (kind, seconds) => this.ui.showBossWarning(kind, seconds),
    });
    this.weapons = new WeaponsSystem(this, {
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      playerSpeed: () => BASE_SPEED * this.run.speedMul * this.playerCtl.ultMoveSpeedMul(),
      hash: () => this.enemySystem.hash,
      fx: this.fx,
      dealDamage: (e, base) => this.dealDamage(e, base),
      addHitstop: (sec, throttle) => this.addHitstop(sec, throttle),
      facing: () => this.run.facing,
      setFacing: (rad) => {
        this.run.facing = rad;
      },
      areaMul: () => this.run.areaMul,
      cdMul: () => this.run.cdMul * this.playerCtl.ultAttackIntervalMul(),
      weaponMod: (id) => this.run.weaponMods[id],
      bonusPierce: () => this.run.bonusPierce,
      now: () => this.time.now,
    });
    this.loot = new LootSystem(this, {
      tex: (key) => this.tex(key),
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      run: () => this.run,
      fx: this.fx,
      gainXp: (n) => cardsGainXp(this, n),
      openChest: () => cardsOpenChest(this),
      queueExtraPick: () => cardsQueueExtraPick(this),
      applyStatUpgrade: (up, fromCard) => cardsApplyStatUpgrade(this, up, fromCard),
      updateHud: () => this.updateHud(),
    });
  }

  // ---------------- 暂停 / 退出 ----------------

  /** 恢复场景并清空按键：暂停期间按下的键不会同步状态，恢复后必须清空避免卡键 */
  resumeScene(): void {
    this.scene.resume();
    this.input.keyboard?.resetKeys();
  }

  pauseGame(): void {
    if (!this.running || this.run.over || this.run.paused || this.run.levelUpOpen || this.run.settleOpen) return;
    this.run.paused = true;
    clearTouch(this);
    keepAwake(false);
    this.ui.setPaused(true);
    this.scene.pause();
    // 武器伤害统计与结算页同一口径：总伤害 / 占比 / DPS / 持有时间
    const weapons = weaponDpsList(
      this.weapons.list().map((w) => ({
        id: w.def.id,
        icon: w.def.icon,
        name: w.evoName ?? w.def.name,
        dmg: w.dealt,
        time: w.time,
        score: weaponScore(w.trackLv, !!w.evo),
        cards: w.trackLv.reduce((n, lv) => n + lv, 0),
        evolved: w.evoName !== undefined,
      }))
    );
    this.ui.showPause(
      weapons,
      () => this.resumeGame(),
      () => this.restartRun(),
      () => this.settleFromPause(),
      () => this.quitToMenu()
    );
  }

  /** 暂停面板里直接结算：关闭暂停并按主动结算结束本局 */
  private settleFromPause(): void {
    if (!this.run.paused) return;
    this.run.paused = false;
    this.run.over = true;
    this.setRunning(false);
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.ui.hideEventAlert();
    this.ui.hideBossWarning();
    this.resumeScene();
    this.finishRun(false, true);
  }

  resumeGame(): void {
    if (!this.run.paused) return;
    this.run.paused = false;
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.resumeScene();
    // 回到对局后重新申请屏幕常亮
    keepAwake(true);
  }

  /** 暂停面板里重新开始一局 */
  private restartRun(): void {
    this.run.paused = false;
    this.run.levelUpOpen = false;
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.resumeScene();
    this.resetRun();
    this.setRunning(true);
    this.updateHud();
    this.announceThreat();
  }

  /** 暂停面板里退出到开始页，本局进度不计入结算 */
  quitToMenu(): void {
    this.run.paused = false;
    this.run.levelUpOpen = false;
    this.run.over = false;
    this.setRunning(false);
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.resumeScene();
    this.ui.hideHud();
    this.ui.setLowHp(0);
    this.showStart();
    this.player.setVisible(false);
    this.aura.setVisible(false);
  }

  // ---------------- 皮肤 ----------------

  /** 当前主题下的贴图键 */
  private tex(base: string): string {
    return `${this.theme}_${base}`;
  }

  /** 霓虹主题用加色混合做辉光；糖果主题用普通混合，避免浅色底图泛白 */
  private blendMode(): Phaser.BlendModes {
    return THEME_BY_ID[this.theme].addBlend ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL;
  }

  private toggleTheme(): void {
    const idx = THEMES.findIndex((t) => t.id === this.theme);
    const next = THEMES[(idx + 1) % THEMES.length];
    if (next) this.applyTheme(next.id);
  }

  /** 原地切换皮肤：不重开一局，只替换贴图、底色与混合模式 */
  private applyTheme(id: ThemeId): void {
    // 目标皮肤可能尚未生成贴图（首屏只画当前主题），切换前按需补齐
    BootScene.ensureTheme(this, id);
    this.theme = id;
    saveTheme(id);
    syncDocumentTheme(id);
    const def = THEME_BY_ID[id];
    this.cameras.main.setBackgroundColor(def.bg);
    this.bg.setTexture(this.tex('grid'));
    this.bgFar.setTexture(this.tex('bgfar'));
    this.player.setTexture(this.tex('player'));
    this.aura.applyTheme();
    this.enemySystem.applyTheme();
    this.weapons.applyTheme();
    this.loot.applyTheme();
    this.fx.clearSparks();
    this.fx.setTextStroke(def.textStroke);
    this.fx.setFontFamily(def.font);
    this.ui.setTheme(id);
    // 演示层贴在画布上，切肤后要按新主题重铺一遍
    this.demo.refresh();
    this.ui.toast(`皮肤 · ${def.name}`);
  }

  /** 飘字颜色在浅色主题下自动压暗，随机配色也能保证可读 */
  private textColor(color: string): string {
    return readableTextColor(color, THEME_BY_ID[this.theme]);
  }

  // ---------------- 生命周期 ----------------

  /** 重开一局：清场 → 数值复位 → 角色 / 局外加成（实现见 runFlow.ts） */
  private resetRun(): void {
    flowResetRun(this);
  }

  /** 开局提示当前跨局威胁等级与已解锁的地形事件（实现见 runFlow.ts） */
  private announceThreat(): void {
    flowAnnounceThreat(this);
  }

  // ---------------- RunFlowHost ----------------

  getRun(): RunState {
    return this.run;
  }

  setRun(run: RunState): void {
    this.run = run;
  }

  getMeta(): MetaProgress {
    return this.meta;
  }

  setMeta(meta: MetaProgress): void {
    this.meta = meta;
  }

  getRunning(): boolean {
    return this.running;
  }

  setRunning(running: boolean): void {
    this.running = running;
    // 对局进行中保持屏幕常亮，结束 / 回开始页时释放
    keepAwake(running);
  }

  getCharacterId(): string {
    return this.characterId;
  }

  getUltimateId(): UltimateKindId | null {
    return this.ultimateId;
  }

  getLiveUnlocked(): AchievementDef[] {
    return this.liveUnlocked;
  }

  resetRunCounters(): void {
    this.hudAcc = 0;
    this.achAcc = 0;
    this.liveUnlocked.length = 0;
  }

  clearRunLayers(): void {
    this.lightning.clear();
  }

  clearTouchInput(): void {
    clearTouch(this);
  }

  update(_time: number, delta: number): void {
    // 还没开局：画布交给演示层（自动走位躲怪、固定节奏刷怪）
    if (!this.running) {
      this.aura.setVisible(false);
      this.demo.update(delta);
      return;
    }
    if (this.run.over) return;
    const dt = Math.min(delta, 40) / 1000;

    // 命中顿帧：暂停玩法更新，保留画面与 HUD
    if (this.run.hitstop > 0) {
      this.run.hitstop -= dt;
      this.updateLowHpFx(dt);
      return;
    }

    // 首领倒下时只置位，顿帧结束后收尾掉落再弹结算，保证金币与经验都已入账
    if (this.run.settlePending) {
      this.loot.collectPendingLoot();
      // 补发经验可能顶出升级：先走完升级面板，等恢复后的下一帧再结算
      if (this.run.xp >= this.run.xpNext && !this.run.over) {
        cardsLevelUp(this);
        return;
      }
      this.run.settlePending = false;
      this.askSettle();
      return;
    }

    this.run.elapsed += dt;
    this.run.noHitT += dt;

    this.updateCombo();
    // 短按补的小步走到时间就停
    if (this.touch.until !== 0 && this.time.now >= this.touch.until) clearTouch(this);
    this.playerCtl.updatePlayer(dt);
    if (this.run.over) return;
    this.playerCtl.updateUltimate(dt);
    this.playerCtl.updateRegen(dt);

    // 自带烫伤：直接遍历敌人列表（不走空间哈希），先于敌人行动结算
    this.playerCtl.updateBurn(dt);
    this.enemySystem.update(dt);
    this.weapons.update(dt);
    this.enemySystem.updateProjectiles(dt);
    this.loot.updateCoins(dt);
    this.loot.updatePickups(dt);
    this.updateEffects(dt);
    this.updateLowHpFx(dt);
    cardsUpdateMeters(this, dt);

    this.hudAcc += dt;
    if (this.hudAcc >= 0.08) {
      this.hudAcc = 0;
      this.updateHud();
    }

    // 成就半秒节流检查：达成立刻弹文字提示，不必等到局末结算
    this.achAcc += dt;
    if (this.achAcc >= 0.5) {
      this.achAcc = 0;
      const unlocked = checkLiveAchievements(this.runSnapshot(false));
      if (unlocked.length > 0) {
        this.liveUnlocked.push(...unlocked);
        this.toastAchievements(unlocked);
      }
    }
  }

  // 玩家移动、冲刺、受伤与全部大招见 src/game/player.ts

  // ---------------- 死亡 / 结算（实现见 runFlow.ts） ----------------

  private endRun(): void {
    flowEndRun(this);
    // 阵亡后玩家被隐藏，光环同步收起，复活时由 update 重新显示
    this.aura.setVisible(false);
  }

  private askSettle(): void {
    flowAskSettle(this);
  }

  private runSnapshot(victory: boolean): RunResult {
    return flowRunSnapshot(this, victory);
  }

  private toastAchievements(list: AchievementDef[]): void {
    flowToastAchievements(this, list);
  }

  private finishRun(victory: boolean, settled = false): void {
    flowFinishRun(this, victory, settled);
  }

  private addHitstop(sec: number, throttleMs: number): void {
    const now = this.time.now;
    if (throttleMs > 0 && now - this.run.lastHitstop < throttleMs) return;
    this.run.lastHitstop = now;
    this.run.hitstop = Math.min(0.15, Math.max(this.run.hitstop, sec));
  }

  /** 连杀窗口过期清零 */
  private updateCombo(): void {
    if (this.run.combo > 0 && this.time.now > this.run.comboUntil) this.run.combo = 0;
  }

  /** 低血表现：红色暗角 + 心跳 */
  private updateLowHpFx(dt: number): void {
    const ratio = this.run.hp / this.run.maxHp;
    if (ratio < 0.3 && !this.run.over) {
      this.run.heartT += dt;
      if (this.run.heartT >= 1.1) {
        this.run.heartT = 0;
        sfx.play('heartbeat');
      }
      const fx = Math.min(1, (0.3 - ratio) / 0.3);
      if (Math.abs(fx - this.run.lowHpFx) > 0.01) {
        this.run.lowHpFx = fx;
        this.ui.setLowHp(fx);
      }
    } else if (this.run.lowHpFx !== 0) {
      this.run.lowHpFx = 0;
      this.run.heartT = 0;
      this.ui.setLowHp(0);
    }
  }

  // ---------------- 伤害 ----------------

  private dealDamage(e: Enemy, base: number, color: number = WEAPON_FX.damage, fxK = 1): number {
    if (e.hp <= 0) return 0;
    // 破甲减益：命中目标处于减益期时按倍率放大本次伤害
    const vulnMul = vulnDamageMul(e.vulnMul, e.vulnUntil, this.time.now);
    // 局外「锋刃」走独立倍率，不参与局内增伤卡的加成展示
    const { dmg, crit } = rollDamage(base * this.run.metaDmgMul * vulnMul, {
      dmgBonus: this.run.dmgMul - 1,
      critChance: this.run.critChance,
      critMult: this.run.critMult,
    });

    e.hp -= dmg;
    this.run.meters.dmg += dmg;
    e.flashUntil = this.time.now + 70;
    // 受击只压一层浅粉 tint，不刷白，密集怪群下也不会闪成一片
    e.spr.setTint(0xffd6e0);
    this.fx.text(e.x, e.y - e.radius - 8, String(dmg), crit ? '#ffd166' : '#ffffff', crit ? 1.6 : 1);

    // 命中特效只跟武器自身伤害走：局内增伤卡 / 暴击倍率不会放大火花数量与尺寸
    const scale = 0.72 + 0.5 * fxK;
    if (crit) {
      for (let i = 0; i < 5; i++) this.fx.spark(e.x, e.y, WEAPON_FX.critSpark, scale * 1.15, 0.32);
    } else if (this.fx.sparkCount < 70) {
      const n = fxK >= 1.5 ? 3 : fxK >= 1.2 ? 2 : 1;
      for (let i = 0; i < n; i++) this.fx.spark(e.x, e.y, color, scale, 0.2 + 0.08 * fxK);
    }

    if (crit) {
      sfx.play('crit');
      this.addHitstop(0.02, 120);
    } else {
      sfx.play('hit');
    }

    const eff = this.run.rareEffects;
    // 灵魂链接：把本次伤害的一部分溅射给最近的另一名敌人
    if (eff.splashRatio > 0 && e.hp > 0) this.splashSoul(e, dmg);

    // 处决者：普通 / 精英生命低于阈值时命中即斩杀，并回复少量生命
    if (e.kind !== 'boss' && canExecute(e.hp, e.maxHp, eff.executeThreshold)) {
      e.hp = 0;
      const heal = Math.max(1, Math.round(this.run.maxHp * eff.executeHealPct));
      this.run.hp = Math.min(this.run.maxHp, this.run.hp + heal);
      this.fx.text(e.x, e.y - e.radius - 24, '斩杀', '#ff6b6b', 1.3);
      this.fx.text(this.player.x, this.player.y - 30, `+${heal}`, '#7bd88f');
    }

    if (e.hp <= 0) this.killEnemy(e);
    return dmg;
  }

  /** 灵魂链接：对目标 250 范围内最近的另一名敌人溅射伤害，溅射不再连锁 */
  private splashSoul(from: Enemy, dmg: number): void {
    const eff = this.run.rareEffects;
    let best: Enemy | null = null;
    let bestDist = eff.splashRadius * eff.splashRadius;
    const list = this.enemySystem.enemies;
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
    this.run.meters.dmg += splash;
    best.flashUntil = this.time.now + 70;
    best.spr.setTint(0xbfa8ff);
    this.fx.text(best.x, best.y - best.radius - 8, String(splash), '#c4b5fd', 0.9);
    if (best.hp <= 0) this.killEnemy(best);
  }

  /** 吸血：击杀时按「初始生命」比例攒进血池（精英 / 首领有倍率），攒满 1 点才回血；每秒最多回「层数 × 1%」当前最大生命 */
  private applyLifestealOnKill(e: Enemy): void {
    const run = this.run;
    if (run.leechStacks <= 0) return;
    // 每秒额度按真实时间恢复，最多攒满 1 秒
    const cap = lifestealCap(run.maxHp, run.leechStacks);
    const now = this.time.now;
    run.leechBudget = lifestealAccrue(
      run.leechBudget,
      cap,
      (now - run.leechBudgetAt) / 1000
    );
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
      this.fx.text(this.player.x, this.player.y - 30, `+${tick.heal}`, '#7bd88f');
    }
    this.updateHud();
  }

  /** 击杀结算编排：计数 → 连杀 → 特效 → 掉落 → 通知敌人系统 → 特殊怪分支 */
  private killEnemy(e: Enemy): void {
    e.spr.setVisible(false);
    this.run.kills += 1;
    const minute = Math.floor(this.run.elapsed / 60);
    this.run.killsByMinute[minute] = (this.run.killsByMinute[minute] ?? 0) + 1;
    this.addCombo();
    this.playKillBurst(e);
    this.loot.dropCoins(e.x, e.y, e.coins, e.xp);
    this.loot.dropSpecial(e);
    // 精英词缀：爆裂进入延迟爆炸，分裂就地生成小怪
    this.enemySystem.onEnemyKilled(e);
    sfx.play('kill');
    this.applyLifestealOnKill(e);
    this.applyBountyDrop(e);
    if (e.kind === 'bomber') this.explodeBomber(e);
    if (e.kind === 'boss') this.onBossDefeated(e);
  }

  /** 赏金契约：精英按概率、首领必定额外掉 1 张即时升级卡 */
  private applyBountyDrop(e: Enemy): void {
    const eff = this.run.rareEffects;
    const chance = e.kind === 'boss' ? eff.bountyBoss : e.kind === 'elite' ? eff.bountyElite : 0;
    if (chance <= 0 || Math.random() >= chance) return;
    this.fx.text(e.x, e.y - e.radius - 26, '赏金', '#ffd166', 1.2);
    cardsApplyInstantCard(this);
  }

  /** 击杀彩纸：固定三色循环，所有主题下战斗反馈颜色保持一致 */
  private playKillBurst(e: Enemy): void {
    const burst = e.kind === 'boss' ? 22 : e.kind === 'elite' ? 12 : 7;
    const colors = WEAPON_FX.killSparks;
    for (let i = 0; i < burst; i++) {
      const c = colors[i % colors.length];
      this.fx.spark(e.x, e.y, c, 0.8 + Math.random() * 0.8, 0.3 + Math.random() * 0.2);
    }
  }

  /** 自爆虫：死亡时原地爆炸，靠近会被波及（范围提示改用星火，不放大圆圈） */
  private explodeBomber(e: Enemy): void {
    const radius = 90;
    for (let i = 0; i < 12; i++) {
      this.fx.spark(e.x, e.y, i % 2 === 0 ? 0xff8a5c : 0xffd166, 1.3, 0.35);
    }
    if (Math.hypot(this.player.x - e.x, this.player.y - e.y) < radius) {
      this.playerCtl.damagePlayer(e.dmg);
    }
  }

  /** 首领倒地：顿帧、大范围星火、横幅与结算预约 */
  private onBossDefeated(e: Enemy): void {
    this.enemySystem.notifyBossKilled();
    this.addHitstop(0.12, 0);
    // 首领死亡改为大范围固定色星火，不再放大圆圈
    for (let i = 0; i < 28; i++) {
      const c = WEAPON_FX.killSparks[i % WEAPON_FX.killSparks.length];
      this.fx.spark(e.x, e.y, c, 1.2, 0.5);
    }
    this.ui.showBanner('首领击破', '掉落大量资源');
    sfx.play('levelup');
    // 第 3 只（9 分钟）首领倒下即预约结算询问；继续游玩则转入每 3 分钟一只的无尽首领
    if (this.enemySystem.bossKills === BOSS_TIMES.length) this.run.settlePending = true;
  }

  /** 连杀计数：2 秒窗口内连续击杀累计，里程碑给飘字与音效 */
  private addCombo(): void {
    const now = this.time.now;
    this.run.combo = now < this.run.comboUntil ? this.run.combo + 1 : 1;
    this.run.comboUntil = now + COMBO_WINDOW * 1000;
    if (this.run.combo > this.run.bestCombo) this.run.bestCombo = this.run.combo;
    if (this.run.combo === 10 || this.run.combo === 25 || this.run.combo === 50 || this.run.combo === 100 || this.run.combo === 200) {
      this.fx.text(this.player.x, this.player.y - 58, `${this.run.combo} 连杀！`, '#ffd166');
      this.fx.ring(this.player.x, this.player.y, 90, 0xffd166);
      sfx.play('crit');
    }
  }

  // 掉落（金币合并经验、怪物宝物、空投补给）见 src/game/loot.ts
  // 升级 / 抽卡 / 属性结算见 src/scenes/sceneCards.ts

  /** 局外「遗产」的随机属性卡（实现见 sceneCards.ts） */
  applyRandomStatBuff(): string {
    return cardsApplyRandomStatBuff(this);
  }

  // ---------------- 特效 ----------------

  // 特效表现层见 src/game/fx.ts
  private updateEffects(dt: number): void {
    this.fx.update(dt);
    this.weapons.draw(this.lightning, dt);
    this.aura.update(dt, this.player.x, this.player.y, this.run.level);

    const cam = this.cameras.main;
    this.bg.setTilePosition(cam.scrollX, cam.scrollY);
    this.bgFar.setTilePosition(cam.scrollX * 0.35, cam.scrollY * 0.35);
  }

  updateHud(): void {
    const ult = this.playerCtl.ultDef();
    this.ui.update({
      hp: this.run.hp,
      maxHp: this.run.maxHp,
      level: this.run.level,
      xp: this.run.xp,
      xpNext: this.run.xpNext,
      time: this.run.elapsed,
      kills: this.run.kills,
      coins: this.run.coins,
      dashCd: this.run.dashCd,
      dashCharges: this.run.dashCharges,
      combo: this.run.combo,
      ultimate: ult
        ? { icon: ult.icon, name: ult.name, cd: this.run.ultCd, active: this.run.ultBuffT }
        : null,
      stats: cardsStatRows(this),
      dps: this.run.meters.dpsValue,
      boss:
        this.enemySystem.boss && this.enemySystem.boss.hp > 0
          ? {
              name: this.enemySystem.boss.phase > 0 ? `深渊领主 · 狂怒 ${this.enemySystem.boss.phase}` : '深渊领主',
              hp: this.enemySystem.boss.hp,
              maxHp: this.enemySystem.boss.maxHp,
            }
          : null,
      weapons: this.weapons.list().map((w) => ({
        icon: w.def.icon,
        name: w.evoName ?? w.def.name,
        tracks: w.trackLv,
      })),
    });
  }
}
