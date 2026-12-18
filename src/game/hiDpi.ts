/**
 * 高 DPR 画布适配。
 *
 * Phaser 3.90 的 RESIZE 模式总是把 canvas 后备缓冲设成 CSS 像素：
 * 在 iPhone（DPR = 3）上整幅画面会被浏览器再放大一倍多采样，看起来发糊。
 * 这里在每次 ScaleManager 完成尺寸刷新后，把后备缓冲放大到「CSS 尺寸 × 像素比」，
 * 再用 CSS 锁回原始显示尺寸。相机矩阵仍按 CSS 尺寸计算，
 * 所以世界坐标、判定尺寸、输入映射都与原来完全一致，只是每 CSS 像素有更多物理像素。
 */
import type Phaser from 'phaser';

/**
 * 像素比上限 3：iPhone 这类 DPR 3 的机型直接按物理像素 1:1 渲染，
 * 后备缓冲不再被合成器二次放大，线条与光效的锐度提升最明显。
 */
export const MAX_PIXEL_RATIO = 3;

/** 帧率兜底阈值：每秒采样低于该帧数就认为当前像素比撑不住 */
export const FPS_FLOOR = 48;

/** 每次降档步长 */
export const RATIO_DOWNSTEP = 0.5;

/** 自动降档下限：低于 1.5 就和普通分辨率没区别，不必再降 */
export const MIN_PIXEL_RATIO = 1.5;

/** 连续多少次低帧采样才真正降档，避开启动 / 切场景 / 事件轰炸造成的瞬时卡顿 */
export const DEGRADE_STRIKES = 3;

/** 实际生效的渲染像素比：非法值 / 低于 1 一律按 1 处理 */
export function targetPixelRatio(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 1) return 1;
  return Math.min(raw, MAX_PIXEL_RATIO);
}

/** 后备缓冲尺寸：按像素比放大后取整，最小 1×1（0 尺寸会让 WebGL 帧缓冲失效） */
export function backingSize(
  cssWidth: number,
  cssHeight: number,
  ratio: number
): { width: number; height: number } {
  return {
    width: Math.max(1, Math.round(cssWidth * ratio)),
    height: Math.max(1, Math.round(cssHeight * ratio)),
  };
}

/** 当前设备的渲染像素比，供画布内文字纹理对齐（DOM 不走这里） */
export function renderPixelRatio(): number {
  return targetPixelRatio(typeof window === 'undefined' ? 1 : window.devicePixelRatio);
}

/**
 * 帧率兜底：低帧时把像素比按步长下调一档，到下限为止；
 * 帧率正常（或还没采到有效值）时原样返回。
 */
export function degradePixelRatio(current: number, fps: number): number {
  if (!Number.isFinite(fps) || fps <= 0 || fps >= FPS_FLOOR) return current;
  if (current <= MIN_PIXEL_RATIO) return current;
  return Math.max(MIN_PIXEL_RATIO, current - RATIO_DOWNSTEP);
}

/** 让画布按设备像素比渲染；每次尺寸变化后重新覆盖一次后备缓冲 */
export function enableHiDpi(game: Phaser.Game): void {
  const canvas = game.canvas;
  const renderer = game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;

  // Canvas 渲染器没有投影矩阵体系，直接跳过，保持原有行为
  if (!renderer.gl) return;

  let ratio = renderPixelRatio();

  // 相机裁剪框由 preRenderCamera 用「相机 CSS 矩形 + 画布物理高度」拼出来：
  // 缓冲放大后裁剪框会缩成左上角一小块（画面只剩四分之一），
  // 这里把相机矩形按同一比例放大再交给原逻辑，裁剪范围才和物理缓冲对齐。
  const preRenderCamera = renderer.preRenderCamera.bind(renderer);
  renderer.preRenderCamera = (camera: Phaser.Cameras.Scene2D.Camera): void => {
    if (ratio === 1) {
      preRenderCamera(camera);
      return;
    }
    const { x, y, width, height } = camera;
    camera.x = x * ratio;
    camera.y = y * ratio;
    camera.width = width * ratio;
    camera.height = height * ratio;
    preRenderCamera(camera);
    camera.x = x;
    camera.y = y;
    camera.width = width;
    camera.height = height;
  };

  const apply = (): void => {
    const cssWidth = Math.max(1, Math.round(game.scale.width));
    const cssHeight = Math.max(1, Math.round(game.scale.height));
    const { width, height } = backingSize(cssWidth, cssHeight, ratio);

    // RESIZE 模式不管 style，覆盖缓冲后必须显式锁住显示尺寸，否则画布会按物理像素铺开
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    // resize 会刷新 viewport / scissor 并把投影矩阵改成物理尺寸；
    // 相机矩阵输出的是 CSS 像素坐标，所以投影必须按 CSS 尺寸还原，否则整幅画面会缩小。
    // 这里每次都重新执行：Phaser 自己的 onResize 会在同一事件里先按 CSS 尺寸重置一次。
    renderer.resize(width, height);
    renderer.setProjectionMatrix(cssWidth, cssHeight);
  };

  // ScaleManager 的 resize 事件里，渲染器先按 CSS 尺寸重置一次，这里再覆盖成物理尺寸。
  // 自动降档后的值作为上限保留：缩窗 / 转屏不再把像素比拉回去。
  game.scale.on('resize', () => {
    ratio = Math.min(ratio, renderPixelRatio());
    apply();
  });
  // iOS 切后台回来可能丢失 WebGL 上下文，恢复后 Phaser 会按 CSS 尺寸重建，需要再覆盖一次
  renderer.on('restorewebgl', apply);
  apply();

  // 帧率兜底：低端机扛不住原生像素时逐档下调，牺牲一点清晰度保住弹幕帧率。
  // 前两秒跳过，避开启动与主题贴图生成造成的瞬时低帧。
  let warmup = 2;
  let strikes = 0;
  const timer = window.setInterval(() => {
    if (warmup > 0) {
      warmup -= 1;
      return;
    }
    // 切后台时 rAF 停摆，actualFps 会失真，采样直接作废
    if (document.visibilityState !== 'visible') {
      strikes = 0;
      return;
    }
    const next = degradePixelRatio(ratio, game.loop.actualFps);
    if (next === ratio) {
      strikes = 0;
      return;
    }
    strikes += 1;
    if (strikes < DEGRADE_STRIKES) return;
    strikes = 0;
    ratio = next;
    apply();
  }, 1000);
  game.events.once('destroy', () => window.clearInterval(timer));
}
