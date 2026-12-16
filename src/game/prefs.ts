/**
 * 本地偏好：画面缩放（主相机 zoom）。
 * 只影响渲染比例，不参与任何局内数值；与主题 / 音效一样持久化到 localStorage。
 */
import { VIEW_ZOOM } from './constants';

const ZOOM_KEY = 'bulletswarm.view.zoom';
export const VIEW_ZOOM_MIN = 0.6;
export const VIEW_ZOOM_MAX = 1.2;
export const VIEW_ZOOM_STEP = 0.05;

/** 吸附到 0.05 档并钳进允许区间，避免滑条给出 0.8333 之类的碎值 */
export function clampViewZoom(v: number): number {
  if (!Number.isFinite(v)) return VIEW_ZOOM;
  const snapped = Math.round(v / VIEW_ZOOM_STEP) * VIEW_ZOOM_STEP;
  return Math.min(VIEW_ZOOM_MAX, Math.max(VIEW_ZOOM_MIN, snapped));
}

export function loadViewZoom(): number {
  try {
    const raw = Number(localStorage.getItem(ZOOM_KEY));
    return raw > 0 ? clampViewZoom(raw) : VIEW_ZOOM;
  } catch {
    return VIEW_ZOOM;
  }
}

export function saveViewZoom(v: number): void {
  try {
    localStorage.setItem(ZOOM_KEY, String(clampViewZoom(v)));
  } catch {
    // 隐私模式下静默降级
  }
}
