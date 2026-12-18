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
 * 像素比上限 2：iPhone DPR 3 全开是 9 倍像素，封到 2 既明显变清晰又能稳住弹幕帧率。
 * 注意：运行时不再动态修改后备缓冲尺寸——iOS Safari 上运行中重设 canvas 物理尺寸
 * 会造成画面与触控坐标错位，像素比只在启动 / 尺寸刷新时按这个上限固定下来。
 */
export const MAX_PIXEL_RATIO = 2;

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
}
