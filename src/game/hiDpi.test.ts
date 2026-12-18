import { describe, expect, it } from 'vitest';
import { MAX_PIXEL_RATIO, backingSize, targetPixelRatio } from './hiDpi';

describe('targetPixelRatio', () => {
  it('低于 1 或非法值按 1 处理', () => {
    expect(targetPixelRatio(0)).toBe(1);
    expect(targetPixelRatio(-2)).toBe(1);
    expect(targetPixelRatio(Number.NaN)).toBe(1);
    expect(targetPixelRatio(0.75)).toBe(1);
  });

  it('普通屏保持 1，高 DPR 机型封顶到 2', () => {
    expect(targetPixelRatio(1)).toBe(1);
    expect(targetPixelRatio(1.5)).toBe(1.5);
    expect(targetPixelRatio(2)).toBe(2);
    expect(targetPixelRatio(3)).toBe(MAX_PIXEL_RATIO);
    expect(targetPixelRatio(MAX_PIXEL_RATIO)).toBe(MAX_PIXEL_RATIO);
  });

  it('像素比上限固定为 2，避免 3x 物理像素拖垮帧率', () => {
    expect(MAX_PIXEL_RATIO).toBe(2);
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
