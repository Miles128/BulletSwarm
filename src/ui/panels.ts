import type { UpgradeOption } from '../game/types';
import type { BalanceAdvice, WeaponDps } from '../game/balance';
import { threatLevel } from '../game/rules';
import { REVIVE_COST_RATIO } from '../game/constants';
import type { ThreatUnlockGroup } from '../game/threatUnlocks';
import { sfx } from '../audio/sfx';
import { balanceAdviceHtml, bindWeaponSort, killRateHtml, weaponDamageHtml } from './analysis';
import { fmtTime, pipsHtml } from './dom';
import type { Overlay } from './overlay';

/** 候选卡类别中文名：武器升级卡固定用此名，其余与卡池定义一致 */
const CARD_TAGS: Record<string, string> = {
  weapon: '武器升级卡',
  new: '新武器',
  stat: '属性',
  leech: '成长',
  heal: '补给',
  curse: '诅咒',
  rare: '稀有',
};

export interface RerollContext {
  coins: number;
  /** 本次重抽的金币价格（随等级上涨） */
  cost: number;
  onReroll: () => { options: UpgradeOption[]; coins: number; cost: number } | null;
}

/** 结算页数据：整局战绩、武器 / 清怪曲线与威胁结转 */
export interface GameOverSummary {
  time: number;
  kills: number;
  coins: number;
  level: number;
  maxCombo: number;
  bossKills: number;
  victory: boolean;
  /** 是否已通关首领战（之后继续挑战阵亡仍视为通关） */
  cleared: boolean;
  /** 玩家主动结算而非阵亡 */
  settled: boolean;
  weapons: WeaponDps[];
  /** 每分钟击杀数 */
  killRate: number;
  /** 每分钟击杀分段 */
  killTimeline: number[];
  advices: BalanceAdvice[];
  /** 本地已记录的局数 */
  recorded: number;
  /** 历史平均清怪速率 */
  avgKillRate: number;
  /** 本局剩余金币结转进钱包的数额 */
  carry: number;
  wallet: number;
  /** 本局获得的威胁点数（按本局原始经验折算） */
  threatGain: number;
  /** 结算后的累计原始经验（用于换算威胁等级） */
  threatXp: number;
  /** 结算前的威胁等级：用于展示本次提升了多少级 */
  threatLevelFrom: number;
}

/** 威胁升级弹窗数据：升级前后等级与每一级新解锁的内容 */
export interface ThreatUpSummary {
  from: number;
  to: number;
  groups: ThreatUnlockGroup[];
}

/** 局内覆盖层：升级四选一、暂停、结算询问、复活与最终结算 */
export class Panels {
  /** 自动抽卡轮盘动画的定时器：面板被强行关闭 / 切面板时必须取消 */
  private autoTimer: number | null = null;

  constructor(private readonly overlay: Overlay) {}

  cancelAuto(): void {
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
  }

