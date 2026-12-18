import Phaser from 'phaser';
import './style.css';
import BootScene from './scenes/BootScene';
import GameScene from './scenes/GameScene';
import { Ui } from './ui/ui';
import { createSpriteBook, setSpriteBook } from './ui/sprites';
import { THEME_BY_ID, loadTheme, syncDocumentTheme } from './game/theme';
import { enableHiDpi } from './game/hiDpi';

const theme = loadTheme();
syncDocumentTheme(theme);

// 触屏标记：粗指针设备（手机 / 平板）直接开；带触摸屏的二合一设备在第一次真正触摸时补开，
// 鼠标用户不会被切到触屏布局；capture 阶段早于 Phaser 的画布监听，第一下触摸就能生效
if (window.matchMedia('(pointer: coarse)').matches) {
  document.body.classList.add('touch');
} else {
  window.addEventListener('touchstart', () => document.body.classList.add('touch'), {
    once: true,
    passive: true,
    capture: true,
  });
}

const ui = new Ui();

/** 建游戏：等像素字体就绪后再跑，否则 canvas 飘字会按系统字体量算并退回兜底字形 */
const boot = (): void => {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: THEME_BY_ID[theme].bg,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: Math.max(1, window.innerWidth),
      height: Math.max(1, window.innerHeight),
      // 预览面板收起 / 标签页隐藏时父容器会瞬间变成 0×0，WebGL 帧缓冲不接受 0 尺寸，
      // 会把渲染器卡死在 Framebuffer status: Incomplete Attachment，这里把下限钳到 1×1
      min: { width: 1, height: 1 },
    },
    render: {
      antialias: true,
      pixelArt: false,
      // 优先使用独立显卡 / 高性能 GPU，避免双显卡设备落到集显
      powerPreference: 'high-performance',
    },
    scene: [BootScene, GameScene],
    callbacks: {
      postBoot: (g) => {
        g.registry.set('ui', ui);
        // 主界面直接用局内贴图当美术元素，启动时把主题贴图导出成 DOM 可用的数据 URL
        setSpriteBook(createSpriteBook(g.textures));
        // 按设备像素比渲染：iPhone 等高 DPR 屏上不再是整幅画面放大三倍采样
        enableHiDpi(g);
      },
    },
  });

  // 双保险：场景创建前注入 DOM UI 实例
  game.registry.set('ui', ui);

  // 便于自动化测试读取场景内部状态（调试用，不影响游戏逻辑）
  (window as unknown as { game: Phaser.Game }).game = game;

  // 生产环境注册 Service Worker：静态资源缓存优先，二次打开更快、可离线
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
};

if (typeof document.fonts?.load === 'function') {
  const ready = document.fonts.load('12px "Fusion Pixel"', '弹幕幸存者');
  void ready.then(boot, boot);
} else {
  boot();
}
