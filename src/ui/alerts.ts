import type { UiDom } from './dom';

/** 短暂提示层：顶部横幅、右下 toast、特殊事件预警与 Boss 前摇脉冲 */
export class Alerts {
  private bannerTimer = 0;
  private eventTimer = 0;
  private bossDangerTimer = 0;

  constructor(private readonly dom: UiDom) {}

  showBanner(title: string, sub: string): void {
    const dom = this.dom;
    dom.bannerTitle.textContent = title;
    dom.bannerSub.textContent = sub;
    dom.banner.classList.remove('show');
    void dom.banner.offsetWidth;
    dom.banner.classList.add('show');
    if (this.bannerTimer) window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => dom.banner.classList.remove('show'), 2200);
  }

  /** kind 为 ach 时使用金色成就样式，区别于普通提示 */
  toast(text: string, kind?: 'ach'): void {
    const el = document.createElement('div');
    el.className = kind ? `toast ${kind}` : 'toast';
    el.textContent = text;
    this.dom.toasts.appendChild(el);
    window.setTimeout(() => el.remove(), 2600);
  }

  /** 特殊事件预警：顶部事件卡 + 屏幕边缘脉冲，持续到事件真正爆发 */
  showEventAlert(kind: string, title: string, sub: string, seconds: number, icon?: string, color?: number): void {
    const icons: Record<string, string> = {
      hunt: '围',
      rush: '冲',
      treasure: '宝',
      elite: '精',
      supply: '补',
      surround: '合',
      special: '灾',
    };
    const dom = this.dom;
    dom.eventIcon.textContent = icon ?? icons[kind] ?? '!';
    dom.eventTitle.textContent = title;
    dom.eventSub.textContent = sub;
    dom.eventbar.className = `eventbar show ${kind}`;
    dom.danger.className = `danger show ${kind}`;
    // 数据驱动的特殊事件自带配色；普通事件清掉内联色，继续吃 CSS 类
    const css = color === undefined ? '' : `#${color.toString(16).padStart(6, '0')}`;
    dom.eventbar.style.color = css;
    dom.danger.style.color = css;
    const ms = Math.max(0.2, seconds) * 1000;
    dom.eventFill.style.transition = 'none';
    dom.eventFill.style.width = '100%';
    void dom.eventFill.offsetWidth;
    dom.eventFill.style.transition = `width ${ms}ms linear`;
    dom.eventFill.style.width = '0%';
    if (this.eventTimer) window.clearTimeout(this.eventTimer);
    this.eventTimer = window.setTimeout(() => this.hideEventAlert(), ms + 250);
  }

  /** 收起事件预警（重开 / 事件已爆发） */
  hideEventAlert(): void {
    if (this.eventTimer) window.clearTimeout(this.eventTimer);
    this.eventTimer = 0;
    this.dom.eventbar.className = 'eventbar hidden';
    this.dom.danger.className = 'danger';
    this.dom.eventbar.style.color = '';
    this.dom.danger.style.color = '';
  }

  /** Boss 前摇强化：屏幕边缘按技能配色高频脉冲，0 秒或空类型表示收起 */
  showBossWarning(kind: string, seconds: number): void {
    if (!kind || seconds <= 0) {
      this.hideBossWarning();
      return;
    }
    this.dom.bossDanger.className = `boss-danger show ${kind}`;
    if (this.bossDangerTimer) window.clearTimeout(this.bossDangerTimer);
    this.bossDangerTimer = window.setTimeout(() => this.hideBossWarning(), seconds * 1000);
  }

  hideBossWarning(): void {
    if (this.bossDangerTimer) window.clearTimeout(this.bossDangerTimer);
    this.bossDangerTimer = 0;
    this.dom.bossDanger.className = 'boss-danger';
  }
}
