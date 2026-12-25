import Phaser from 'phaser';
import BootScene from './BootScene';
import { CHARACTERS, ULTIMATE_BY_ID, ULTIMATES } from '../game/config';
import type { AchievementDef, UltimateKindId } from '../game/types';
import { FxSystem } from '../game/fx';
import type { Enemy } from '../game/entities';
import { BASE_SPEED } from '../game/constants';
import { createRunState } from '../game/runState';
import type { RunState } from '../game/runState';
import { WeaponsSystem } from '../game/weapons';
import { EnemySystem } from '../game/enemies';
import { PlayerController } from '../game/player';
import { PlayerAura, PLAYER_FORM_NAMES, TIER_TINT, playerFormTexBase, playerFormTier } from '../game/playerAura';
import { CharacterPerkSystem } from '../game/characterPerks';
import { FieldPlaySystem } from '../game/fieldPlay';
import { TerrainFieldSystem } from '../game/terrainField';
import { LootSystem } from '../game/loot';
import { sfx } from '../audio/sfx';
import { checkLiveAchievements, loadMeta } from '../game/meta';
import type { MetaProgress, RunResult } from '../game/meta';
import { buyMetaUpgrade } from '../game/metaUpgrades';
import { infiniteMeta as buildInfiniteMeta } from '../game/infinite';
import {
  buyUltimate,
  loadUltimateChoice,
  saveUltimateChoice,
  ultimateUnlocked,
  upgradeUltimateCd,
} from '../game/ultimates';
import { weaponDpsList, weaponSamples } from '../game/balance';
import {
  THEMES,
  THEME_BY_ID,
  loadTheme,
  readableTextColor,
  rerollThemeColors,
  saveTheme,
  syncDocumentTheme,
} from '../game/theme';
import type { ThemeId } from '../game/theme';
import { backdropScrollFactor, backdropTileScale } from '../game/backdrop';
import { BackdropMotes } from '../game/backdropMotes';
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
import { dealDamage as flowDealDamage, killEnemy as flowKillEnemy, updateCombo as flowUpdateCombo } from './combatFlow';
import type { CombatHost } from './combatFlow';
import { StartDemo } from './startDemo';

/** 升级时本体缩放回弹的总时长（秒） */
const PLAYER_PULSE_TIME = 0.26;

/** 触屏短按也走的最小步长时间（毫秒），避免轻点点不出位移 */
/** 场外特效表现层（火花 / 拖尾 / 冲击环 / 飘字）自行创建，掉落物磁吸参数见 loot.ts */
export default class GameScene extends Phaser.Scene implements InputHost, RunFlowHost, CardsHost, CombatHost {
  /** 输入模块通过该别名拿到场景本体（避免与 Phaser 自带的 scene 插件重名） */
  get hostScene(): Phaser.Scene {
    return this;
  }

  ui!: Ui;
  player!: Phaser.GameObjects.Image;
  private bg!: Phaser.GameObjects.TileSprite;
  /** 背景远层：不透明纯色底 + 大色块 / 晕染，按 0.35 倍速滚动做纵深 */
  private bgFar!: Phaser.GameObjects.TileSprite;
  /** 背景浮尘：缓慢漂浮 / 闪烁的微光，给抽象画底添呼吸感 */
  private motes!: BackdropMotes;
  private lightning!: Phaser.GameObjects.Graphics;
  weapons!: WeaponsSystem;
  /** 敌人与刷怪系统（对象池 / Boss / 事件波 / 血条 / 空间哈希） */
  enemySystem!: EnemySystem;
  /** 玩家移动 / 受击 / 大招 */
  private playerCtl!: PlayerController;
  /** 玩家光环：随等级提升档位的表现层（详见 playerAura.ts） */
  aura!: PlayerAura;
  /** 当前已套用的玩家形态档位：跨档时切换本体贴图并播放进化反馈 */
  private formTier = -1;
  /** 升级回弹剩余时间（秒）：只改视觉缩放，不影响判定 */
  private playerPulseT = 0;
  /** 掉落物（金币合并经验、宝物、空投补给） */
  loot!: LootSystem;
  /** 角色专属机制：自动冷却触发、特技弹体与空袭预警 */
  perks!: CharacterPerkSystem;
  /** 场地互动玩法：能量信标、可破坏爆破桶/补给箱、限时追猎 */
  fieldPlay!: FieldPlaySystem;
  /** 随机地形：阻挡岩柱、随机滚石与地刺机关（随威胁等级成长） */
  terrainField!: TerrainFieldSystem;

  /** 开始页背景的慢速游玩演示（纯表现层，开局即销毁） */
  private demo!: StartDemo;

  /** 特效表现层（火花 / 拖尾 / 冲击环 / 飘字），自带对象池 */
  fx!: FxSystem;

