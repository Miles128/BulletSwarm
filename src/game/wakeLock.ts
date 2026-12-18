/** 屏幕常亮 API 的最小类型：部分 TS lib 版本没有内置 WakeLock 声明 */
interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener: (type: 'release', cb: () => void) => void;
}

interface WakeLockApi {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>;
}

let sentinel: WakeLockSentinelLike | null = null;
/** 玩家是否希望保持常亮：由局内生命周期（开局 / 暂停 / 结算）驱动 */
let wanted = false;

function api(): WakeLockApi | null {
  const nav = navigator as unknown as { wakeLock?: WakeLockApi };
  return nav.wakeLock ?? null;
}

async function acquire(): Promise<void> {
  // 后台标签页不允许持有常亮，等回到前台再补申请
  if (!wanted || sentinel || document.hidden) return;
  const lock = api();
  if (!lock) return;
  try {
    const next = await lock.request('screen');
    sentinel = next;
    // 系统在省电模式 / 切后台时会主动撤销，清掉引用方便下次重新申请
    next.addEventListener('release', () => {
      if (sentinel === next) sentinel = null;
    });
  } catch {
    // 用户拒绝、浏览器不支持或页面不可见：静默跳过，不影响对局
    sentinel = null;
  }
}

/**
 * 屏幕常亮：手机上一局动辄十分钟，系统自动锁屏会直接打断游戏。
 * 不支持的浏览器（iOS 16.3 以前等）静默跳过；暂停、结算或回到开始页时释放。
 */
export function keepAwake(on: boolean): void {
  wanted = on;
  if (on) {
    void acquire();
    return;
  }
  const current = sentinel;
  sentinel = null;
  if (current) void current.release().catch(() => undefined);
}

// 切到后台会被浏览器自动释放，回到前台时按当前意愿补回来
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void acquire();
});
