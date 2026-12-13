import Phaser from 'phaser';
import { CHARACTER_BY_ID, CHARACTERS, CURSES, META_UPGRADES, UPGRADES } from '../game/config';
import type { CharacterDef, CurseDef, UpgradeDef, UpgradeOption } from '../game/types';
import { FxSystem } from '../game/fx';
import type { CoinDrop, Enemy, Pickup } from '../game/entities';
import {
  BASE_HP,
  BASE_SPEED,
  BOSS_TIMES,
  BURN_DPS,
  BURN_TICK,
  COMBO_WINDOW,
  CONTACT_CD,
  CONTACT_PAD,
  GEM_BONUS,
  HIT_COOLDOWN,
  LEECH_MAX,
  LEECH_RATE,
  REGEN_INTERVAL,
  REGEN_MAX,
  UNDYING_HEAL,
} from '../game/constants';
import {
  comboCoinBonus,
  comboXpBonus,
  nextXp,
  rerollCost,
  rollDamage,
  threatLevel,
  threatScaling,
} from '../game/rules';
import { drawSingleOption, drawUpgradeOptions } from '../game/upgrades';
import type { UpgradeState, WeaponView } from '../game/upgrades';
import { coinPouchValue, pickGemStat, specialDrops, stepDrop } from '../game/drops';
import type { AttractConfig, PickupKind } from '../game/drops';
import { ObjectPool, hideSprite } from '../game/pool';
import { WeaponsSystem } from '../game/weapons';
import { EnemySystem } from '../game/enemies';
import { sfx } from '../audio/sfx';
import { loadMeta, recordRun } from '../game/meta';
import type { MetaProgress, RunResult } from '../game/meta';
import { buyMetaUpgrade, metaLevel } from '../game/metaUpgrades';
import { analyzeRun, averageKillRate, loadBalanceLog, saveBalanceEntry, weaponDpsList } from '../game/balance';
import { THEMES, THEME_BY_ID, loadTheme, readableTextColor, saveTheme, syncDocumentTheme } from '../game/theme';
import type { ThemeId } from '../game/theme';
import type { Ui, StatRow } from '../ui/ui';

/** 掉落物磁吸参数：固定半径，避免每帧新建对象 */
const COIN_ATTRACT: AttractConfig = {
  magnetAfter: 1.5,
  radius: 100,
  baseSpeed: 220,
  speedGain: 6,
  pickRadius: 18,
  // 金币已合并经验，沿用较快的磁吸速度，击杀后立刻补上资源和经验
  speedMul: 1.5,
};
const PICKUP_ATTRACT: AttractConfig = {
  magnetAfter: 0.6,
  radius: 140,
  baseSpeed: 240,
  speedGain: 6,
  pickRadius: 24,
};
/** 场上金币上限，超过后直接结算，避免合并后成型也堆满屏幕 */
const COIN_DROP_CAP = 500;
/** 金币数达到该值的怪（重甲 / 铁甲 / 宝箱 / 精英 / 首领）在合并金币之外额外散落金币 */
const COIN_SPLIT_THRESHOLD = 3;

export default class GameScene extends Phaser.Scene {
  private ui!: Ui;
  private player!: Phaser.GameObjects.Image;
  private bg!: Phaser.GameObjects.TileSprite;
  private lightning!: Phaser.GameObjects.Graphics;
  private arcGfx!: Phaser.GameObjects.Graphics;
  private weapons!: WeaponsSystem;
  /** 敌人与刷怪系统（对象池 / Boss / 事件波 / 血条 / 空间哈希） */
  private enemySystem!: EnemySystem;

  private coinsArr: CoinDrop[] = [];
  private pickups: Pickup[] = [];
  /** 特效表现层（火花 / 拖尾 / 冲击环 / 飘字），自带对象池 */
  private fx!: FxSystem;
  private readonly coinPool = new ObjectPool<Phaser.GameObjects.Image>(
    () => this.add.image(0, 0, this.tex('coin')),
    hideSprite
  );
  private readonly pickupPool = new ObjectPool<Phaser.GameObjects.Image>(
    () => this.add.image(0, 0, this.tex('medkit')),
    hideSprite
  );

  private statStacks = new Map<string, number>();
  /** 角色初始属性快照：HUD 属性面板用它展示相对原始值的加成 */
  private readonly baseStats = {
    dmgMul: 1,
    cdMul: 1,
    areaMul: 1,
    critChance: 0.2,
    critMult: 2,
    bonusPierce: 0,
    maxHp: BASE_HP,
    regen: 0,
  };

  private hp = BASE_HP;
  private maxHp = BASE_HP;
  private level = 1;
  private xp = 0;
  private xpNext = 10;
  private kills = 0;
  private coins = 0;
  private elapsed = 0;
  /** 本局每分钟击杀数：索引 0 即第 1 分钟，用于清怪速率曲线与平衡记录 */
  private killsByMinute: number[] = [];

  private characterId = 'ranger';
  private speedMul = 1;
  private combo = 0;
  private comboUntil = 0;
  private bestCombo = 0;
  private hitstop = 0;
  private lastHitstop = 0;
  private heartT = 0;
  private lowHpFx = 0;
  /** 诅咒带来的金币 / 经验 / 敌人强度倍率 */
  private coinMul = 1;
  private xpMul = 1;
  private enemyHpMul = 1;
  private enemySpeedMul = 1;
  private enemyDmgMul = 1;
  private curseStacks = new Map<string, number>();
  private meta: MetaProgress = loadMeta();
  /** 跨局威胁等级：由累计开局次数决定 */
  private threat = 0;
  /** 局外「锋刃」的独立全局增伤：不进入 HUD 的局内卡牌对比 */
  private metaDmgMul = 1;
  /** 局外「不屈」：本局剩余免死次数 */
  private undyingCharges = 0;

  /** 全局伤害倍率：所有增伤卡乘算叠加，对外仍以「加成值」形式暴露 */
  private dmgMul = 1;
  private cdMul = 1;
  private areaMul = 1;
  private critChance = 0.2;
  private critMult = 2;
  private bonusPierce = 0;
  /** 再生层数：每张卡每 4 秒恢复 1 点生命 */
  private regenStacks = 0;
  private regenT = 0;
  /** 吸血层数：造成伤害的 0.2% / 层转化为生命 */
  private leechStacks = 0;
  /** 吸血不足 1 点的零头：攒够 1 点才真正回血，避免取整丢失 */
  private leechPool = 0;
  private leechTextAt = 0;
  /** 烫伤飘字的节流时间戳：贴身敌人很多时避免刷屏 */
  private burnTextAt = 0;

  private iframeT = 0;
  /** 普通怪贴身攻击间隔计时（秒），与共享受击间隔分开 */
  private contactT = 0;
  private dashCd = 0;
  private dashT = 0;
  private facing = 0;
  private playerFlashUntil = 0;

