import Phaser from 'phaser';
import './style.css';
import BootScene from './scenes/BootScene';
import GameScene from './scenes/GameScene';
import { Ui } from './ui/ui';
import { THEME_BY_ID, loadTheme, syncDocumentTheme } from './game/theme';

const theme = loadTheme();
syncDocumentTheme(theme);

const ui = new Ui();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: THEME_BY_ID[theme].bg,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  render: {
    antialias: true,
    pixelArt: false,
  },
  scene: [BootScene, GameScene],
  callbacks: {
    postBoot: (g) => {
      g.registry.set('ui', ui);
    },
  },
});

// 双保险：场景创建前注入 DOM UI 实例
game.registry.set('ui', ui);

// 便于自动化测试读取场景内部状态（调试用，不影响游戏逻辑）
(window as unknown as { game: Phaser.Game }).game = game;
