import { sfx } from '../audio/sfx';
import type { ThemeId } from '../game/theme';
import { Alerts } from './alerts';
import { ChestReveal } from './chest';
import type { ChestRevealResult } from './chest';
import { queryDom } from './dom';
import { Hud } from './hud';
import type { HudState } from './hud';
import { Overlay } from './overlay';
import { Panels } from './panels';
import type { GameOverSummary, RerollContext, ThreatUpSummary } from './panels';
import { refreshSpriteDom, setSpriteTheme } from './sprites';
import { StartPanel } from './start';
import type { StartPanelHandlers } from './start';
import { SettingsPanel } from './settings';
import type { CharacterDef, UltimateDef, UpgradeOption } from '../game/types';
import type { MetaProgress } from '../game/meta';
import type { WeaponDps } from '../game/balance';

export type { HudState, StatRow } from './hud';
export type { RerollContext } from './panels';
export type { StartPanelHandlers } from './start';
export type { ChestRevealResult } from './chest';

/** DOM 层的 HUD / 开始页 / 四选一 / 结算，全部覆盖在 canvas 之上。 */
export class Ui {
  private dom = queryDom();
  private overlay = new Overlay(this.dom.overlay);
  private hud = new Hud(this.dom);
  private alerts = new Alerts(this.dom);
  private chestReveal = new ChestReveal();
  private settings = new SettingsPanel();
  private start = new StartPanel(this.overlay, this.hud, () => this.openSettings());
  private panels = new Panels(this.overlay);
  /** 由 GameScene 注入的音效开关回调 */
  onSfxToggle: (() => void) | null = null;
  /** 由 GameScene 注入的皮肤选择回调 */
  onThemeSelect: ((id: ThemeId) => void) | null = null;
  /** 由 GameScene 注入的重新换色回调 */
  onThemeReroll: (() => void) | null = null;
  /** 由 GameScene 注入的音量回调 */
  onVolumeChange: ((v: number) => void) | null = null;
  /** 由 GameScene 注入的画面缩放回调 */
  onViewZoomChange: ((z: number) => void) | null = null;
  /** 设置面板打开：局内打开时暂停，避免边打边调 */
  onSettingsOpen: (() => void) | null = null;
  /** 由 GameScene 注入的暂停 / 恢复回调 */
  onPauseToggle: (() => void) | null = null;
  /** 由 GameScene 注入的大招释放回调（HUD 按钮与 R 键同源） */
  onUltUse: (() => void) | null = null;
  /** 由 GameScene 注入的冲刺回调（触屏按钮与空格 / Shift 同源） */
  onDash: (() => void) | null = null;

  constructor() {
    this.dom.settingsBtn.onclick = () => {
      sfx.unlock();
      sfx.play('click');
      this.openSettings();
    };
    this.dom.pauseBtn.onclick = () => {
      sfx.unlock();
      sfx.play('click');
      this.onPauseToggle?.();
    };
    this.dom.ultBtn.onclick = () => {
      sfx.unlock();
      sfx.play('click');
      this.onUltUse?.();
    };
    // 冲刺要跟手，用 pointerdown 而不是 click
    this.dom.dashBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sfx.unlock();
      this.onDash?.();
    });
    this.settings.bind({
      theme: (id) => this.onThemeSelect?.(id),
      reroll: () => this.onThemeReroll?.(),
      volume: (v) => this.onVolumeChange?.(v),
      zoom: (z) => this.onViewZoomChange?.(z),
      mute: () => {
        sfx.unlock();
        this.onSfxToggle?.();
      },
      open: () => this.onSettingsOpen?.(),
    });
  }

  openSettings(): void {
    this.settings.show();
  }

  hideSettings(): void {
    this.settings.hide();
  }

  setPaused(paused: boolean): void {
    this.hud.setPaused(paused);
  }

  setTheme(id: ThemeId): void {
    this.settings.setTheme(id);
    // 主界面贴图跟着换肤走，避免主界面沿用旧主题的配色
    setSpriteTheme(id);
    refreshSpriteDom(this.dom.overlay);
  }

  showHud(): void {
    this.hud.show();
  }

  hideHud(): void {
    this.hud.hide();
  }

  hideOverlay(): void {
    this.panels.cancelAuto();
    this.overlay.hide();
  }

  update(s: HudState): void {
    this.hud.update(s);
  }

  setLowHp(v: number): void {
    this.hud.setLowHp(v);
  }

  setSfxMuted(muted: boolean): void {
    this.settings.setMuted(muted);
  }

  setVolume(v: number): void {
    this.settings.setVolume(v);
  }

  setViewZoom(z: number): void {
    this.settings.setZoom(z);
  }

  showBanner(title: string, sub: string): void {
    this.alerts.showBanner(title, sub);
  }

  toast(text: string, kind?: 'ach'): void {
    this.alerts.toast(text, kind);
  }

  showChest(result: ChestRevealResult): void {
    this.chestReveal.show(result);
  }

  showEventAlert(kind: string, title: string, sub: string, seconds: number, icon?: string, color?: number): void {
    this.alerts.showEventAlert(kind, title, sub, seconds, icon, color);
  }

  hideEventAlert(): void {
    this.alerts.hideEventAlert();
  }

  showBossWarning(kind: string, seconds: number): void {
    this.alerts.showBossWarning(kind, seconds);
  }

  hideBossWarning(): void {
    this.alerts.hideBossWarning();
  }

  showStart(
    meta: MetaProgress,
    characters: CharacterDef[],
    selected: string,
    ultimates: UltimateDef[],
    selectedUlt: string | null,
    handlers: StartPanelHandlers
  ): void {
    this.start.showStart(meta, characters, selected, ultimates, selectedUlt, handlers);
  }

  showLevelUp(
    options: UpgradeOption[],
    onPick: (opt: UpgradeOption) => void,
    reroll?: RerollContext,
    title = '升级！'
  ): void {
    this.panels.showLevelUp(options, onPick, reroll, title);
  }

  /** 卡牌翻面的自动分配轮盘动画：高亮逐张向右、先快后慢，落在 pickedIndex 后回调 */
  showAutoPick(
    options: UpgradeOption[],
    pickedIndex: number,
    onDone: () => void,
    title?: string
  ): void {
    this.panels.showAutoPick(options, pickedIndex, onDone, title);
  }

  showPause(
    weapons: WeaponDps[],
    onResume: () => void,
    onRestart: () => void,
    onSettle: () => void,
    onQuit: () => void
  ): void {
    this.panels.showPause(weapons, onResume, onRestart, onSettle, onQuit);
  }

  showSettle(
    s: { time: number; kills: number; level: number; coins: number },
    onSettle: () => void,
    onContinue: () => void
  ): void {
    this.panels.showSettle(s, onSettle, onContinue);
  }

  showRevive(
    s: { time: number; coins: number; cost: number; used: number; max: number; heal: number },
    onRevive: () => void,
    onGiveUp: () => void
  ): void {
    this.panels.showRevive(s, onRevive, onGiveUp);
  }

  showGameOver(s: GameOverSummary, onRestart: () => void, newAchievements: string[], onQuit: () => void): void {
    this.panels.showGameOver(s, onRestart, newAchievements, onQuit);
  }

  showThreatUp(s: ThreatUpSummary, onContinue: () => void): void {
    this.panels.showThreatUp(s, onContinue);
  }
}