  private meta: MetaProgress = loadMeta();
  /** 无限模式：局内用派生全满存档计算，不写入真实存档 */
  private infinite = false;
  /** 无限模式派生的全满元进度视图（按需生成，进入 / 退出模式时清空） */
  private infiniteMeta: MetaProgress | null = null;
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

    // 背景贴图按 BACKDROP_TEX_SS 倍烘焙：tileScale 把方形贴图还原成该层逻辑平铺周期（近 512 / 远 384）
    this.bgFar = this.add
      .tileSprite(0, 0, 1, 1, this.tex('bgfar'))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(-30)
      .setTileScale(backdropTileScale('far'));

    this.bg = this.add
      .tileSprite(0, 0, 1, 1, this.tex('grid'))
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(-20)
      .setTileScale(backdropTileScale('near'));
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
    // 悬浮微光挂在背景之上、玩法层之下；切肤 / 重开都复用同一批精灵
    this.motes = new BackdropMotes(this, (base) => this.tex(base));
    this.motes.applyTheme(THEME_BY_ID[this.theme], this.blendMode());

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

  /** 当前生效的局外进度：无限模式返回派生的全满视图，其余走真实存档 */
  private activeMeta(): MetaProgress {
    if (!this.infinite) return this.meta;
    if (!this.infiniteMeta) this.infiniteMeta = buildInfiniteMeta(this.meta);
    return this.infiniteMeta;
  }

