import type { ThemeId } from '../game/theme';
import { THEMES } from '../game/theme';
import { sfx } from '../audio/sfx';
import { $ } from './dom';

/** 设置面板的回调：全部转给 GameScene 落地，面板本身不碰游戏状态 */
export interface SettingsHandlers {
  /** 选择主题（皮肤） */
  theme: (id: ThemeId) => void;
  /** 当前主题重新随机色相 */
  reroll: () => void;
  /** 主音量 0 ~ 1 */
  volume: (v: number) => void;
  /** 画面缩放 0.6 ~ 1.2 */
  zoom: (z: number) => void;
  /** 音效开关（与 M 键同源） */
  mute: () => void;
  /** 面板打开：场景用来暂停，避免边打边调 */
  open?: () => void;
}

/**
 * 设置面板：主题、配色、音量、画面缩放统一收口。
 * 面板在 #overlay 之上独立存在，开始页与局内 HUD 共用同一个入口。
 */
export class SettingsPanel {
  private readonly el = $<HTMLElement>('settings');
  private readonly themeList = $<HTMLElement>('set-themes');
  private readonly volumeInput = $<HTMLInputElement>('set-volume');
  private readonly volumeVal = $<HTMLElement>('set-volume-val');
  private readonly muteBtn = $<HTMLButtonElement>('set-mute');
  private readonly zoomInput = $<HTMLInputElement>('set-zoom');
  private readonly zoomVal = $<HTMLElement>('set-zoom-val');

  private handlers: SettingsHandlers | null = null;

  constructor() {
    this.themeList.innerHTML = THEMES.map(
      (t) => `<button class="set-theme" data-theme="${t.id}">${t.name}</button>`
    ).join('');
    this.themeList.querySelectorAll<HTMLButtonElement>('.set-theme').forEach((btn) => {
      btn.onclick = () => {
        sfx.unlock();
        sfx.play('click');
        const id = btn.dataset.theme as ThemeId | undefined;
        if (id) this.handlers?.theme(id);
      };
    });

    $('settings-close').onclick = () => this.hide();
    $('set-reroll').onclick = () => {
      sfx.unlock();
      sfx.play('click');
      this.handlers?.reroll();
    };
    // 音量 / 缩放都是即时预览：拖动滑条就生效，不需要确认
    this.volumeInput.oninput = () => {
      const v = Number(this.volumeInput.value) / 100;
      this.volumeVal.textContent = `${Math.round(v * 100)}%`;
      this.handlers?.volume(v);
    };
    this.muteBtn.onclick = () => {
      sfx.unlock();
      this.handlers?.mute();
    };
    this.zoomInput.oninput = () => {
      const z = Number(this.zoomInput.value) / 100;
      this.zoomVal.textContent = `${Math.round(z * 100)}%`;
      this.handlers?.zoom(z);
    };
    // 点遮罩空白处关闭
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target === this.el) this.hide();
    });
  }

  get opened(): boolean {
    return !this.el.classList.contains('hidden');
  }

  bind(handlers: SettingsHandlers): void {
    this.handlers = handlers;
  }

  show(): void {
    if (this.opened) return;
    this.el.classList.remove('hidden');
    this.handlers?.open?.();
  }

  hide(): void {
    this.el.classList.add('hidden');
  }

  setTheme(id: ThemeId): void {
    this.themeList.querySelectorAll<HTMLButtonElement>('.set-theme').forEach((b) => {
      b.classList.toggle('sel', b.dataset.theme === id);
    });
  }

  setVolume(v: number): void {
    this.volumeInput.value = String(Math.round(v * 100));
    this.volumeVal.textContent = `${Math.round(v * 100)}%`;
  }

  setMuted(muted: boolean): void {
    const label = `音效 ${muted ? '关' : '开'}`;
    this.muteBtn.classList.toggle('off', muted);
    this.muteBtn.setAttribute('aria-label', label);
    this.muteBtn.title = label;
  }

  setZoom(z: number): void {
    this.zoomInput.value = String(Math.round(z * 100));
    this.zoomVal.textContent = `${Math.round(z * 100)}%`;
  }
}