  private running = false;
  private over = false;
  /** 玩家主动暂停中（暂停期间场景 update 停止） */
  private paused = false;
  /** 升级四选一期间场景已被暂停，用来屏蔽 ESC 暂停 */
  private levelUpOpen = false;
  /** 已拾取但还没弹出的额外抽卡机会（最多排队 2 次，超出转即时卡） */
  private pendingPicks = 0;
  /** 首领战结算询问面板是否打开（同样暂停场景并屏蔽 ESC） */
  private settleOpen = false;
  /** 第 3 只首领倒下后置位：等到下一帧开帧时再弹出结算，避免本帧后续系统继续结算 */
  private settlePending = false;
  /** 是否已达成首领战通关条件：之后继续挑战时阵亡仍记为胜利 */
  private reachedVictory = false;
  /** 当前皮肤：糖果 / 霓虹，贴图键统一走 tex() */
  private theme: ThemeId = loadTheme();

  private hudAcc = 0;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyShift!: Phaser.Input.Keyboard.Key;
  private keyM!: Phaser.Input.Keyboard.Key;
  private keyT!: Phaser.Input.Keyboard.Key;
  private joystick = { active: false, ox: 0, oy: 0, x: 0, y: 0 };

  constructor() {
    super('Game');
  }

  create(): void {
    this.ui = this.registry.get('ui') as Ui;
    this.ui.setSfxMuted(sfx.isMuted);
    this.ui.onSfxToggle = () => {
      sfx.toggle();
      this.ui.setSfxMuted(sfx.isMuted);
    };
    this.ui.onPauseToggle = () => {
      if (this.paused) this.resumeGame();
      else this.pauseGame();
    };
    this.ui.setPaused(false);

    this.bg = this.add
      .tileSprite(0, 0, this.scale.width, this.scale.height, this.tex('grid'))
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(-20);

    this.player = this.add.image(0, 0, this.tex('player')).setDepth(10);
    this.lightning = this.add.graphics().setDepth(30);
    this.arcGfx = this.add.graphics().setDepth(30);

    this.cameras.main.setBackgroundColor(THEME_BY_ID[this.theme].bg);
    this.cameras.main.startFollow(this.player, true, 0.14, 0.14);

    syncDocumentTheme(this.theme);
    this.ui.setTheme(this.theme);
    this.ui.onThemeToggle = () => this.toggleTheme();

    this.makePools();
    this.fx.setTextStroke(THEME_BY_ID[this.theme].textStroke);
    this.fx.setFontFamily(THEME_BY_ID[this.theme].font);
    this.setupInput();
    this.scale.on('resize', (size: Phaser.Structs.Size) => {
      this.bg.setSize(size.width, size.height);
    });

    this.showStart();
  }

  /** 展示开始页并等待玩家选角开局 */
  private showStart(): void {
    this.resetRun();
    this.ui.showStart(
      this.meta,
      CHARACTERS,
      this.characterId,
      (charId) => {
        this.characterId = charId;
        this.resetRun();
        this.running = true;
        this.updateHud();
        this.announceThreat();
      },
      (id) => {
        // 购买局外升级后立刻按新等级重算开局数值，返回新存档供面板刷新
        const next = buyMetaUpgrade(this.meta, id);
        if (!next) return null;
        this.meta = next;
        this.resetRun();
        return next;
      }
    );
  }

  private makePools(): void {
    // 特效层自带火花池与飘字池，主题变化通过闭包实时读取
    this.fx = new FxSystem(this, {
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
      textColor: (color) => this.textColor(color),
      sparkColors: () => THEME_BY_ID[this.theme].sparks,
    });
    this.enemySystem = new EnemySystem(this, {
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      playerSpeed: () => BASE_SPEED * this.speedMul,
      playerInvulnerable: () => this.iframeT > 0,
      damagePlayer: (dmg) => this.damagePlayer(dmg),
      tryContactAttack: (dmg) => this.tryContactAttack(dmg),
      elapsed: () => this.elapsed,
      enemyHpMul: () => this.enemyHpMul,
      enemySpeedMul: () => this.enemySpeedMul,
      fx: this.fx,
      addHitstop: (sec, throttle) => this.addHitstop(sec, throttle),
      banner: (title, sub) => this.ui.showBanner(title, sub),
      eventAlert: (kind, title, sub, seconds) => this.ui.showEventAlert(kind, title, sub, seconds),
      bossWarning: (kind, seconds) => this.ui.showBossWarning(kind, seconds),
    });
    this.weapons = new WeaponsSystem(this, {
      tex: (key) => this.tex(key),
      blendMode: () => this.blendMode(),
      playerPos: () => ({ x: this.player.x, y: this.player.y }),
      hash: () => this.enemySystem.hash,
      fx: this.fx,
      dealDamage: (e, base) => this.dealDamage(e, base),
      addHitstop: (sec, throttle) => this.addHitstop(sec, throttle),
      facing: () => this.facing,
      setFacing: (rad) => {
        this.facing = rad;
      },
      areaMul: () => this.areaMul,
      cdMul: () => this.cdMul,
      bonusPierce: () => this.bonusPierce,
      now: () => this.time.now,
    });
  }