  showLevelUp(
    options: UpgradeOption[],
    onPick: (opt: UpgradeOption) => void,
    reroll?: RerollContext,
    title = '升级！'
  ): void {
    this.cancelAuto();
    this.overlay.element.classList.remove('fade-out');
    this.overlay.element.classList.add('show');
    this.overlay.clearKeys();

    const pick = (opt: UpgradeOption | undefined): void => {
      if (!opt) return;
      this.overlay.clearKeys();
      sfx.play('click');
      onPick(opt);
    };

    const doReroll = (): void => {
      if (!reroll || reroll.coins < reroll.cost) return;
      const res = reroll.onReroll();
      if (!res) return;
      sfx.play('coin');
      render(res.options, res.coins, res.cost);
    };

    const render = (opts: UpgradeOption[], coins: number, cost: number): void => {
      this.overlay.clearKeys();
      const afford = !!reroll && coins >= cost;
      // 触屏没有 R 键，按钮文案不带快捷键后缀
      const touch = document.body.classList.contains('touch');
      const rerollLabel = `刷新选项 · ${cost} 金币${touch ? '' : '（R）'}`;
      // 升级面板单独加类：标题弹入动画只在这种「等级提升」的场合播放
      const isLevelUp = title.startsWith('升级');
      // 候选超过 4 张时加宽面板；超过 5 张改用自适应列宽，避免卡片被挤成一字一行
      const panelCls = opts.length > 5 ? ' wider' : opts.length > 4 ? ' wide' : '';
      const cardsCls = opts.length > 5 ? ' many' : opts.length > 4 ? ' five' : '';
      this.overlay.element.innerHTML = `
        <div class="panel${panelCls}${isLevelUp ? ' levelup' : ''}">
          <h2>${title}</h2>
          <p class="sub">选择一项强化${reroll ? ` · 金币 <b class="wallet">${coins}</b>` : ''}</p>
          <div class="cards${cardsCls}">
            ${opts
              .map(
                (o, i) => `
              <button class="card ${o.kind === 'new' ? 'new' : o.kind === 'curse' ? 'curse' : o.kind === 'rare' ? 'rare' : ''}" data-i="${i}">
                <span class="key">${i + 1}</span>
                <span class="tag">${CARD_TAGS[o.kind] ?? o.kind}</span>
                <div class="icon">${o.icon}</div>
                <div class="name">${o.name}</div>
                <div class="desc">${o.desc}</div>
                <div class="meta"><span>${o.meta}</span>
                  <span class="pips">${pipsHtml(o.pips, o.total)}</span>
                </div>
              </button>`
              )
              .join('')}
          </div>
          ${
            reroll
              ? `<button class="reroll" id="btn-reroll" ${afford ? '' : 'disabled'}>${rerollLabel}</button>`
              : ''
          }
          <div class="hint kb-hint">按 1 - ${opts.length} 快速选择</div>
        </div>`;

      this.overlay.element.querySelectorAll<HTMLButtonElement>('.card').forEach((btn) => {
        btn.onclick = () => pick(opts[Number(btn.dataset.i)]);
      });
      if (reroll) {
        const rbtn = document.getElementById('btn-reroll') as HTMLButtonElement | null;
        if (rbtn) rbtn.onclick = doReroll;
      }
      this.overlay.bindKeys((e: KeyboardEvent) => {
        const n = Number(e.key);
        if (n >= 1 && n <= opts.length) {
          pick(opts[n - 1]);
          return;
        }
        if (reroll && e.key.toLowerCase() === 'r') doReroll();
      });
    };

    render(options, reroll ? reroll.coins : 0, reroll ? reroll.cost : 0);
  }

