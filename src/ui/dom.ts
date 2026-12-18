import { TRACK_LEVELS } from '../game/constants';

/** 按 id 取 DOM，全部界面元素在启动时一次性缓存 */
export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export const fmtTime = (t: number): string =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** 金币量级较大（成就单条 3000~10000），统一千分位展示 */
export const fmtNum = (n: number): string => n.toLocaleString('zh-CN');

/** 每秒数值：过千按 k 缩写，保证 HUD 面板宽度稳定 */
export const fmtRate = (v: number): string =>
  v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v));

/** HUD 与升级卡的等级点，避免两处重复拼接 */
export const pipsHtml = (on: number, total: number): string =>
  Array.from({ length: total })
    .map((_, i) => `<i class="${i < on ? 'on' : ''}"></i>`)
    .join('');

/** 武器芯片按升级轨分组显示等级点，每轨固定 4 格 */
export const trackPipsHtml = (tracks: readonly number[]): string =>
  tracks.map((on) => `<b>${pipsHtml(on, TRACK_LEVELS)}</b>`).join('');

/** index.html 里被 UI 接管的元素引用，按域模块共用一份 */
export interface UiDom {
  overlay: HTMLElement;
  hud: HTMLElement;
  lvl: HTMLElement;
  hpfill: HTMLElement;
  hptext: HTMLElement;
  xpfill: HTMLElement;
  timer: HTMLElement;
  kills: HTMLElement;
  coins: HTMLElement;
  dpsEl: HTMLElement;
  weaponsEl: HTMLElement;
  buffsEl: HTMLElement;
  dashEl: HTMLElement;
  comboEl: HTMLElement;
  bossbar: HTMLElement;
  bossname: HTMLElement;
  bossfill: HTMLElement;
  lowhp: HTMLElement;
  banner: HTMLElement;
  bannerTitle: HTMLElement;
  bannerSub: HTMLElement;
  eventbar: HTMLElement;
  eventIcon: HTMLElement;
  eventTitle: HTMLElement;
  eventSub: HTMLElement;
  eventFill: HTMLElement;
  danger: HTMLElement;
  bossDanger: HTMLElement;
  toasts: HTMLElement;
  settingsBtn: HTMLButtonElement;
  pauseBtn: HTMLButtonElement;
  ultBtn: HTMLButtonElement;
  dashBtn: HTMLButtonElement;
  ultIco: HTMLElement;
  ultCd: HTMLElement;
  dashCd: HTMLElement;
}

export const queryDom = (): UiDom => ({
  overlay: $('overlay'),
  hud: $('hud'),
  lvl: $('lvl'),
  hpfill: $('hpfill'),
  hptext: $('hptext'),
  xpfill: $('xpfill'),
  timer: $('timer'),
  kills: $('kills'),
  coins: $('coins'),
  dpsEl: $('dps'),
  weaponsEl: $('weapons'),
  buffsEl: $('buffs'),
  dashEl: $('dash'),
  comboEl: $('combo'),
  bossbar: $('bossbar'),
  bossname: $('bossname'),
  bossfill: $('bossfill'),
  lowhp: $('lowhp'),
  banner: $('banner'),
  bannerTitle: $('banner-t'),
  bannerSub: $('banner-s'),
  eventbar: $('eventbar'),
  eventIcon: $('event-icon'),
  eventTitle: $('event-title'),
  eventSub: $('event-sub'),
  eventFill: $('event-fill'),
  danger: $('danger'),
  bossDanger: $('boss-danger'),
  toasts: $('toasts'),
  settingsBtn: $<HTMLButtonElement>('settings-btn'),
  pauseBtn: $<HTMLButtonElement>('pause-btn'),
  ultBtn: $<HTMLButtonElement>('ult-btn'),
  dashBtn: $<HTMLButtonElement>('dash-btn'),
  ultIco: $('ult-ico'),
  ultCd: $('ult-cd'),
  dashCd: $('dash-cd'),
});