  private setupInput(): void {
    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.wasd = kb.addKeys('W,A,S,D') as Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
    this.keySpace = kb.addKey('SPACE');
    this.keyShift = kb.addKey('SHIFT');
    this.keyM = kb.addKey('M');
    this.keyT = kb.addKey('T');

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      sfx.unlock();
      this.joystick.active = true;
      this.joystick.ox = p.x;
      this.joystick.oy = p.y;
      this.joystick.x = 0;
      this.joystick.y = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.joystick.active) return;
      const dx = p.x - this.joystick.ox;
      const dy = p.y - this.joystick.oy;
      const len = Math.hypot(dx, dy);
      if (len < 10) {
        this.joystick.x = 0;
        this.joystick.y = 0;
        return;
      }
      const k = Math.min(1, len / 70) / len;
      this.joystick.x = dx * k;
      this.joystick.y = dy * k;
    });
    this.input.on('pointerup', () => {
      this.joystick.active = false;
      this.joystick.x = 0;
      this.joystick.y = 0;
    });

    // 暂停键走 window 监听：场景被 pause 后 Phaser 键盘输入不再更新，DOM 事件仍可用
    window.addEventListener('keydown', this.onPauseKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', this.onPauseKey);
    });
  }

  /** ESC / P 切换暂停：升级四选一与结算页期间不响应 */
  private readonly onPauseKey = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    if (e.key !== 'Escape' && e.key !== 'p' && e.key !== 'P') return;
    if (this.paused) this.resumeGame();
    else this.pauseGame();
  };

  // ---------------- 暂停 / 退出 ----------------

  private pauseGame(): void {
    if (!this.running || this.over || this.paused || this.levelUpOpen || this.settleOpen) return;
    this.paused = true;
    this.joystick.active = false;
    this.joystick.x = 0;
    this.joystick.y = 0;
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
    if (!this.paused) return;
    this.paused = false;
    this.over = true;
    this.running = false;
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.ui.hideEventAlert();
    this.ui.hideBossWarning();
    this.scene.resume();
    this.input.keyboard?.resetKeys();
    this.finishRun(false, true);
  }

  private resumeGame(): void {
    if (!this.paused) return;
    this.paused = false;
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.scene.resume();
    // 暂停期间按下的按键不会同步状态，恢复后清空避免卡键
    this.input.keyboard?.resetKeys();
  }

  /** 暂停面板里重新开始一局 */
  private restartRun(): void {
    this.paused = false;
    this.levelUpOpen = false;
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.scene.resume();
    this.input.keyboard?.resetKeys();
    this.resetRun();
    this.running = true;
    this.updateHud();
    this.announceThreat();
  }

  /** 暂停面板里退出到开始页，本局进度不计入结算 */
  private quitToMenu(): void {
    this.paused = false;
    this.levelUpOpen = false;
    this.over = false;
    this.running = false;
    this.ui.setPaused(false);
    this.ui.hideOverlay();
    this.scene.resume();
    this.input.keyboard?.resetKeys();
    this.ui.hideHud();
    this.ui.setLowHp(0);
    this.showStart();
    this.player.setVisible(false);
  }

  // ---------------- 皮肤 ----------------

  /** 当前主题下的贴图键 */
  private tex(base: string): string {
    return `${this.theme}_${base}`;
  }

  /** 掉落物对应的贴图名 */
  private pickupTexture(kind: Pickup['kind']): string {
    if (kind === 'heal') return 'medkit';
    if (kind === 'gem') return 'gem';
    if (kind === 'coins') return 'coinbag';
    if (kind === 'draw') return 'ticket';
    return 'card';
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
    this.theme = id;
    saveTheme(id);
    syncDocumentTheme(id);
    const def = THEME_BY_ID[id];
    this.cameras.main.setBackgroundColor(def.bg);
    this.bg.setTexture(this.tex('grid'));
    this.player.setTexture(this.tex('player'));
    this.enemySystem.applyTheme();
    this.weapons.applyTheme();
    for (const c of this.coinsArr) c.spr.setTexture(this.tex('coin'));
    for (const p of this.pickups) {
      p.spr.setTexture(this.tex(this.pickupTexture(p.kind)));
    }
    this.fx.clearSparks();
    this.fx.setTextStroke(def.textStroke);
    this.fx.setFontFamily(def.font);
    this.ui.setTheme(id);
    this.ui.toast(`皮肤 · ${def.name}`);
  }

  /** 飘字颜色在浅色主题下自动压暗，随机配色也能保证可读 */
  private textColor(color: string): string {
    return readableTextColor(color, THEME_BY_ID[this.theme]);
  }

  // ---------------- 生命周期 ----------------

  private resetRun(): void {
    this.enemySystem.reset();
    this.ui.hideEventAlert();
    this.ui.hideBossWarning();
    for (const c of this.coinsArr) this.releaseCoin(c.spr);
    for (const p of this.pickups) this.releasePickup(p.spr);
    this.fx.clear();
    this.weapons.reset();

    this.coinsArr.length = 0;
    this.pickups.length = 0;
    this.statStacks.clear();
    this.lightning.clear();
    this.arcGfx.clear();

    this.hp = BASE_HP;
    this.maxHp = BASE_HP;
    this.level = 1;
    this.xp = 0;
    this.xpNext = 7;
    this.kills = 0;
    this.coins = 0;
    this.elapsed = 0;
    this.killsByMinute.length = 0;
    this.dmgMul = 1;
    this.cdMul = 1;
    this.areaMul = 1;
    this.critChance = 0.2;
    this.critMult = 2;
    this.bonusPierce = 0;
    this.regenStacks = 0;
    this.regenT = 0;
    this.leechStacks = 0;
    this.leechPool = 0;
    this.leechTextAt = 0;
    this.burnTextAt = 0;
    this.iframeT = 0;
    this.contactT = 0;
    this.dashCd = 0;
    this.dashT = 0;
    this.facing = 0;
    this.hudAcc = 0;
    this.over = false;
    this.paused = false;
    this.levelUpOpen = false;
    this.settleOpen = false;
    this.settlePending = false;
    this.reachedVictory = false;
    this.ui.setPaused(false);

    this.combo = 0;
    this.comboUntil = 0;
    this.bestCombo = 0;
    this.hitstop = 0;
    this.lastHitstop = 0;
    this.heartT = 0;
    this.lowHpFx = 0;
    // 跨局威胁：敌人随累计开局次数变强，同时提高金币与经验收益
    this.threat = threatLevel(this.meta.runs);
    const threatScale = threatScaling(this.threat);
    this.coinMul = threatScale.coin;
    this.xpMul = threatScale.xp;
    this.enemyHpMul = threatScale.hp;
    this.enemySpeedMul = threatScale.speed;
    this.enemyDmgMul = threatScale.dmg;
    this.curseStacks.clear();
    this.pendingPicks = 0;

    // 角色差异：初始武器 + 被动属性
    const ch = (CHARACTER_BY_ID.get(this.characterId) ?? CHARACTERS[0]) as CharacterDef;
    // 局外升级：体质 / 疾行 / 锋刃 / 学识 / 急速 / 遗产 / 开局 / 不屈
    const bonus = this.metaBonus();
    this.speedMul = ch.speedMul * (1 + bonus.speed);
    this.maxHp = Math.round(BASE_HP * ch.hpMul * (1 + bonus.hp));
    this.hp = this.maxHp;
    this.critChance = 0.2 + ch.critAdd;
    this.cdMul = Math.max(0.4, ch.cdMul * (1 - bonus.cd));
    this.dmgMul = ch.dmgMul;
    this.regenStacks = ch.regen;
    this.metaDmgMul = 1 + bonus.dmg;
    this.xpMul *= 1 + bonus.xp;
    this.undyingCharges = Math.round(bonus.revive);

    // 属性面板的对比基准：角色被动结算完成后的初始值
    this.baseStats.dmgMul = this.dmgMul;
    this.baseStats.cdMul = this.cdMul;
    this.baseStats.areaMul = this.areaMul;
    this.baseStats.critChance = this.critChance;
    this.baseStats.critMult = this.critMult;
    this.baseStats.bonusPierce = this.bonusPierce;
    this.baseStats.maxHp = this.maxHp;
    this.baseStats.regen = this.regenStacks;

    this.player.setPosition(0, 0).setVisible(true).setAlpha(1).clearTint().setRotation(0);
    this.cameras.main.centerOn(0, 0);

    this.weapons.add(ch.weapon);
    // 局外「遗产」：开局赠送随机属性卡，与局内属性卡共用同一套结算
    for (let i = 0; i < bonus.card; i++) this.applyRandomStatBuff();
    // 局外「开局」：每 10 级必得 1 张，余下等级按每级 10% 概率再抽 1 张
    const startLv = Math.round(bonus.startCard);
    const draws =
      Math.floor(startLv / 10) + (Math.random() < (startLv % 10) * 0.1 ? 1 : 0);
    for (let i = 0; i < draws; i++) this.applyRandomStatBuff();
    this.updateHud();
  }

  /** 汇总局外升级加成：按 stat 累加「等级 × 每级数值」，数值全部来自 meta-upgrades.json */
  private metaBonus(): {
    hp: number;
    dmg: number;
    speed: number;
    xp: number;
    cd: number;
    card: number;
    startCard: number;
    revive: number;
  } {
    const out = { hp: 0, dmg: 0, speed: 0, xp: 0, cd: 0, card: 0, startCard: 0, revive: 0 };
    for (const def of META_UPGRADES) {
      const lv = metaLevel(this.meta, def.id);
      if (lv <= 0) continue;
      const sum = def.value * lv;
      if (def.stat === 'hp') out.hp += sum;
      else if (def.stat === 'dmg') out.dmg += sum;
      else if (def.stat === 'speed') out.speed += sum;
      else if (def.stat === 'xp') out.xp += sum;
      else if (def.stat === 'cd') out.cd += sum;
      else if (def.stat === 'card') out.card += sum;
      else if (def.stat === 'startCard') out.startCard += sum;
      else if (def.stat === 'revive') out.revive += sum;
    }
    return out;
  }

  /** 开局提示当前跨局威胁等级 */
  private announceThreat(): void {
    if (this.threat <= 0) return;
    this.ui.showBanner(`威胁等级 ${this.threat}`, '敌人生命与伤害提高，金币与经验收益提高');
  }

  update(_time: number, delta: number): void {
    if (!this.running || this.over) return;
    const dt = Math.min(delta, 40) / 1000;

    // 命中顿帧：暂停玩法更新，保留画面与 HUD
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.updateLowHpFx(dt);
      return;
    }

    // 首领倒下时只置位，顿帧结束后再暂停并弹结算，保证掉落与死亡表现完整结算
    if (this.settlePending) {
      this.settlePending = false;
      this.askSettle();
      return;
    }

    this.elapsed += dt;

    this.updateCombo();
    this.updatePlayer(dt);
    if (this.over) return;
    this.updateRegen(dt);

    // 自带烫伤：直接遍历敌人列表（不走空间哈希），先于敌人行动结算
    this.updateBurn(dt);
    this.enemySystem.update(dt);
    this.weapons.update(dt);
    this.enemySystem.updateProjectiles(dt);
    this.updateCoins(dt);
    this.updatePickups(dt);
    this.updateEffects(dt);
    this.updateLowHpFx(dt);

    this.hudAcc += dt;
    if (this.hudAcc >= 0.08) {
      this.hudAcc = 0;
      this.updateHud();
    }
  }

  // ---------------- 玩家 ----------------

  private updatePlayer(dt: number): void {
    let ix = 0;
    let iy = 0;
    if (this.cursors.left.isDown || this.wasd.A.isDown) ix -= 1;
    if (this.cursors.right.isDown || this.wasd.D.isDown) ix += 1;
    if (this.cursors.up.isDown || this.wasd.W.isDown) iy -= 1;
    if (this.cursors.down.isDown || this.wasd.S.isDown) iy += 1;

    if (this.joystick.active && Math.abs(this.joystick.x) + Math.abs(this.joystick.y) > 0.15) {
      ix = this.joystick.x;
      iy = this.joystick.y;
    }

    let len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
      len = 1;
    }
    if (len > 0.01) this.facing = Math.atan2(iy, ix);

    this.dashCd = Math.max(0, this.dashCd - dt);
    this.dashT = Math.max(0, this.dashT - dt);
    if (this.keyM.isDown && Phaser.Input.Keyboard.JustDown(this.keyM)) {
      sfx.toggle();
      this.ui.setSfxMuted(sfx.isMuted);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyT)) this.toggleTheme();
    if (
      this.dashCd <= 0 &&
      (Phaser.Input.Keyboard.JustDown(this.keySpace) || Phaser.Input.Keyboard.JustDown(this.keyShift))
    ) {
      this.dashT = 0.16;
      this.dashCd = 2.2;
      this.iframeT = Math.max(this.iframeT, 0.35);
      sfx.play('dash');
    }

    if (this.dashT > 0 && len < 0.01) {
      ix = Math.cos(this.facing);
      iy = Math.sin(this.facing);
    }

    const speed = BASE_SPEED * this.speedMul * (this.dashT > 0 ? 3.4 : 1);
    this.player.x += ix * speed * dt;
    this.player.y += iy * speed * dt;
    this.player.setRotation(this.facing);

    this.iframeT = Math.max(0, this.iframeT - dt);
    this.contactT = Math.max(0, this.contactT - dt);
    if (this.playerFlashUntil && this.time.now > this.playerFlashUntil) {
      this.player.clearTint();
      this.playerFlashUntil = 0;
    }
  }

  private updateRegen(dt: number): void {
    if (this.regenStacks <= 0) {
      this.regenT = 0;
      return;
    }
    this.regenT += dt;
    while (this.regenT >= REGEN_INTERVAL) {
      this.regenT -= REGEN_INTERVAL;
      if (this.hp >= this.maxHp) continue;
      this.hp = Math.min(this.maxHp, this.hp + this.regenStacks);
      this.fx.text(this.player.x, this.player.y - 30, `+${this.regenStacks}`, '#7bd88f');
      this.updateHud();
    }
  }

  /**
   * 自带烫伤：进入贴身攻击范围（与普通怪接触攻击同一判定）的敌人按节拍掉血。
   * 伤害随全局伤害加成提升，不走暴击 / 吸血，也不计入武器统计。
   */
  private updateBurn(dt: number): void {
    const mul = this.dmgMul * this.metaDmgMul;
    const dmg = Math.max(1, Math.round(BURN_DPS * BURN_TICK * mul));
    for (const e of this.enemySystem.enemies) {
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
      e.flashUntil = this.time.now + 70;
      // Boss 前摇有自己的技能染色，烫伤只扣血不改色，避免预警色被盖掉
      if (e.kind !== 'boss') e.spr.setTint(0xffa94d);
      if (this.time.now - this.burnTextAt >= 90) {
        this.burnTextAt = this.time.now;
        this.fx.text(e.x, e.y - e.radius - 8, String(dmg), '#ffb347', 0.9);
      }
      if (e.hp <= 0) this.killEnemy(e);
    }
  }

  /** 普通怪贴身攻击：0.5 秒独立攻击间隔，共享受击间隔只负责同帧多怪保护 */
  private tryContactAttack(dmg: number): boolean {
    if (this.contactT > 0) return false;
    this.contactT = CONTACT_CD;
    this.damagePlayer(dmg);
    return true;
  }

  private damagePlayer(dmg: number): void {
    this.hp -= dmg * this.enemyDmgMul;
    // 旧版 1.1 秒无敌帧已关闭，只留极短间隔防止同帧被多只怪叠加结算
    if (this.iframeT < HIT_COOLDOWN) this.iframeT = HIT_COOLDOWN;
    this.playerFlashUntil = this.time.now + 90;
    this.player.setTintFill(0xff6b6b);
    this.cameras.main.shake(90, 0.004);
    this.combo = 0;
    this.comboUntil = 0;
    sfx.play('hurt');
    if (this.hp <= 0) {
      // 局外「不屈」：每级一次免死，致死伤害被免疫并回复 35% 生命
      if (this.undyingCharges > 0) {
        this.undyingCharges -= 1;
        this.hp = Math.round(this.maxHp * UNDYING_HEAL);
        this.iframeT = Math.max(this.iframeT, 1.2);
        this.fx.text(this.player.x, this.player.y - 40, '不屈', '#ffd166', 1.8);
        this.fx.ring(this.player.x, this.player.y, 150, 0xffd166);
        const left = this.undyingCharges > 0 ? `（剩 ${this.undyingCharges} 次）` : '';
        this.ui.showBanner('不屈', `免于一死 · 回复 35% 生命${left}`);
        sfx.play('levelup');
        this.updateHud();
        return;
      }
      this.hp = 0;
      this.endRun();
    }
  }

  private endRun(): void {
    this.over = true;
    this.running = false;
    this.ui.hideEventAlert();
    this.ui.hideBossWarning();
    this.player.setVisible(false);
    for (let i = 0; i < 14; i++) {
      this.fx.spark(this.player.x, this.player.y, this.fx.randomSparkColor(), 1, 0.45);
    }
    sfx.play('defeat');
    this.finishRun(false);
  }

  private victory(): void {
    this.over = true;
    this.running = false;
    this.ui.hideEventAlert();
    this.ui.hideBossWarning();
    sfx.play('victory');
    // 不再使用全屏闪白，改为彩色星屑 + 冲击环庆祝
    this.fx.ring(this.player.x, this.player.y, 260, 0xffd166);
    for (let i = 0; i < 30; i++) {
      const c = i % 3 === 0 ? 0xffd166 : this.fx.randomSparkColor();
      this.fx.spark(this.player.x, this.player.y, c, 1 + Math.random() * 0.6, 0.5 + Math.random() * 0.3);
    }
    this.finishRun(true);
  }

  /** 击杀第 3 只首领后询问一次：立刻结算，或继续无尽挑战 */
  private askSettle(): void {
    this.settleOpen = true;
    this.reachedVictory = true;
    this.joystick.active = false;
    this.joystick.x = 0;
    this.joystick.y = 0;
    this.scene.pause();
    this.ui.showSettle(
      { time: this.elapsed, kills: this.kills, level: this.level, coins: this.coins },
      () => {
        this.settleOpen = false;
        this.ui.hideOverlay();
        this.scene.resume();
        this.victory();
      },
      () => {
        this.settleOpen = false;
        this.ui.hideOverlay();
        this.scene.resume();
        // 问答期间按下的按键不会同步状态，恢复后清空避免卡键
        this.input.keyboard?.resetKeys();
        this.ui.showBanner('继续战斗 · 无尽模式', '首领将每 3 分钟出现一次');
      }
    );
  }

  /** 局末结算：写入本地元进度并展示结算页；settled 表示玩家主动结算而非阵亡 */
  private finishRun(victory: boolean, settled = false): void {
    const result: RunResult = {
      time: this.elapsed,
      kills: this.kills,
      coins: this.coins,
      maxCombo: this.bestCombo,
      bossKills: this.enemySystem.bossKills,
      victory,
    };
    const { meta, unlocked, carry } = recordRun({ ...result, victory: victory || this.reachedVictory });
    this.meta = meta;
    this.ui.setLowHp(0);
    for (const a of unlocked) this.ui.toast(`成就解锁 · ${a.name}`);
    // 武器 DPS 与清怪速率分析：历史记录先读出来做对比，再把本局追加进存档
    const history = loadBalanceLog();
    const report = analyzeRun(
      {
        time: this.elapsed,
        kills: this.kills,
        killsByMinute: this.killsByMinute,
        // 进化后按进化名展示，DPS 仍归属原武器
        weapons: this.weapons.list().map((w) => ({
          id: w.def.id,
          icon: w.def.icon,
          name: w.evoName ?? w.def.name,
          dmg: w.dealt,
          time: w.time,
        })),
      },
      history
    );
    const log = saveBalanceEntry({
      at: Date.now(),
      time: this.elapsed,
      kills: this.kills,
      killRate: report.killRate,
      killTimeline: report.killTimeline,
      weapons: report.weapons,
      advices: report.advices,
    });
    this.ui.showGameOver(
      {
        time: this.elapsed,
        kills: this.kills,
        coins: this.coins,
        level: this.level,
        maxCombo: this.bestCombo,
        bossKills: this.enemySystem.bossKills,
        victory,
        /** 已经杀掉第 3 只首领（结算过或之后继续挑战）都算通关 */
        cleared: this.reachedVictory,
        settled,
        weapons: report.weapons,
        killRate: report.killRate,
        killTimeline: report.killTimeline,
        advices: report.advices,
        recorded: log.length,
        avgKillRate: averageKillRate(log),
        // 方案 A：本局剩余金币的 50% 结转进钱包
        carry,
        wallet: meta.wallet,
      },
      () => {
        this.resetRun();
        this.running = true;
        this.announceThreat();
      },
      unlocked.map((a) => a.name),
      () => this.quitToMenu()
    );
  }

  private addHitstop(sec: number, throttleMs: number): void {
    const now = this.time.now;
    if (throttleMs > 0 && now - this.lastHitstop < throttleMs) return;
    this.lastHitstop = now;
    this.hitstop = Math.min(0.15, Math.max(this.hitstop, sec));
  }

  /** 连杀窗口过期清零 */
  private updateCombo(): void {
    if (this.combo > 0 && this.time.now > this.comboUntil) this.combo = 0;
  }

  /** 低血表现：红色暗角 + 心跳 */
  private updateLowHpFx(dt: number): void {
    const ratio = this.hp / this.maxHp;
    if (ratio < 0.3 && !this.over) {
      this.heartT += dt;
      if (this.heartT >= 1.1) {
        this.heartT = 0;
        sfx.play('heartbeat');
      }
      const fx = Math.min(1, (0.3 - ratio) / 0.3);
      if (Math.abs(fx - this.lowHpFx) > 0.01) {
        this.lowHpFx = fx;
        this.ui.setLowHp(fx);
      }
    } else if (this.lowHpFx !== 0) {
      this.lowHpFx = 0;
      this.heartT = 0;
      this.ui.setLowHp(0);
    }
  }

  // ---------------- 伤害 ----------------

  private dealDamage(e: Enemy, base: number): number {
    if (e.hp <= 0) return 0;
    // 局外「锋刃」走独立倍率，不参与局内增伤卡的加成展示
    const { dmg, crit } = rollDamage(base * this.metaDmgMul, {
      dmgBonus: this.dmgMul - 1,
      critChance: this.critChance,
      critMult: this.critMult,
    });

    e.hp -= dmg;
    e.flashUntil = this.time.now + 70;
    // 受击只压一层浅粉 tint，不刷白，密集怪群下也不会闪成一片
    e.spr.setTint(0xffd6e0);
    this.fx.text(e.x, e.y - e.radius - 8, String(dmg), crit ? '#ffd166' : '#ffffff', crit ? 1.6 : 1);

    // 命中反馈：暴击炸一圈金星，普通命中留一点彩纸
    if (crit) {
      for (let i = 0; i < 5; i++) this.fx.spark(e.x, e.y, 0xffd166, 1.25, 0.32);
    } else if (this.fx.sparkCount < 70) {
      this.fx.spark(e.x, e.y, this.fx.randomSparkColor(), 0.9, 0.22);
    }

    if (crit) {
      sfx.play('crit');
      this.addHitstop(0.02, 120);
    } else {
      sfx.play('hit');
    }

    if (this.leechStacks > 0) this.applyLifesteal(dmg);

    if (e.hp <= 0) this.killEnemy(e);
    return dmg;
  }

  /** 吸血：把本次伤害的 0.5% / 层攒进血池，攒满 1 点才回血（避免小额取整丢失） */
  private applyLifesteal(dmg: number): void {
    if (this.hp >= this.maxHp) {
      this.leechPool = 0;
      return;
    }
    this.leechPool += dmg * LEECH_RATE * this.leechStacks;
    if (this.leechPool < 1) return;
    const heal = Math.floor(this.leechPool);
    this.leechPool -= heal;
    this.hp = Math.min(this.maxHp, this.hp + heal);
    if (this.hp >= this.maxHp) this.leechPool = 0;
    // 飘字节流：密集命中下只偶尔提示，避免刷屏
    if (this.time.now - this.leechTextAt >= 320) {
      this.leechTextAt = this.time.now;
      this.fx.text(this.player.x, this.player.y - 30, `+${heal}`, '#7bd88f');
    }
    this.updateHud();
  }

  private killEnemy(e: Enemy): void {
    e.spr.setVisible(false);
    this.kills += 1;
    const minute = Math.floor(this.elapsed / 60);
    this.killsByMinute[minute] = (this.killsByMinute[minute] ?? 0) + 1;
    this.addCombo();
    // 击杀彩纸：多种主题色星星四散，比单一颜色更热闹
    const burst = e.kind === 'boss' ? 22 : e.kind === 'elite' ? 12 : 7;
    for (let i = 0; i < burst; i++) {
      const c = this.fx.randomSparkColor();
      this.fx.spark(e.x, e.y, c, 0.8 + Math.random() * 0.8, 0.3 + Math.random() * 0.2);
    }
    this.dropCoins(e.x, e.y, e.coins, e.xp);
    this.dropSpecial(e);
    // 精英词缀：爆裂进入延迟爆炸，分裂就地生成小怪
    this.enemySystem.onEnemyKilled(e);
    sfx.play('kill');

    // 自爆虫：死亡时原地爆炸，靠近会被波及（范围提示改用星火，不放大圆圈）
    if (e.kind === 'bomber') {
      const radius = 90;
      for (let i = 0; i < 12; i++) {
        this.fx.spark(e.x, e.y, i % 2 === 0 ? 0xff8a5c : 0xffd166, 1.3, 0.35);
      }
      if (Math.hypot(this.player.x - e.x, this.player.y - e.y) < radius) {
        this.damagePlayer(e.dmg);
      }
    }

    if (e.kind === 'boss') {
      this.enemySystem.notifyBossKilled();
      this.addHitstop(0.12, 0);
      // 首领死亡改为大范围星火，不再放大圆圈
      for (let i = 0; i < 28; i++) {
        this.fx.spark(e.x, e.y, i % 3 === 0 ? 0xffd166 : this.fx.randomSparkColor(), 1.2, 0.5);
      }
      this.ui.showBanner('首领击破', '掉落大量资源');
      sfx.play('levelup');
      // 第 3 只（9 分钟）首领倒下即预约结算询问；继续游玩则转入每 3 分钟一只的无尽首领
      if (this.enemySystem.bossKills === BOSS_TIMES.length) this.settlePending = true;
    }
  }

  /** 连杀计数：2 秒窗口内连续击杀累计，里程碑给飘字与音效 */
  private addCombo(): void {
    const now = this.time.now;
    this.combo = now < this.comboUntil ? this.combo + 1 : 1;
    this.comboUntil = now + COMBO_WINDOW * 1000;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (this.combo === 10 || this.combo === 25 || this.combo === 50 || this.combo === 100 || this.combo === 200) {
      this.fx.text(this.player.x, this.player.y - 58, `${this.combo} 连杀！`, '#ffd166');
      this.fx.ring(this.player.x, this.player.y, 90, 0xffd166);
      sfx.play('crit');
    }
  }

  // ---------------- 金币（合并经验） ----------------

  /**
   * 掉落金币，同时把该怪的经验挂在第一枚上：普通怪只掉一件，
   * 金币多的怪（≥ COIN_SPLIT_THRESHOLD）额外散落金币，保留开箱式金币雨。
   */
  private dropCoins(x: number, y: number, n: number, xp = 0): void {
    if (this.coinsArr.length >= COIN_DROP_CAP) {
      this.coins += n;
      if (xp > 0) this.gainXp(xp);
      return;
    }
    const big = n >= COIN_SPLIT_THRESHOLD;
    // 大额掉落：本体只留 1 枚金币（带全部经验），其余散开；普通怪整份装进一枚
    const mergedCount = big ? 1 : n;
    const mergedValue = big ? 1 : n;
    const extraCount = big ? n - 1 : 0;

    const push = (value: number, orbXp: number): void => {
      const spr = this.coinPool.acquire();
      const size = orbXp > 0 ? 1 + Math.min(orbXp, 30) * 0.012 : 1;
      spr
        .setTexture(this.tex('coin'))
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

    for (let i = 0; i < mergedCount; i++) push(mergedValue, i === 0 ? xp : 0);
    for (let i = 0; i < extraCount; i++) push(1, 0);
  }

  private updateCoins(dt: number): void {
    for (let i = this.coinsArr.length - 1; i >= 0; i--) {
      const c = this.coinsArr[i];
      const picked = stepDrop(c, dt, this.player, COIN_ATTRACT);

      // 金币翻转：绕竖轴转动的经典硬币动画，和圆形的怪一眼区分
      c.spr.setPosition(c.x, c.y).setScale(Math.cos(c.t * 6) * c.size, c.size);
      if (picked) {
        // 连杀加成：金币每 10 连 +10%（上限 +100%），经验每 20 连 +5%（上限 +50%）
        this.coins += Math.max(
          1,
          Math.round(c.value * this.coinMul * (1 + comboCoinBonus(this.combo)))
        );
        if (c.xp > 0) this.gainXp(c.xp * this.xpMul * (1 + comboXpBonus(this.combo)));
        this.releaseCoin(c.spr);
        this.coinsArr.splice(i, 1);
        sfx.play('coin');
      }
    }
  }

  private releaseCoin(spr: Phaser.GameObjects.Image): void {
    this.coinPool.release(spr);
  }

  // ---------------- 怪物宝物 ----------------

  private dropSpecial(e: Enemy): void {
    for (const drop of specialDrops(e.kind, Math.random)) {
      const value = drop.kind === 'coins' ? coinPouchValue(e.kind, this.elapsed) : 0;
      this.dropPickup(e.x + drop.dx, e.y + drop.dy, drop.kind, value);
    }
  }

  private dropPickup(x: number, y: number, kind: PickupKind, value = 0): void {
    if (this.pickups.length > 40) {
      // 场上掉落已满：金币直接入账，避免大量怪物同时死亡时丢奖励
      if (kind === 'coins') this.gainPouch(value);
      return;
    }
    const spr = this.pickupPool.acquire();
    spr
      .setTexture(this.tex(this.pickupTexture(kind)))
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
    });
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      // 本帧已因升级 / 卡牌弹出面板，剩余的掉落物留到恢复后处理
      if (this.levelUpOpen) break;
      const p = this.pickups[i];
      const picked = stepDrop(p, dt, this.player, PICKUP_ATTRACT);

      p.spr.setPosition(p.x, p.y).setScale(p.scale * (1 + Math.sin(p.t * 8) * 0.1));
      if (picked) {
        this.collectPickup(p);
        this.releasePickup(p.spr);
        this.pickups.splice(i, 1);
      }
    }
  }

  private collectPickup(p: Pickup): void {
    if (p.kind === 'heal') {
      const heal = Math.round(this.maxHp * 0.2);
      this.hp = Math.min(this.maxHp, this.hp + heal);
      this.fx.text(this.player.x, this.player.y - 28, `+${heal}`, '#7bd88f');
      this.fx.ring(this.player.x, this.player.y, 54, 0x7bd88f);
      this.updateHud();
      return;
    }
    if (p.kind === 'coins') {
      const gain = this.gainPouch(p.value);
      this.fx.text(this.player.x, this.player.y - 28, `+${gain}`, '#ffd166');
      this.fx.ring(this.player.x, this.player.y, 54, 0xffd166);
      return;
    }
    if (p.kind === 'card') {
      this.applyInstantCard();
      return;
    }
    if (p.kind === 'draw') {
      this.queueExtraPick();
      return;
    }
    this.applyGemBuff();
  }

  /** 额外金币面额结算：受诅咒金币倍率与连杀加成影响 */
  private gainPouch(value: number): number {
    const gain = Math.max(
      1,
      Math.round(value * this.coinMul * (1 + comboCoinBonus(this.combo)))
    );
    this.coins += gain;
    return gain;
  }

  /** 属性宝石：随机单项属性 +2% */
  private applyGemBuff(): void {
    const gem = pickGemStat();
    switch (gem.id) {
      case 'dmg':
        this.dmgMul *= 1 + GEM_BONUS;
        break;
      case 'atkSpeed':
        this.cdMul = Math.max(0.4, this.cdMul / (1 + GEM_BONUS));
        break;
      case 'hp': {
        const gain = Math.max(1, Math.round(this.maxHp * GEM_BONUS));
        this.maxHp += gain;
        this.hp += gain;
        break;
      }
      case 'critDmg':
        this.critMult *= 1 + GEM_BONUS;
        break;
      case 'area':
        this.areaMul *= 1 + GEM_BONUS;
        break;
      case 'crit':
        this.critChance = Math.min(0.75, this.critChance + GEM_BONUS);
        break;
    }
    this.fx.text(this.player.x, this.player.y - 28, `${gem.name} +2%`, '#c4b5fd');
    this.fx.ring(this.player.x, this.player.y, 60, 0xa78bfa);
    this.updateHud();
  }

  /** 额外抽卡机会：立即弹一次四选一；面板占用时排队，超过 2 次折算即时卡牌 */
  private queueExtraPick(): void {
    if (this.over) return;
    if (this.levelUpOpen) {
      if (this.pendingPicks >= 2) {
        this.applyInstantCard();
        return;
      }
      this.pendingPicks += 1;
      return;
    }
    sfx.play('levelup');
    this.showPick('额外抽卡！');
  }

  /** 局外「遗产」的随机属性卡：与升级卡共用同一套定义、结算与层数上限 */
  private applyRandomStatBuff(): string {
    const pool = UPGRADES.filter((u) => (this.statStacks.get(u.id) ?? 0) < u.max);
    if (pool.length === 0) {
      const heal = Math.max(25, Math.round(this.maxHp * 0.35));
      this.hp = Math.min(this.maxHp, this.hp + heal);
      return '属性已满，回复生命';
    }
    const up = pool[Math.floor(Math.random() * pool.length)];
    this.applyStatUpgrade(up);
    return up.name;
  }

  private releasePickup(spr: Phaser.GameObjects.Image): void {
    this.pickupPool.release(spr);
  }

  // ---------------- 特效 ----------------

  // 特效表现层见 src/game/fx.ts
  private updateEffects(dt: number): void {
    this.fx.update(dt);
    this.weapons.draw(this.lightning, this.arcGfx, dt);

    const cam = this.cameras.main;
    this.bg.setTilePosition(cam.scrollX, cam.scrollY);
  }

  // ---------------- 成长 ----------------

  private gainXp(n: number): void {
    this.xp += n;
    if (this.xp >= this.xpNext && !this.over) this.levelUp();
  }

  private levelUp(): void {
    this.xp -= this.xpNext;
    this.level += 1;
    this.xpNext = nextXp(this.xpNext, this.level);
    sfx.play('levelup');
    this.showPick('升级！');
  }

  /** 四选一面板：升级与首领奖励共用同一套选择 / 重抽 / 恢复逻辑 */
  private showPick(title: string): void {
    this.levelUpOpen = true;
    this.scene.pause();
    this.ui.showLevelUp(
      this.buildOptions(),
      (opt) => {
        this.levelUpOpen = false;
        this.applyUpgrade(opt);
        this.ui.hideOverlay();
        this.scene.resume();
        this.updateHud();
        // 已拾取的额外抽卡机会排队弹出，全部用完后再处理溢出经验
        if (this.pendingPicks > 0 && !this.over) {
          this.pendingPicks -= 1;
          this.showPick('额外抽卡！');
          return;
        }
        if (this.xp >= this.xpNext && !this.over) this.levelUp();
      },
      {
        coins: this.coins,
        cost: rerollCost(this.level),
        onReroll: () => {
          // 重抽价格随等级上涨，金币不足时不生效
          const cost = rerollCost(this.level);
          if (this.coins < cost) return null;
          this.coins -= cost;
          sfx.play('coin');
          this.updateHud();
          return {
            options: this.buildOptions(),
            coins: this.coins,
            cost,
          };
        },
      },
      title
    );
  }

  /** 小怪掉的即时卡牌：抽到什么就是什么，不弹面板也不打断战斗 */
  private applyInstantCard(): void {
    const opt = drawSingleOption(this.upgradeState());
    this.applyUpgrade(opt);
    const curse = opt.kind === 'curse';
    this.fx.text(this.player.x, this.player.y - 28, opt.name, curse ? '#ff6b6b' : '#c4b5fd');
    this.fx.ring(this.player.x, this.player.y, 60, curse ? 0xff6b6b : 0xa78bfa);
    this.updateHud();
  }

  /** 当前构建卡池所需的只读状态快照 */
  private upgradeState(): UpgradeState {
    const weapons: WeaponView[] = this.weapons.views();
    return {
      weapons,
      statStacks: this.statStacks,
      curseStacks: this.curseStacks,
      regenStacks: this.regenStacks,
      leechStacks: this.leechStacks,
      elapsed: this.elapsed,
    };
  }

  private buildOptions(): UpgradeOption[] {
    return drawUpgradeOptions(this.upgradeState());
  }

  private applyUpgrade(opt: UpgradeOption): void {
    if (opt.kind === 'new') {
      this.weapons.add(opt.id);
    } else if (opt.kind === 'weapon') {
      const [weaponId, trackId] = opt.id.split(':');
      const evoName = this.weapons.levelUp(weaponId, trackId);
      if (evoName) this.showEvolution(evoName);
    } else if (opt.kind === 'regen') {
      this.regenStacks = Math.min(REGEN_MAX, this.regenStacks + 1);
    } else if (opt.kind === 'leech') {
      this.leechStacks = Math.min(LEECH_MAX, this.leechStacks + 1);
    } else if (opt.kind === 'heal') {
      const heal = Math.max(25, Math.round(this.maxHp * 0.35));
      this.hp = Math.min(this.maxHp, this.hp + heal);
    } else if (opt.kind === 'curse') {
      const c = CURSES.find((x) => x.id === opt.id) as CurseDef | undefined;
      if (!c) return;
      this.curseStacks.set(c.id, (this.curseStacks.get(c.id) ?? 0) + 1);
      this.enemyHpMul *= 1 + c.enemyHp;
      this.enemySpeedMul *= 1 + c.enemySpeed;
      this.enemyDmgMul *= 1 + c.enemyDmg;
      this.coinMul *= 1 + c.coin;
      this.xpMul *= 1 + c.xp;
      if (c.playerHp > 0) {
        this.maxHp = Math.max(20, Math.round(this.maxHp * (1 - c.playerHp)));
        this.hp = Math.min(this.hp, this.maxHp);
      }
      if (c.playerDmg > 0) this.dmgMul *= 1 + c.playerDmg;
    } else {
      const up = UPGRADES.find((u) => u.id === opt.id);
      if (up) this.applyStatUpgrade(up);
    }
  }

  /** 满级特效自动触发时的表现：音效 + 金色飘字与冲击环 */
  private showEvolution(name: string): void {
    sfx.play('evolve');
    this.fx.text(this.player.x, this.player.y - 44, name, '#ffd166');
    this.fx.ring(this.player.x, this.player.y, 70, 0xffd166);
  }

  /** 属性卡效果落地：升级卡与属性宝石共用这一套结算 */
  private applyStatUpgrade(up: UpgradeDef): void {
    this.statStacks.set(up.id, (this.statStacks.get(up.id) ?? 0) + 1);
    switch (up.stat) {
      case 'dmg':
        this.dmgMul *= 1 + up.value;
        break;
      case 'atkSpeed':
        this.cdMul = Math.max(0.4, this.cdMul / (1 + up.value));
        break;
      case 'area':
        this.areaMul *= 1 + up.value;
        break;
      case 'crit':
        this.critChance = Math.min(0.75, this.critChance + up.value);
        break;
      case 'critDmg':
        this.critMult += up.value;
        break;
      case 'pierce':
        this.bonusPierce += up.value;
        break;
      case 'hp': {
        const gain = Math.round(this.maxHp * up.value);
        this.maxHp += gain;
        this.hp += gain;
        break;
      }
      default:
        break;
    }
  }

  /** HUD 属性面板：当前值 + 相对角色初始值的加成（紧凑排版） */
  private statRows(): StatRow[] {
    const b = this.baseStats;
    // 倍率型属性统一显示为 ×当前值 与百分比加成
    const mulRow = (name: string, cur: number, base: number): StatRow => {
      const pct = Math.round((cur / base - 1) * 100);
      return {
        name,
        value: `×${Number(cur.toFixed(2))}`,
        delta: pct === 0 ? '' : `${pct > 0 ? '+' : ''}${pct}%`,
        up: pct > 0,
      };
    };
    // 加法型属性（暴击率 / 穿透 / 生命）显示差值
    const addRow = (name: string, cur: number, base: number, unit = ''): StatRow => {
      const diff = Math.round((cur - base) * 100) / 100;
      return {
        name,
        value: `${cur}${unit}`,
        delta: diff === 0 ? '' : `${diff > 0 ? '+' : ''}${diff}${unit}`,
        up: diff > 0,
      };
    };
    const rows: StatRow[] = [
      mulRow('伤害', this.dmgMul, b.dmgMul),
      mulRow('攻速', 1 / this.cdMul, 1 / b.cdMul),
      mulRow('射程', this.areaMul, b.areaMul),
      addRow('暴击', Math.round(this.critChance * 100), Math.round(b.critChance * 100), '%'),
      mulRow('暴伤', this.critMult, b.critMult),
      addRow('穿透', this.bonusPierce, b.bonusPierce),
      addRow('生命', this.maxHp, b.maxHp),
    ];
    if (this.regenStacks > 0 || b.regen > 0) {
      const diff = this.regenStacks - b.regen;
      rows.push({
        name: '再生',
        value: `+${this.regenStacks}`,
        delta: diff === 0 ? '' : `${diff > 0 ? '+' : ''}${diff}`,
        up: diff > 0,
      });
    }
    if (this.leechStacks > 0) {
      const pct = Number((this.leechStacks * LEECH_RATE * 100).toFixed(1));
      rows.push({ name: '吸血', value: `${pct}%`, delta: '', up: true });
    }
    return rows;
  }

  private updateHud(): void {
    this.ui.update({
      hp: this.hp,
      maxHp: this.maxHp,
      level: this.level,
      xp: this.xp,
      xpNext: this.xpNext,
      time: this.elapsed,
      kills: this.kills,
      coins: this.coins,
      dashCd: this.dashCd,
      combo: this.combo,
      stats: this.statRows(),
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
