import { describe, expect, it } from 'vitest';
import {
  DEGRADE_STRIKES,
  FPS_FLOOR,
  MAX_PIXEL_RATIO,
  MIN_PIXEL_RATIO,
  backingSize,
  degradePixelRatio,
  targetPixelRatio,
} from './hiDpi';

describe('targetPixelRatio', () => {
  it('低于 1 或非法值按 1 处理', () => {
    expect(targetPixelRatio(0)).toBe(1);
    expect(targetPixelRatio(-2)).toBe(1);
    expect(targetPixelRatio(Number.NaN)).toBe(1);
    expect(targetPixelRatio(0.75)).toBe(1);
  });

  it('普通屏保持 1，DPR 3 的机型按原生像素渲染', () => {
    expect(targetPixelRatio(1)).toBe(1);
    expect(targetPixelRatio(1.5)).toBe(1.5);
    expect(targetPixelRatio(2)).toBe(2);
    expect(targetPixelRatio(3)).toBe(3);
    expect(targetPixelRatio(MAX_PIXEL_RATIO)).toBe(MAX_PIXEL_RATIO);
  });

  it('超过上限的像素比封到上限', () => {
    expect(MAX_PIXEL_RATIO).toBe(3);
    expect(targetPixelRatio(4)).toBe(MAX_PIXEL_RATIO);
  });
});

describe('backingSize', () => {
  it('按像素比放大并取整', () => {
    expect(backingSize(393, 852, 2)).toEqual({ width: 786, height: 1704 });
    expect(backingSize(390, 844, 3)).toEqual({ width: 1170, height: 2532 });
    expect(backingSize(390.5, 844.2, 3)).toEqual({ width: 1172, height: 2533 });
  });

  it('0 尺寸钳到 1，避免 WebGL 帧缓冲失效', () => {
    expect(backingSize(0, 0, 2)).toEqual({ width: 1, height: 1 });
    expect(backingSize(0.4, 0.4, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe('degradePixelRatio', () => {
  it('帧率正常或还没采到有效值时不动', () => {
    expect(degradePixelRatio(3, 60)).toBe(3);
    expect(degradePixelRatio(2, FPS_FLOOR)).toBe(2);
    expect(degradePixelRatio(3, 0)).toBe(3);
    expect(degradePixelRatio(3, Number.NaN)).toBe(3);
  });

  it('低帧按步长逐档下调，最低停在下限', () => {
    expect(degradePixelRatio(3, 30)).toBe(2.5);
    expect(degradePixelRatio(2, 20)).toBe(1.5);
    expect(degradePixelRatio(MIN_PIXEL_RATIO, 20)).toBe(MIN_PIXEL_RATIO);
    expect(degradePixelRatio(1, 20)).toBe(1);
  });

  it('降档阈值是连续采样，单次抖动不足以触发', () => {
    expect(DEGRADE_STRIKES).toBeGreaterThan(1);
    expect(FPS_FLOOR).toBeLessThan(60);
  });
});
