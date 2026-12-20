import Phaser from 'phaser';
import type { PlayerInput } from '../game/player';
import type { RunState } from '../game/runState';
import { sfx } from '../audio/sfx';

/** 触屏短按也走的最小步长时间（毫秒），避免轻点点不出位移 */
const TOUCH_TAP_STEP_MS = 120;
/** 摇杆死区（像素）：按下点这一圈内视为静止，手指微抖不会让角色乱飘 */
const TOUCH_DEAD_ZONE = 10;
/** 拖动多远算满速（像素）：死区到这里的距离线性映射成 0~1 的移速 */
const TOUCH_FULL_DRAG = 34;

/** 摇杆头的最大行程占圆盘半径的比例，留一点边距 */
const STICK_TRAVEL = 0.6;
/** 圆盘默认直径（像素）：与 style.css 中 .joystick 的宽度保持一致 */
const STICK_FALLBACK_SIZE = 112;

/** 空白处按下才起摇杆；HUD 信息块 / 按钮 / 面板都算已有 UI，不在这里生摇杆 */
const UI_BLOCK_SELECTOR = [
  '#overlay.show',
  '#settings:not(.hidden)',
  '#hud button',
  '#hud .hud-tl',
  '#hud .hud-tr',
  '#hud .hud-bl',
  '#hud .hud-bc',
  '#hud .bossbar:not(.hidden)',
  '#hud .eventbar:not(.hidden)',
  '#hud .combo.show',
  '#hud .toast',
  '#hud .banner.show',
].join(',');

/**
 * 输入模块所需场景状态：键盘 / 触屏字段与暂停开关。
 * 场景以自身实例满足该接口，输入代码不直接持有其他游戏系统。
 */
export interface InputHost {
  readonly hostScene: Phaser.Scene;
  readonly run: RunState;
  readonly player: { x: number; y: number };
  /** 触屏移动方向（-1 ~ 1）：浮动摇杆的方向与幅度，松手归零 */
  readonly touch: { x: number; y: number; until: number };
  /** 摇杆圆盘圆心（画布坐标）：手指落点，拖动相对它换算方向与幅度 */
  readonly touchOrigin: { x: number; y: number };
  /** 当前控制移动方向的手指 id，-1 表示没有 */
  touchPointer: number;
  /** 本次按下的时间戳，用于短按补一小步 */
  touchDownAt: number;
  cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  wasd: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  keySpace: Phaser.Input.Keyboard.Key;
  keyShift: Phaser.Input.Keyboard.Key;
  keyM: Phaser.Input.Keyboard.Key;
  keyT: Phaser.Input.Keyboard.Key;
  keyR: Phaser.Input.Keyboard.Key;
  pauseGame(): void;
  resumeGame(): void;
}

/** 把输入状态打包给 PlayerController：每次现取，避免持有过期按键引用 */
export function playerInput(host: InputHost): PlayerInput {
  return {
    cursors: host.cursors,
    wasd: host.wasd,
    space: host.keySpace,
    shift: host.keyShift,
    mute: host.keyM,
    theme: host.keyT,
    ult: host.keyR,
    touch: host.touch,
  };
}

/** 键盘、触屏方向、暂停键与切后台自动暂停的统一注册 */
export function setupInput(host: InputHost): void {
  const kb = host.hostScene.input.keyboard!;
  host.cursors = kb.createCursorKeys();
  host.wasd = kb.addKeys('W,A,S,D') as Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  host.keySpace = kb.addKey('SPACE');
  host.keyShift = kb.addKey('SHIFT');
  host.keyM = kb.addKey('M');
  host.keyT = kb.addKey('T');
  host.keyR = kb.addKey('R');

  // 触屏浮动摇杆：空白处按下即在落点出现圆盘，拖动越远越快，松手隐藏
  const isTouchMode = (): boolean => document.body.classList.contains('touch');
  host.hostScene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
    sfx.unlock();
    if (!isTouchMode()) return;
    // 已有一根手指在控制方向时忽略后来者，避免方向被第二根手指抢走
    if (host.touchPointer !== -1) return;
    // 手指落在已有 HUD / 按钮 / 面板上时交给界面本身，不起摇杆
    if (isUiPoint(host, p)) return;
    host.touchPointer = p.id;
    host.touchDownAt = host.hostScene.time.now;
    host.touch.until = 0;
    // 按下瞬间先站住：方向要等真正拖动才给，避免点哪跑哪
    host.touch.x = 0;
    host.touch.y = 0;
    showStick(host, p.x, p.y);
  });
  host.hostScene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
    if (p.id !== host.touchPointer || !p.isDown) return;
    aimByDrag(host, p);
    dragStick(host, p);
  });
  host.hostScene.input.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (p.id === host.touchPointer) releaseTouch(host, p);
  });
  // 手指滑出画布后再抬起，同样要停下
  host.hostScene.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => {
    if (p.id === host.touchPointer) releaseTouch(host, p);
  });

  // 暂停键走 window 监听：场景被 pause 后 Phaser 键盘输入不再更新，DOM 事件仍可用
  const onPauseKey = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    if (e.key !== 'Escape' && e.key !== 'p' && e.key !== 'P') return;
    if (host.run.paused) host.resumeGame();
    else host.pauseGame();
  };
  // 切到后台自动暂停：否则回到前台时单帧 dt 过大，玩家会瞬移甚至直接阵亡
  const onVisibilityChange = (): void => {
    if (document.hidden) host.pauseGame();
  };
  window.addEventListener('keydown', onPauseKey);
  document.addEventListener('visibilitychange', onVisibilityChange);
  host.hostScene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    window.removeEventListener('keydown', onPauseKey);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    resetStick();
  });
}