  /**
   * 自动分配动画：复用升级几选一的面板与卡片，但不允许点击；
   * 选中高亮从第一张开始逐张向右轮转，速度由快变慢，最后落在 pickedIndex 对应的卡上并回调。
   */
  showAutoPick(
    options: UpgradeOption[],
    pickedIndex: number,
    onDone: () => void,
    title = '卡牌翻面 · 自动分配'
  ): void {
    this.cancelAuto();
    this.overlay.element.classList.remove('fade-out');
    this.overlay.element.classList.add('show');
    this.overlay.clearKeys();
    const panelCls = options.length > 5 ? ' wider' : options.length > 4 ? ' wide' : '';
    const cardsCls = options.length > 5 ? ' many' : options.length > 4 ? ' five' : '';
    this.overlay.element.innerHTML = `
      <div class="panel${panelCls}">
        <h2>${title}</h2>
        <p class="sub">正在从 ${options.length} 张候选中自动选择 1 张…</p>
        <div class="cards auto${cardsCls}">
          ${options
            .map(
              (o) => `
            <div class="card ${o.kind === 'new' ? 'new' : o.kind === 'curse' ? 'curse' : o.kind === 'rare' ? 'rare' : ''}">
              <span class="tag">${CARD_TAGS[o.kind] ?? o.kind}</span>
              <div class="icon">${o.icon}</div>
              <div class="name">${o.name}</div>
              <div class="desc">${o.desc}</div>
              <div class="meta"><span>${o.meta}</span>
                <span class="pips">${pipsHtml(o.pips, o.total)}</span>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>`;

    const cards = Array.from(this.overlay.element.querySelectorAll<HTMLElement>('.cards.auto .card'));
    const n = cards.length;
    if (n === 0) {
      onDone();
      return;
    }
    const win = Math.min(n - 1, Math.max(0, pickedIndex));
    // 从第 0 张开始完整轮转两圈，再多走到目标卡，保证画面落在正确卡牌上
    const total = n * 2 + win + 1;
    const steps = total - 1;
    // 转动阶段总时长约 3.6 秒 + 落地停留 3 秒 + 淡出 0.26 秒出结果
    const DURATION_MS = 3600;
    const HOLD_MS = 3000;
    const FADE_MS = 260;
    const START_DELAY = 55;
    // 按 0..1 的进度用 2.4 次幂分配延迟：开头几十毫秒一跳，结尾逐步拉长到一秒左右
    let weightSum = 0;
    for (let i = 1; i <= steps; i++) weightSum += Math.pow(i / total, 2.4);
    const slowWeight =
      weightSum > 0 ? Math.max(0, DURATION_MS - START_DELAY * steps) / weightSum : 0;
    let step = 0;
    const tick = (): void => {
      cards.forEach((c) => c.classList.remove('active', 'picked'));
      const idx = step % n;
      const card = cards[idx];
      card.classList.add('active');
      step += 1;
      if (step >= total) {
        card.classList.add('picked');
        sfx.play('chestStop');
        // 落地结果完整停留 3 秒，再淡出并交给结算回调
        this.autoTimer = window.setTimeout(() => {
          this.overlay.element.classList.add('fade-out');
          this.autoTimer = window.setTimeout(() => {
            this.autoTimer = null;
            onDone();
          }, FADE_MS);
        }, HOLD_MS);
        return;
      }
      sfx.play('chestTick');
      const t = step / total;
      const delay = START_DELAY + slowWeight * Math.pow(t, 2.4);
      this.autoTimer = window.setTimeout(tick, delay);
    };
    tick();
  }

  /**
   * 暂停面板：展示与结算页同口径的武器伤害统计，
   * 可继续 / 重新开始 / 直接结算 / 退出到主菜单；快捷键由 GameScene 统一处理。
   */
  showPause(
    weapons: WeaponDps[],
    onResume: () => void,
    onRestart: () => void,
    onSettle: () => void,
    onQuit: () => void
  ): void {
    this.overlay.element.classList.add('show');
    this.overlay.clearKeys();
    this.overlay.element.innerHTML = `
      <div class="panel">
        <h2>已暂停</h2>
        <p class="sub">战斗已冻结 · 按 ESC / P 继续</p>
        ${weaponDamageHtml(weapons)}
        <div class="pause-actions">
          <button class="btn" id="btn-resume">继续游戏</button>
          <button class="btn ghost" id="btn-settle">直接结算</button>
          <button class="btn ghost" id="btn-restart">重新开始</button>
          <button class="btn ghost" id="btn-quit">退出到主菜单</button>
        </div>
      </div>`;
    const resumeBtn = document.getElementById('btn-resume') as HTMLButtonElement;
    bindWeaponSort(this.overlay.element, weapons);
    const settleBtn = document.getElementById('btn-settle') as HTMLButtonElement;
    const restartBtn = document.getElementById('btn-restart') as HTMLButtonElement;
    const quitBtn = document.getElementById('btn-quit') as HTMLButtonElement;
    resumeBtn.onclick = () => {
      sfx.play('click');
      onResume();
    };
    settleBtn.onclick = () => {
      sfx.play('click');
      onSettle();
    };
    restartBtn.onclick = () => {
      sfx.play('click');
      onRestart();
    };
    quitBtn.onclick = () => {
      sfx.play('click');
      onQuit();
    };
  }

  /** 十分钟结算询问：立刻结算，或继续无尽挑战 */
  showSettle(
    s: { time: number; kills: number; level: number; coins: number },
    onSettle: () => void,
    onContinue: () => void
  ): void {
    this.overlay.element.classList.add('show');
    this.overlay.clearKeys();
    this.overlay.element.innerHTML = `
      <div class="panel">
        <h2>坚守 ${fmtTime(s.time)}</h2>
        <p class="sub">已到达结算点 · 可以现在结算，也可以继续挑战更强的敌人</p>
        <div class="stats">
          <div class="s"><b>${fmtTime(s.time)}</b><span>存活时间</span></div>
          <div class="s"><b>${s.kills}</b><span>击杀</span></div>
          <div class="s"><b>Lv.${s.level}</b><span>等级</span></div>
          <div class="s"><b>${s.coins}</b><span>金币</span></div>
        </div>
        <div class="pause-actions">
          <button class="btn" id="btn-continue">继续战斗</button>
          <button class="btn ghost" id="btn-settle">结算并结束</button>
        </div>
      </div>`;
    const continueBtn = document.getElementById('btn-continue') as HTMLButtonElement;
    const settleBtn = document.getElementById('btn-settle') as HTMLButtonElement;
    continueBtn.onclick = () => {
      sfx.play('click');
      onContinue();
    };
    settleBtn.onclick = () => {
      sfx.play('click');
      onSettle();
    };
  }

  /** 阵亡询问：花本局金币原地复活，或直接结束本局；金币不足时按钮置灰 */
  showRevive(
    s: { time: number; coins: number; cost: number; used: number; max: number; heal: number },
    onRevive: () => void,
    onGiveUp: () => void
  ): void {
    this.overlay.element.classList.add('show');
    this.overlay.clearKeys();
    const afford = s.coins >= s.cost;
    this.overlay.element.innerHTML = `
      <div class="panel">
        <h2>阵亡</h2>
        <p class="sub">坚持了 ${fmtTime(s.time)} · 还可以花金币原地复活</p>
        <div class="stats">
          <div class="s"><b>${s.cost}</b><span>复活费用</span></div>
          <div class="s"><b>${s.coins}</b><span>持有金币</span></div>
          <div class="s"><b>${s.used + 1}/${s.max}</b><span>本局第几次</span></div>
        </div>
        <div class="meta-line">
          复活后回复 <b>${Math.round(s.heal * 100)}%</b> 生命并获得短暂无敌，同时清空场上敌方弹幕
        </div>
        <p class="sub">${
          afford ? '复活会消耗本局金币，结算时结转进钱包的数额也会相应减少' : '金币不足，无法复活'
        }</p>
        <div class="pause-actions">
          <button class="btn" id="btn-revive" ${afford ? '' : 'disabled'}>花 ${s.cost} 金币复活</button>
          <button class="btn ghost" id="btn-giveup">结束本局</button>
        </div>
        <div class="hint">复活费用约为该时间点预估累计金币的 ${Math.round(
          REVIVE_COST_RATIO * 100
        )}%（随威胁等级成长），每次复活再贵 80% · 每局最多 ${s.max} 次</div>
      </div>`;
    const reviveBtn = document.getElementById('btn-revive') as HTMLButtonElement;
    reviveBtn.onclick = () => {
      if (!afford) return;
      sfx.play('click');
      this.overlay.hide();
      onRevive();
    };
    const giveUpBtn = document.getElementById('btn-giveup') as HTMLButtonElement;
    giveUpBtn.onclick = () => {
      sfx.play('click');
      this.overlay.hide();
      onGiveUp();
    };
  }

  showGameOver(
    s: GameOverSummary,
    onRestart: () => void,
    newAchievements: string[],
    onQuit: () => void
  ): void {
    this.overlay.element.classList.add('show');
    const threatLv = threatLevel(s.threatXp);
    const gained = Math.max(0, threatLv - s.threatLevelFrom);
    const threatLine =
      gained > 0
        ? `威胁 <b>Lv.${s.threatLevelFrom} → Lv.${threatLv}</b>（<b>+${gained}</b> 级） · 本局 +${s.threatGain} 点`
        : `威胁 <b>Lv.${threatLv}</b> · 本局 +${s.threatGain} 点`;
    this.overlay.element.innerHTML = `
      <div class="panel">
        <h2>${s.victory ? '胜利！' : s.settled ? '本局结算' : '阵亡'}</h2>
        <p class="sub">${
          s.victory
            ? `你坚守了 ${fmtTime(s.time)}，成功击破首领战`
            : s.cleared
              ? `首领战胜利已记录 · 无尽挑战停在了 ${fmtTime(s.time)}`
              : s.settled
                ? '已主动结算本局 · 再来一局试试不同的构筑'
                : '再来一局，这次试试不同的构筑'
        }</p>
        <div class="stats">
          <div class="s"><b>${fmtTime(s.time)}</b><span>存活时间</span></div>
          <div class="s"><b>${s.kills}</b><span>击杀</span></div>
          <div class="s"><b>${s.coins}</b><span>金币</span></div>
          <div class="s"><b>Lv.${s.level}</b><span>等级</span></div>
          <div class="s"><b>${s.maxCombo}</b><span>最高连杀</span></div>
          <div class="s"><b>${s.bossKills}</b><span>首领击杀</span></div>
        </div>
        <div class="meta-line">
          本局金币 <b>${s.coins}</b> · 结转 <b>+${s.carry}</b> · 钱包 <b>${s.wallet}</b> · ${threatLine}
        </div>
        ${weaponDamageHtml(s.weapons)}
        ${killRateHtml(s.killRate, s.killTimeline, s.kills)}
        ${balanceAdviceHtml(s.advices, s.recorded, s.avgKillRate)}
        ${newAchievements.length > 0 ? `<div class="newach">新成就：${newAchievements.join(' · ')}</div>` : ''}
        <div class="pause-actions">
          <button class="btn" id="btn-restart">再来一局</button>
          <button class="btn ghost" id="btn-quit">返回主菜单</button>
        </div>
      </div>`;
    const btn = document.getElementById('btn-restart') as HTMLButtonElement;
    btn.onclick = () => {
      sfx.play('click');
      this.overlay.hide();
      onRestart();
    };
    bindWeaponSort(this.overlay.element, s.weapons);
    const quitBtn = document.getElementById('btn-quit') as HTMLButtonElement;
    quitBtn.onclick = () => {
      sfx.play('click');
      this.overlay.hide();
      onQuit();
    };
  }

  /** 威胁升级动画：等级弹入 + 逐级列出新解锁的武器 / 事件 / 稀有卡 */
  showThreatUp(s: ThreatUpSummary, onContinue: () => void): void {
    this.overlay.element.classList.add('show');
    const groups = s.groups
      .map(
        (g) => `<div class="tup-group">
          <div class="tup-lv">威胁等级 <b>Lv.${g.level}</b></div>
          <ul>${g.items.map((item) => `<li>${item}</li>`).join('')}</ul>
        </div>`
      )
      .join('');
    const levels = s.groups.length;
    this.overlay.element.innerHTML = `
      <div class="panel threatup">
        <div class="tup-kicker">跨局威胁提升</div>
        <h2 class="tup-title"><span>Lv.${s.from}</span><i>→</i><span>Lv.${s.to}</span></h2>
        <p class="sub">威胁等级 +${levels} 级 · 敌人会更强，但你也解锁了新的力量</p>
        <div class="tup-list">${groups}</div>
        <div class="pause-actions">
          <button class="btn" id="btn-threatup">查看结算</button>
        </div>
      </div>`;
    sfx.play('levelup');
    const btn = document.getElementById('btn-threatup') as HTMLButtonElement;
    btn.onclick = () => {
      sfx.play('click');
      this.overlay.hide();
      onContinue();
    };
  }
}
