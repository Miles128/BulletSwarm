import Phaser from 'phaser';
import type { PlayerInput } from '../game/player';
import type { RunState } from '../game/runState';
import { sfx } from '../audio/sfx';

/** 触屏短按也走的最小步长时间（毫秒），避免轻点点不出位移 */
const TOUCH_TAP_STEP_MS = 120;
/** 摇杆死区（像素）：按下点这一圈内视为静止，手指微抖不会让角色乱飘 */
const TOUCH_DEAD_ZONE = 12;
/** 拖动多远算满速（像素）：死区到这里的距离线性映射成 0~1 的移速 */
const TOUCH_FULL_DRAG = 48;

/** 摇杆死区（占满行程的比例）：低于该值视为没推，避免手指轻放就漂移 */
const STICK_DEAD_ZONE = 0.18;
/** 摇杆头的最大行程占圆盘半径的比例，留一点边距 */
const STICK_TRAVEL = 0.6;
/** 摇杆按住期间占用的 touchPointer 占位值：让「点屏移动」忽略之后按下的手指 */
const STICK_POINTER = -2;

/** 当前绑定过摇杆的输入宿主，供 clearTouch / resetStick 复位同一份方向状态 */
let stickHost: InputHost | null = null;

/**
 * 输入模块所需场景状态：键盘 / 触屏字段与暂停开关。
 * 场景以自身实例满足该接口，输入代码不直接持有其他游戏系统。
 */
export interface InputHost {
  readonly hostScene: Phaser.Scene;
  readonly run: RunState;
  readonly player: { x: number; y: number };
  /** 触屏移动方向（-1 ~ 1）：屏幕摇杆的方向与幅度，松手归零 */
  readonly touch: { x: number; y: number; until: number };
  /** 摇杆原点（屏幕坐标）：按下点，拖动相对它换算方向与幅度 */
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

  // 触屏摇杆：按下点即摇杆原点，拖动超过死区才产生方向，拖得越远走得越快
  const isTouchMode = (): boolean => document.body.classList.contains('touch');
  host.hostScene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
    sfx.unlock();
    if (!isTouchMode()) return;
    // 已有一根手指在控制方向时忽略后来者，避免方向被第二根手指抢走
    if (host.touchPointer !== -1) return;
    host.touchPointer = p.id;
    host.touchDownAt = host.hostScene.time.now;
    host.touch.until = 0;
    host.touchOrigin.x = p.x;
    host.touchOrigin.y = p.y;
    // 按下瞬间先站住：方向要等真正拖动才给，避免点哪跑哪
    host.touch.x = 0;
    host.touch.y = 0;
  });
  host.hostScene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
    if (p.id !== host.touchPointer || !p.isDown) return;
    aimByDrag(host, p);
  });
  host.hostScene.input.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (p.id === host.touchPointer) releaseTouch(host, p);
  });
  // 手指滑出画布后再抬起，同样要停下
  host.hostScene.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => {
    if (p.id === host.touchPointer) releaseTouch(host, p);
  });

  // 触屏专属：左下角虚拟摇杆与「点屏 / 拖屏移动」共用同一个方向向量，摇杆优先
  if (isTouchMode()) {
    const unbindStick = bindTouchStick(host);
    host.hostScene.events.once(Phaser.Scenes.Events.SHUTDOWN, unbindStick);
  }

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
  });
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

/** 松手：轻点补一小步，拖动过则立刻停下 */
export function releaseTouch(host: InputHost, p: Phaser.Input.Pointer): void {
  if (host.touchPointer === -1) return;
  host.touchPointer = -1;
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
  // 摇杆和点屏移动共用同一份方向状态，一起复位，摇杆头才不会停在偏移位置
  resetStick();
}

/** 摇杆复位：松手、暂停、复活等任何中断都调用，方向与摇杆头一起归零 */
export function resetStick(): void {
  const knob = document.getElementById('js-knob');
  if (knob) knob.style.transform = 'translate(0px, 0px)';
  if (!stickHost) return;
  stickHost.touch.x = 0;
  stickHost.touch.y = 0;
  stickHost.touch.until = 0;
  if (stickHost.touchPointer === STICK_POINTER) stickHost.touchPointer = -1;
}

/**
 * 左下角虚拟摇杆：圆盘位置固定，按下即进入拖动状态，摇杆头跟随手指。
 * 方向按「圆心 → 摇杆头」解算后写入 touch 向量（只给方向，速度仍走原有移动逻辑），
 * 手指移到圆盘外时钳到满行程，方向依旧有效。返回解绑函数供场景关停时调用。
 */
export function bindTouchStick(host: InputHost): () => void {
  const pad = document.getElementById('joystick');
  const knob = document.getElementById('js-knob');
  if (!pad || !knob) return () => undefined;
  stickHost = host;
  let active = -1;

  const apply = (clientX: number, clientY: number): void => {
    const r = pad.getBoundingClientRect();
    const max = (r.width / 2) * STICK_TRAVEL;
    let dx = clientX - (r.left + r.width / 2);
    let dy = clientY - (r.top + r.height / 2);
    const dist = Math.hypot(dx, dy);
    if (dist > max) {
      dx = (dx / dist) * max;
      dy = (dy / dist) * max;
    }
    knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    if (dist / max < STICK_DEAD_ZONE) {
      host.touch.x = 0;
      host.touch.y = 0;
      return;
    }
    const len = Math.hypot(dx, dy) || 1;
    host.touch.x = dx / len;
    host.touch.y = dy / len;
    host.touch.until = 0;
  };

  const onDown = (e: PointerEvent): void => {
    // 只认第一根按在圆盘上的手指，后按的忽略
    if (active !== -1) return;
    active = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    sfx.unlock();
    host.touchPointer = STICK_POINTER;
    host.touchDownAt = host.hostScene.time.now;
    apply(e.clientX, e.clientY);
    e.preventDefault();
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerId !== active) return;
    // 暂停 / 复活清过方向后，摇杆继续拖动要重新拿回控制权
    if (host.touchPointer !== STICK_POINTER) host.touchPointer = STICK_POINTER;
    apply(e.clientX, e.clientY);
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId !== active) return;
    active = -1;
    if (pad.hasPointerCapture(e.pointerId)) pad.releasePointerCapture(e.pointerId);
    resetStick();
  };

  pad.addEventListener('pointerdown', onDown);
  pad.addEventListener('pointermove', onMove);
  pad.addEventListener('pointerup', onUp);
  pad.addEventListener('pointercancel', onUp);
  return () => {
    pad.removeEventListener('pointerdown', onDown);
    pad.removeEventListener('pointermove', onMove);
    pad.removeEventListener('pointerup', onUp);
    pad.removeEventListener('pointercancel', onUp);
    resetStick();
    stickHost = null;
  };
}