/** 把 Phaser 指针坐标换算成视口坐标（画布不一定贴齐视口左上角） */
function clientPoint(host: InputHost, p: Phaser.Input.Pointer): { x: number; y: number } {
  const rect = host.hostScene.game.canvas.getBoundingClientRect();
  return { x: rect.left + p.x, y: rect.top + p.y };
}

/** 该触点是否落在现有 UI / 按钮上：是则不生成摇杆 */
function isUiPoint(host: InputHost, p: Phaser.Input.Pointer): boolean {
  const pt = clientPoint(host, p);
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(UI_BLOCK_SELECTOR));
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (pt.x >= rect.left && pt.x <= rect.right && pt.y >= rect.top && pt.y <= rect.bottom) {
      return true;
    }
  }
  return false;
}

/** 浮动摇杆：圆盘圆心就是手指落点，摇杆头初始回中 */
function showStick(host: InputHost, x: number, y: number): void {
  host.touchOrigin.x = x;
  host.touchOrigin.y = y;
  const pad = document.getElementById('joystick');
  const knob = document.getElementById('js-knob');
  if (!pad || !knob) return;
  pad.classList.add('on');
  pad.style.left = `${x.toFixed(1)}px`;
  pad.style.top = `${y.toFixed(1)}px`;
  knob.style.transform = 'translate(0px, 0px)';
}

/** 摇杆头跟随手指，超出圆盘最大行程时钳在边缘（方向仍有效） */
function dragStick(host: InputHost, p: Phaser.Input.Pointer): void {
  const pad = document.getElementById('joystick');
  const knob = document.getElementById('js-knob');
  if (!pad || !knob) return;
  const size = pad.offsetWidth || STICK_FALLBACK_SIZE;
  const max = (size / 2) * STICK_TRAVEL;
  let dx = p.x - host.touchOrigin.x;
  let dy = p.y - host.touchOrigin.y;
  const dist = Math.hypot(dx, dy);
  if (dist > max) {
    dx = (dx / dist) * max;
    dy = (dy / dist) * max;
  }
  knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
}

/** 摇杆：方向取拖动方向，幅度取拖动距离，死区外线性映射到满速 */
export function aimByDrag(host: InputHost, p: Phaser.Input.Pointer): void {
  const dx = p.x - host.touchOrigin.x;
  const dy = p.y - host.touchOrigin.y;
  const dist = Math.hypot(dx, dy);
  if (dist < TOUCH_DEAD_ZONE) {
    host.touch.x = 0;
    host.touch.y = 0;
    return;
  }
  const mag = Math.min(1, (dist - TOUCH_DEAD_ZONE) / (TOUCH_FULL_DRAG - TOUCH_DEAD_ZONE));
  host.touch.x = (dx / dist) * mag;
  host.touch.y = (dy / dist) * mag;
}

/** 轻点补步：把屏幕点换算成「玩家 → 手指」的方向，只在没有拖动时使用 */
export function aimByPointer(host: InputHost, p: Phaser.Input.Pointer): void {
  const world = host.hostScene.cameras.main.getWorldPoint(p.x, p.y);
  const dx = world.x - host.player.x;
  const dy = world.y - host.player.y;
  const len = Math.hypot(dx, dy);
  // 点在角色身上视为原地不动，避免贴脸点击时方向乱抖
  if (len < 10) {
    host.touch.x = 0;
    host.touch.y = 0;
    return;
  }
  host.touch.x = dx / len;
  host.touch.y = dy / len;
}

/** 松手：轻点补一小步，拖动过则立刻停下；圆盘立刻隐藏 */
export function releaseTouch(host: InputHost, p: Phaser.Input.Pointer): void {
  if (host.touchPointer === -1) return;
  host.touchPointer = -1;
  resetStick();
  const rest = TOUCH_TAP_STEP_MS - (host.hostScene.time.now - host.touchDownAt);
  const idle = host.touch.x === 0 && host.touch.y === 0;
  // 没拖出死区的轻点：按点到玩家的方向补一小步，原地微调依然好使
  if (rest > 0 && idle) {
    aimByPointer(host, p);
    if (host.touch.x === 0 && host.touch.y === 0) {
      clearTouch(host);
      return;
    }
    host.touch.until = host.hostScene.time.now + rest;
    return;
  }
  if (rest > 0) {
    host.touch.until = host.hostScene.time.now + rest;
    return;
  }
  clearTouch(host);
}

/** 清空触屏移动方向：暂停、复活、结算面板打开时调用 */
export function clearTouch(host: InputHost): void {
  host.touchPointer = -1;
  host.touch.x = 0;
  host.touch.y = 0;
  host.touch.until = 0;
  resetStick();
}

/** 摇杆复位：隐藏圆盘并把摇杆头回中，松手、暂停、复活等任何中断都调用 */
export function resetStick(): void {
  const pad = document.getElementById('joystick');
  const knob = document.getElementById('js-knob');
  if (knob) knob.style.transform = 'translate(0px, 0px)';
  if (pad) pad.classList.remove('on');
}
