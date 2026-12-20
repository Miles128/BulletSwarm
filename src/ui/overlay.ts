/** 覆盖层：面板显示 / 清空，并回收数字键监听 */
export class Overlay {
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(readonly element: HTMLElement) {}

  show(): void {
    this.element.classList.add('show');
  }

  hide(): void {
    this.element.classList.remove('show', 'fade-out');
    this.element.innerHTML = '';
    this.clearKeys();
  }

  clearKeys(): void {
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
  }

  /** 绑定数字键监听：同一时刻只保留一个，重复绑定先撤旧的 */
  bindKeys(handler: (e: KeyboardEvent) => void): void {
    this.clearKeys();
    this.keyHandler = handler;
    window.addEventListener('keydown', handler);
  }
}
