import { sfx } from '../audio/sfx';

export interface ChestRevealResult {
  /** 8% 分支：直接给一张局内属性卡 */
  upgrade: boolean;
  /** 抽中的升级卡张数，0 表示空箱 */
  cards: number;
  /** 属性卡名（upgrade 为真时有值） */
  statName: string;
}

/** 转盘旋转时长（毫秒） */
const SPIN_MS = 560;
/** 每张卡依次定格的间隔 */
const CARD_STOP_GAP = 230;
/** 全部定格后的停留时长 */
const HOLD_MS = 1100;
/** 转盘 tick 音间隔 */
const TICK_MS = 90;

/**
 * 鉴宝抽奖展示层：玩家拾取宝箱后弹出「鉴 宝」台，
 * 卡牌转盘先高速搅动，再逐张定格翻面，最后给出结果。
 * 纯展示层：不占 overlay、不暂停战斗，播完自动收起。
 */
export class ChestReveal {
  private node: HTMLElement | null = null;
  private timers: number[] = [];
  private ticker = 0;

  show(r: ChestRevealResult): void {
    const el = this.ensure();
    this.reset();

    const count = r.upgrade ? 1 : Math.max(1, r.cards);
    const tone = r.upgrade ? 'upgrade' : r.cards > 0 ? 'cards' : 'empty';
    const text = r.upgrade ? `鉴得属性卡 · ${r.statName}` : r.cards > 0 ? `鉴得 ${r.cards} 张升级卡` : '空箱，无所得';

    const cards = Array.from(
      { length: count },
      () => `<div class="reel-card">
        <div class="reel-inner">
          <div class="reel-back">鉴</div>
          <div class="reel-face">${r.upgrade ? '属' : r.cards > 0 ? '卡' : '空'}</div>
        </div>
      </div>`
    ).join('');

    el.className = `chest-reveal festive ${tone}`;
    el.innerHTML = `<div class="chest-stage">
      <div class="chest-kicker">鉴 宝</div>
      <div class="chest-reel">${cards}</div>
      <div class="chest-result">${text}</div>
    </div>`;

    // 下一帧再加上 show，保证入场与缩放过渡能生效
    this.later(() => el.classList.add('show'), 16);
    sfx.play('chestRoll');
    this.ticker = window.setInterval(() => sfx.play('chestTick'), TICK_MS);

    const list = Array.from(el.querySelectorAll<HTMLElement>('.reel-card'));
    list.forEach((card, i) => {
      this.later(
        () => {
          card.classList.add('settle');
          sfx.play('chestStop');
          // 最后一张定格时收掉转盘 tick
          if (i === list.length - 1) window.clearInterval(this.ticker);
        },
        SPIN_MS + i * CARD_STOP_GAP
      );
    });

    const settled = SPIN_MS + (list.length - 1) * CARD_STOP_GAP;
    this.later(() => el.classList.add('done'), settled);
    this.later(() => {
      if (r.cards >= 2 || r.upgrade) sfx.play('chestRare');
      else if (r.cards === 1) sfx.play('chestWin');
      else sfx.play('chestFail');
    }, settled + 100);
    this.later(() => {
      el.className = 'chest-reveal';
    }, settled + HOLD_MS);
  }

  /** 清掉上一次播放的计时器，避免连续开箱时动画与音效叠在一起 */
  private reset(): void {
    this.timers.forEach((t) => window.clearTimeout(t));
    this.timers = [];
    window.clearInterval(this.ticker);
    this.ticker = 0;
  }

  private later(fn: () => void, ms: number): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private ensure(): HTMLElement {
    if (!this.node) {
      const el = document.createElement('div');
      el.className = 'chest-reveal';
      document.body.appendChild(el);
      this.node = el;
    }
    return this.node;
  }
}