  /** 展示开始页并等待玩家选角开局 */
  private showStart(): void {
    this.infinite = false;
    this.infiniteMeta = null;
    this.resetRun();
    // 开始页要压成暗底：把主题背景两层染暗，怪与弹幕才是亮的，避免整屏发灰
    this.bg.setTint(0x242032);
    this.bgFar.setTint(0x1a1626);
    this.cameras.main.setBackgroundColor(0x07060e);
    // 画布交给演示层：正式对局的玩家先收起来，避免和演示的玩家重影
    this.playerPulseT = 0;
    this.player.setScale(1);
    this.player.setVisible(false);
    this.aura.setVisible(false);
    this.demo.start();
    // 已解锁但没选（或选中的已失效）时，自动装备第一个已解锁的大招
    if (!this.ultimateId || !ultimateUnlocked(this.meta, this.ultimateId)) {
      const first = this.meta.ultimateUnlocks.find((id) => ULTIMATE_BY_ID.has(id));
      this.ultimateId = (first as UltimateKindId | undefined) ?? null;
    }
    this.ui.showStart(this.meta, CHARACTERS, this.characterId, ULTIMATES, this.ultimateId, {
      onStart: (charId, infinite) => {
        this.infinite = infinite;
        this.infiniteMeta = infinite ? buildInfiniteMeta(this.meta) : null;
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
    // 各系统反复取用的场景能力集中成一份，避免每个 Host 重复写闭包
    const shared = {
      tex: (key: string) => this.tex(key),
      blendMode: () => this.blendMode(),
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      fx: this.fx,
      addHitstop: (sec: number, throttleMs: number) => this.addHitstop(sec, throttleMs),
    };
    // 光环只读玩家坐标与等级，主题切换时按需换贴图
    this.aura = new PlayerAura(this, {
      tex: shared.tex,
      blendMode: shared.blendMode,
    });
    this.playerCtl = new PlayerController(this, {
      ...shared,
      run: () => this.run,
      player: () => this.player,
      input: () => playerInput(this),
      ui: this.ui,
      meta: () => this.activeMeta(),
      running: () => this.running,
      enemies: () => this.enemySystem.enemies,
      killEnemy: (e) => this.killEnemy(e),
      dealDamage: (e, base, color, fxK) => this.dealDamage(e, base, color, fxK),
      endRun: () => this.endRun(),
      updateHud: () => this.updateHud(),
      toggleTheme: () => this.toggleTheme(),
      onDash: () => this.perks.onDash(),
      blockBody: (body, radius) => this.terrainField.collidePoint(body, radius),
    });
    this.enemySystem = new EnemySystem(this, {
      ...shared,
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
      banner: (title, sub) => this.ui.showBanner(title, sub),
      eventAlert: (kind, title, sub, seconds, icon, color) =>
        this.ui.showEventAlert(kind, title, sub, seconds, icon, color),
      supplyDrop: (x, y) => this.loot.dropSupply(x, y),
      bossWarning: (kind, seconds) => this.ui.showBossWarning(kind, seconds),
      blockBody: (body, radius) => this.terrainField.collidePoint(body, radius),
      blockShot: (x, y, radius) => this.terrainField.blockedAt(x, y, radius),
    });
    this.weapons = new WeaponsSystem(this, {
      ...shared,
      playerSpeed: () => BASE_SPEED * this.run.speedMul * this.playerCtl.ultMoveSpeedMul(),
      hash: () => this.enemySystem.hash,
      dealDamage: (e, base) => this.dealDamage(e, base),
      facing: () => this.run.facing,
      setFacing: (rad) => {
        this.run.facing = rad;
      },
      areaMul: () => this.run.areaMul,
      cdMul: () => this.run.cdMul * this.playerCtl.ultAttackIntervalMul(),
      weaponMod: (id) => this.run.weaponMods[id],
      bonusPierce: () => this.run.bonusPierce,
      now: () => this.time.now,
      blockedAt: (x, y, radius) => this.terrainField.blockedAt(x, y, radius),
    });
    this.loot = new LootSystem(this, {
      ...shared,
      run: () => this.run,
      gainXp: (n) => cardsGainXp(this, n),
      openChest: () => cardsOpenChest(this),
      queueExtraPick: (bossReward) => cardsQueueExtraPick(this, bossReward),
      applyStatUpgrade: (up, fromCard) => cardsApplyStatUpgrade(this, up, fromCard),
      updateHud: () => this.updateHud(),
    });
    this.perks = new CharacterPerkSystem(this, {
      ...shared,
      now: () => this.time.now,
      elapsed: () => this.run.elapsed,
      enemies: () => this.enemySystem.enemies,
      hash: () => this.enemySystem.hash,
      dealDamage: (e, base, color, fxK) => this.dealDamage(e, base, color, fxK),
      banner: (title, sub) => this.ui.showBanner(title, sub),
    });
    this.fieldPlay = new FieldPlaySystem(this, {
      ...shared,
      playerSpeed: () => BASE_SPEED * this.run.speedMul * this.playerCtl.ultMoveSpeedMul(),
      dashActive: () => this.run.dashT > 0,
      elapsed: () => this.run.elapsed,
      threat: () => this.run.threat,
      enemies: () => this.enemySystem.enemies,
      hash: () => this.enemySystem.hash,
      projs: () => this.weapons.projs,
      bossAlive: () => this.enemySystem.boss !== null,
      enemySystem: this.enemySystem,
      loot: this.loot,
      banner: (title, sub) => this.ui.showBanner(title, sub),
      toast: (msg) => this.ui.toast(msg),
      eventAlert: (kind, title, sub, seconds, icon, color) =>
        this.ui.showEventAlert(kind, title, sub, seconds, icon, color),
      dealDamage: (e, base, color, fxK) => this.dealDamage(e, base, color, fxK),
    });
    this.terrainField = new TerrainFieldSystem(this, {
      playerPos: shared.playerPos,
      playerInvulnerable: () => this.run.iframeT > 0,
      damagePlayer: (dmg) => this.playerCtl.damagePlayer(dmg),
      hash: () => this.enemySystem.hash,
      dealDamage: (e, base, color, fxK) => this.dealDamage(e, base, color, fxK),
      hazards: this.enemySystem.hazards,
      threat: () => this.run.threat,
      fx: this.fx,
      banner: (title, sub) => this.ui.showBanner(title, sub),
      width: () => this.cameras.main.worldView.width,
      height: () => this.cameras.main.worldView.height,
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
    const weapons = weaponDpsList(weaponSamples(this.weapons.list()));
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
    this.playerPulseT = 0;
    this.player.setScale(1);
    this.showStart();
    this.player.setVisible(false);
    this.aura.setVisible(false);
  }

  // ---------------- 皮肤 ----------------

  /** 当前主题下的贴图键 */
  private tex(base: string): string {
    return `${this.theme}_${base}`;
  }

  /** 同步玩家形态贴图：跨档时换贴图并播一次进化反馈；纯表现，不改判定 */
  private syncPlayerForm(): void {
    const tier = playerFormTier(this.run.level);
    if (tier === this.formTier) return;
    const prev = this.formTier;
    this.formTier = tier;
    this.player.setTexture(this.tex(playerFormTexBase(this.run.level)));
    if (prev >= 0 && tier > prev && this.running && !this.run.over) this.playFormEvolve(tier);
  }

  /** 跨档进化反馈：比普通升级更粗的双环 + 星火 + 形态名 */
  private playFormEvolve(tier: number): void {
    const x = this.player.x;
    const y = this.player.y;
    const color = TIER_TINT[tier] ?? 0xffd166;
    const css = `#${color.toString(16).padStart(6, '0')}`;
    this.fx.ring(x, y, 156, color);
    this.fx.ring(x, y, 96, 0xffffff);
    for (let i = 0; i < 16; i++) {
      this.fx.spark(x, y, i % 2 === 0 ? color : 0xffffff, 1.2, 0.5);
    }
    this.fx.text(x, y - 58, `形态进化 · ${PLAYER_FORM_NAMES[tier] ?? ''}`, css, 1.3);
  }

  /** 升级落地时让本体做一次缩放回弹（纯表现，不改判定） */
  pulsePlayer(): void {
    this.playerPulseT = PLAYER_PULSE_TIME;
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
    // 换肤后按当前形态重取贴图，不能把进阶形态打回初始贴图
    this.formTier = -1;
    this.syncPlayerForm();
    // 所有切换主题的运行时系统集中遍历，新增系统接入同一清单避免漏改
    for (const sys of [this.aura, this.enemySystem, this.weapons, this.loot, this.perks, this.fieldPlay])
      sys.applyTheme();
    this.fx.clearSparks();
    this.fx.setTextStroke(def.textStroke);
    this.fx.setFontFamily(def.font);
    this.ui.setTheme(id);
    // 演示层贴在画布上，切肤后要按新主题重铺一遍
    this.demo.refresh();
    this.motes.applyTheme(def, def.addBlend ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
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
    return this.activeMeta();
  }

  setMeta(meta: MetaProgress): void {
    this.meta = meta;
  }

  getInfinite(): boolean {
    return this.infinite;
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

  now(): number {
    return this.time.now;
  }

  /** 战斗流程里的自爆波及等伤害走玩家控制器结算 */
  damagePlayer(dmg: number): void {
    this.playerCtl.damagePlayer(dmg);
  }

  /** 赏金契约的即时卡：与掉落卡牌共用同一个翻面队列入口 */
  applyInstantCard(): void {
    cardsApplyInstantCard(this);
  }

  resetRunCounters(): void {
    this.hudAcc = 0;
    this.achAcc = 0;
    this.liveUnlocked.length = 0;
  }

  clearRunLayers(): void {
    this.lightning.clear();
  }

  resetFieldSystems(): void {
    this.perks.reset();
    this.fieldPlay.reset();
    this.terrainField.reset();
  }

  configureCharacterPerks(characterId: string): void {
    this.perks.configure(characterId);
  }

  onCharacterKill(e: Enemy): void {
    this.perks.onKill(e);
  }

  clearTouchInput(): void {
    clearTouch(this);
  }

  update(_time: number, delta: number): void {
    // 背景浮尘是纯氛围层：开始页 / 暂停 / 结算时也能继续缓慢漂浮
    this.motes.update(Math.min(delta, 40) / 1000);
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

    flowUpdateCombo(this);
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
    this.perks.update(dt);
    this.fieldPlay.update(dt);
    this.terrainField.update(dt);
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
      // 无限模式是无存档沙盒：不检测 / 颁发成就，避免写读真实存档
      if (!this.run.infinite) {
        const unlocked = checkLiveAchievements(this.runSnapshot(false));
        if (unlocked.length > 0) {
          this.liveUnlocked.push(...unlocked);
          this.toastAchievements(unlocked);
        }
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

  addHitstop(sec: number, throttleMs: number): void {
    const now = this.time.now;
    if (throttleMs > 0 && now - this.run.lastHitstop < throttleMs) return;
    this.run.lastHitstop = now;
    this.run.hitstop = Math.min(0.15, Math.max(this.run.hitstop, sec));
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

  // ---------------- 伤害 / 击杀（实现见 combatFlow.ts） ----------------

  /** 伤害统一结算（实现见 combatFlow.ts） */
  private dealDamage(e: Enemy, base: number, color?: number, fxK = 1): number {
    return flowDealDamage(this, e, base, color, fxK);
  }

  /** 击杀结算编排（实现见 combatFlow.ts） */
  private killEnemy(e: Enemy): void {
    flowKillEnemy(this, e);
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
    this.syncPlayerForm();
    this.playerPulseT = Math.max(0, this.playerPulseT - dt);
    // 正弦半周期：起手 1.0 → 回弹到 1.14 → 收回 1.0
    const bounce = this.playerPulseT > 0 ? Math.sin((1 - this.playerPulseT / PLAYER_PULSE_TIME) * Math.PI) : 0;
    this.player.setScale(1 + 0.14 * bounce);
    this.aura.update(dt, this.player.x, this.player.y, this.run.level);

    const cam = this.cameras.main;
    // TileSprite 的 tilePosition 按贴图像素计：逻辑滚动量 × 该层换算倍率，两层视差速度保持不变
    this.bg.setTilePosition(cam.scrollX * backdropScrollFactor('near'), cam.scrollY * backdropScrollFactor('near'));
    this.bgFar.setTilePosition(
      cam.scrollX * 0.35 * backdropScrollFactor('far'),
      cam.scrollY * 0.35 * backdropScrollFactor('far')
    );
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
      ultimate: ult ? { icon: ult.icon, name: ult.name, cd: this.run.ultCd, active: this.run.ultBuffT } : null,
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
