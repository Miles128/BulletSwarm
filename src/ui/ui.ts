import type { CharacterDef, MetaUpgradeDef, UpgradeOption } from '../game/types';
import { ACHIEVEMENTS } from '../game/meta';
import type { MetaProgress } from '../game/meta';
import { META_UPGRADES } from '../game/config';
import { metaLevel, metaUpgradeCost } from '../game/metaUpgrades';
import type { BalanceAdvice, WeaponDps } from '../game/balance';
import { threatLevel, threatScaling } from '../game/rules';
import { THREAT_MAX, THREAT_RUNS_PER_LEVEL, TRACK_LEVELS } from '../game/constants';
import { THEME_BY_ID } from '../game/theme';
import type { ThemeId } from '../game/theme';
import { sfx } from '../audio/sfx';

/** HUD 与升级卡的等级点，避免两处重复拼接 */
const pipsHtml = (on: number, total: number): string =>
  Array.from({ length: total })
    .map((_, i) => `<i class="${i < on ? 'on' : ''}"></i>`)
    .join('');

/** 武器芯片按升级轨分组显示等级点，每轨固定 4 格 */
const trackPipsHtml = (tracks: readonly number[]): string =>
  tracks.map((on) => `<b>${pipsHtml(on, TRACK_LEVELS)}</b>`).join('');

/** HUD 属性面板的一行：当前值与相对初始值的加成 */
export interface StatRow {
  name: string;
  value: string;
  /** 无变化时为空字符串 */
  delta: string;
  up: boolean;
}

export interface HudState {
  hp: number;
  maxHp: number;
  level: number;
  xp: number;
  xpNext: number;
  time: number;
  kills: number;
  coins: number;
  dashCd: number;
  combo: number;
  boss: { name: string; hp: number; maxHp: number } | null;
  weapons: { icon: string; name: string; tracks: readonly number[] }[];
  stats: readonly StatRow[];
}

export interface RerollContext {
  coins: number;
  /** 本次重抽的金币价格（随等级上涨） */
  cost: number;
  onReroll: () => { options: UpgradeOption[]; coins: number; cost: number } | null;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const fmtTime = (t: number): string =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** DOM 层的 HUD / 开始页 / 四选一 / 结算，全部覆盖在 canvas 之上。 */
export class Ui {
  private overlay = $('overlay');
  private hud = $('hud');
  private lvl = $('lvl');
  private hpfill = $('hpfill');
  private hptext = $('hptext');
  private xpfill = $('xpfill');
  private timer = $('timer');
  private kills = $('kills');
  private coins = $('coins');
  private weaponsEl = $('weapons');
  private buffsEl = $('buffs');
  private dashEl = $('dash');
  private comboEl = $('combo');
  private bossbar = $('bossbar');
  private bossname = $('bossname');
  private bossfill = $('bossfill');
  private lowhp = $('lowhp');
  private banner = $('banner');
  private bannerTitle = $('banner-t');
  private bannerSub = $('banner-s');
  private eventbar = $('eventbar');
  private eventIcon = $('event-icon');
  private eventTitle = $('event-title');
  private eventSub = $('event-sub');
  private eventFill = $('event-fill');
  private danger = $('danger');
  private bossDanger = $('boss-danger');
  private toasts = $('toasts');
  private sfxBtn = $('sfx-btn');
  private themeBtn = $('theme-btn');
  private pauseBtn = $('pause-btn');
  private weaponSig = '';
  private statSig = '';
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private bannerTimer = 0;
  private eventTimer = 0;
  private bossDangerTimer = 0;
  /** 由 GameScene 注入的音效开关回调 */
  onSfxToggle: (() => void) | null = null;
  /** 由 GameScene 注入的皮肤切换回调 */
  onThemeToggle: (() => void) | null = null;
  /** 由 GameScene 注入的暂停 / 恢复回调 */
  onPauseToggle: (() => void) | null = null;

  constructor() {
    this.sfxBtn.onclick = () => {
      sfx.unlock();
      this.onSfxToggle?.();
    };
    this.themeBtn.onclick = () => {
      sfx.unlock();
      this.onThemeToggle?.();
    };
    this.pauseBtn.onclick = () => {
      sfx.unlock();
      sfx.play('click');
      this.onPauseToggle?.();
    };
  }

  /** 同步暂停按钮文案（暂停中显示为「继续」） */
  setPaused(paused: boolean): void {
    this.pauseBtn.textContent = paused ? '继续' : '暂停';
    this.pauseBtn.classList.toggle('off', paused);
  }

  /** 同步皮肤按钮文案（T 键或按钮切换后调用） */
  setTheme(id: ThemeId): void {
    this.themeBtn.textContent = `皮肤 · ${THEME_BY_ID[id].name}`;
  }

  showHud(): void {
    this.hud.classList.remove('hidden');
  }

  hideHud(): void {
    this.hud.classList.add('hidden');
  }

  hideOverlay(): void {
    this.overlay.classList.remove('show');
    this.overlay.innerHTML = '';
    this.clearKeys();
  }

  private clearKeys(): void {
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
  }

  update(s: HudState): void {
    this.lvl.textContent = `Lv.${s.level}`;
    this.hpfill.style.width = `${Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100))}%`;
    this.hptext.textContent = `${Math.max(0, Math.ceil(s.hp))} / ${s.maxHp}`;
    this.xpfill.style.width = `${Math.max(0, Math.min(100, (s.xp / s.xpNext) * 100))}%`;
    this.timer.textContent = fmtTime(s.time);
    this.kills.textContent = String(s.kills);
    this.coins.textContent = String(s.coins);

    const sig = s.weapons.map((w) => `${w.icon}${w.name}${w.tracks.join(',')}`).join('|');
    if (sig !== this.weaponSig) {
      this.weaponSig = sig;
      this.weaponsEl.innerHTML = s.weapons
        .map(
          (w) => `
          <div class="wchip">
            <span class="ic">${w.icon}</span>
            <span class="nm">${w.name}</span>
            <span class="pips">${trackPipsHtml(w.tracks)}</span>
          </div>`
        )
        .join('');
    }

    // 属性面板：数值没变化就不重建 DOM
    const statSig = s.stats.map((st) => `${st.name}${st.value}${st.delta}`).join('|');
    if (statSig !== this.statSig) {
      this.statSig = statSig;
      this.buffsEl.innerHTML = s.stats
        .map(
          (st) => `
          <div class="brow">
            <span class="k">${st.name}</span>
            <b>${st.value}</b>
            ${st.delta ? `<em class="${st.up ? 'up' : 'down'}">${st.delta}</em>` : ''}
          </div>`
        )
        .join('');
    }

    if (s.dashCd > 0) {
      this.dashEl.textContent = `冲刺 ${s.dashCd.toFixed(1)}s`;
      this.dashEl.className = '';
    } else {
      this.dashEl.textContent = '冲刺 就绪';
      this.dashEl.className = 'ready';
    }

    // 连杀：按档位变色
    if (s.combo >= 2) {
      this.comboEl.textContent = `连杀 x${s.combo}`;
      const tier =
        s.combo >= 100 ? 'c4' : s.combo >= 50 ? 'c3' : s.combo >= 25 ? 'c2' : s.combo >= 10 ? 'c1' : '';
      this.comboEl.className = `combo show ${tier}`;
    } else {
      this.comboEl.textContent = '';
      this.comboEl.className = 'combo';
    }

    // Boss 血条
    if (s.boss) {
      this.bossbar.classList.remove('hidden');
      this.bossname.textContent = s.boss.name;
      this.bossfill.style.width = `${Math.max(0, Math.min(100, (s.boss.hp / s.boss.maxHp) * 100))}%`;
    } else {
      this.bossbar.classList.add('hidden');
    }
  }

  setLowHp(v: number): void {
    this.lowhp.style.opacity = String(Math.min(0.6, Math.max(0, v) * 0.6));
  }

  setSfxMuted(muted: boolean): void {
    this.sfxBtn.textContent = `音效 · ${muted ? '关' : '开'}`;
    this.sfxBtn.classList.toggle('off', muted);
  }

  showBanner(title: string, sub: string): void {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.banner.classList.remove('show');
    void this.banner.offsetWidth;
    this.banner.classList.add('show');
    if (this.bannerTimer) window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('show'), 2200);
  }

  toast(text: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    this.toasts.appendChild(el);
    window.setTimeout(() => el.remove(), 2600);
  }

  /** 特殊事件预警：顶部事件卡 + 屏幕边缘脉冲，持续到事件真正爆发 */
  showEventAlert(kind: string, title: string, sub: string, seconds: number): void {
    const icons: Record<string, string> = {
      hunt: '围',
      rush: '冲',
      treasure: '宝',
      elite: '精',
      volley: '咒',
    };
    this.eventIcon.textContent = icons[kind] ?? '!';
    this.eventTitle.textContent = title;
    this.eventSub.textContent = sub;
    this.eventbar.className = `eventbar show ${kind}`;
    this.danger.className = `danger show ${kind}`;
    const ms = Math.max(0.2, seconds) * 1000;
    this.eventFill.style.transition = 'none';
    this.eventFill.style.width = '100%';
    void this.eventFill.offsetWidth;
    this.eventFill.style.transition = `width ${ms}ms linear`;
    this.eventFill.style.width = '0%';
    if (this.eventTimer) window.clearTimeout(this.eventTimer);
    this.eventTimer = window.setTimeout(() => this.hideEventAlert(), ms + 250);
  }

  /** 收起事件预警（重开 / 事件已爆发） */
  hideEventAlert(): void {
    if (this.eventTimer) window.clearTimeout(this.eventTimer);
    this.eventTimer = 0;
    this.eventbar.className = 'eventbar hidden';
    this.danger.className = 'danger';
  }

  /** Boss 前摇强化：屏幕边缘按技能配色高频脉冲，0 秒或空类型表示收起 */
  showBossWarning(kind: string, seconds: number): void {
    if (!kind || seconds <= 0) {
      this.hideBossWarning();
      return;
    }
    this.bossDanger.className = `boss-danger show ${kind}`;
    if (this.bossDangerTimer) window.clearTimeout(this.bossDangerTimer);
    this.bossDangerTimer = window.setTimeout(() => this.hideBossWarning(), seconds * 1000);
  }

  hideBossWarning(): void {
    if (this.bossDangerTimer) window.clearTimeout(this.bossDangerTimer);
    this.bossDangerTimer = 0;
    this.bossDanger.className = 'boss-danger';
  }

  showStart(
    meta: MetaProgress,
    characters: CharacterDef[],
    selected: string,
    onStart: (charId: string) => void,
    onBuy: (id: string) => MetaProgress | null
  ): void {
    let sel = characters.some((c) => c.id === selected) ? selected : characters[0].id;
    this.overlay.classList.add('show');

    /** 局外升级格：显示等级与下一级价格，余额不足或满级置灰 */
    const metaCard = (def: MetaUpgradeDef, m: MetaProgress): string => {
      const lv = metaLevel(m, def.id);
      const maxed = lv >= def.max;
      const cost = metaUpgradeCost(def, lv);
      const afford = !maxed && m.wallet >= cost;
      return `<button class="mup ${maxed ? 'maxed' : ''}" data-up="${def.id}" ${afford ? '' : 'disabled'}>
        <div class="micon">${def.icon}</div>
        <div class="mname">${def.name} <b>${lv}/${def.max}</b></div>
        <div class="mdesc">${def.desc}</div>
        <div class="mcost">${maxed ? '已满级' : `${cost} 金币`}</div>
      </button>`;
    };

    const render = (m: MetaProgress): void => {
      const threat = threatLevel(m.runs);
      const ts = threatScaling(threat);
      const pct = (mul: number): number => Math.round((mul - 1) * 100);
      const remain = THREAT_RUNS_PER_LEVEL - (m.runs % THREAT_RUNS_PER_LEVEL);
      const threatLine =
        threat > 0
          ? `威胁等级 <b>${threat}</b>${threat < THREAT_MAX ? `（再 ${remain} 局升级）` : '（已满级）'} ·
             敌人生命 +${pct(ts.hp)}% · 伤害 +${pct(ts.dmg)}% · 金币 +${pct(ts.coin)}% · 经验 +${pct(ts.xp)}%`
          : `威胁等级 <b>0</b> · 再完成 ${remain} 局后敌人开始变强`;
      this.overlay.innerHTML = `
        <div class="panel">
          <h1>弹幕幸存者</h1>
          <p class="sub">
            移动走位 · 自动攻击 · 升级四选一<br />
            坚持 10 分钟即可结算 · 也可继续无尽挑战
          </p>
          <div class="chars">
            ${characters
              .map((c) => {
                const locked = m.lifetimeCoins < c.unlock;
                return `<button class="char ${c.id === sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${
                  c.id
                }" ${locked ? 'disabled' : ''}>
                  <div class="cicon">${c.icon}</div>
                  <div class="cname">${c.name}</div>
                  <div class="cdesc">${locked ? `累计 ${c.unlock} 金币解锁` : c.desc}</div>
                </button>`;
              })
              .join('')}
          </div>
          <div class="meta-line">
            钱包 <b>${m.wallet}</b> · 累计金币 <b>${m.lifetimeCoins}</b> · 最佳存活
            <b>${fmtTime(m.bestTime)}</b> · 最佳击杀 <b>${m.bestKills}</b> · 成就
            <b>${m.achievements.length} / ${ACHIEVEMENTS.length}</b>
          </div>
          <div class="threat-line">${threatLine}</div>
          <h3 class="mup-title">局外强化 · 每局剩余金币的 50% 结转进钱包</h3>
          <div class="mup-grid">${META_UPGRADES.map((def) => metaCard(def, m)).join('')}</div>
          <button class="btn" id="btn-start">开始游戏</button>
          <div class="hint">WASD / 方向键移动 · 空格或 Shift 冲刺 · ESC / P 暂停 · M 静音 · 触屏可拖拽移动</div>
        </div>`;

      this.overlay.querySelectorAll<HTMLButtonElement>('.char').forEach((btn) => {
        btn.onclick = () => {
          if (btn.disabled) return;
          sel = btn.dataset.id ?? sel;
          this.overlay
            .querySelectorAll<HTMLButtonElement>('.char')
            .forEach((b) => b.classList.toggle('sel', b === btn));
          sfx.play('click');
        };
      });
      this.overlay.querySelectorAll<HTMLButtonElement>('.mup').forEach((btn) => {
        btn.onclick = () => {
          const next = onBuy(btn.dataset.up ?? '');
          if (!next) return;
          sfx.play('coin');
          render(next);
        };
      });
      const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
      startBtn.onclick = () => {
        sfx.unlock();
        sfx.play('click');
        this.hideOverlay();
        this.showHud();
        onStart(sel);
      };
    };

    render(meta);
  }

  showLevelUp(
    options: UpgradeOption[],
    onPick: (opt: UpgradeOption) => void,
    reroll?: RerollContext,
    title = '升级！'
  ): void {
    const tags: Record<string, string> = {
      weapon: '武器强化',
      new: '新武器',
      stat: '属性',
      regen: '成长',
      heal: '补给',
      curse: '诅咒',
    };
    this.overlay.classList.add('show');
    this.clearKeys();

    const pick = (opt: UpgradeOption | undefined): void => {
      if (!opt) return;
      this.clearKeys();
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
      this.clearKeys();
      const afford = !!reroll && coins >= cost;
      const rerollLabel = `刷新选项 · ${cost} 金币（R）`;
      this.overlay.innerHTML = `
        <div class="panel">
          <h2>${title}</h2>
          <p class="sub">选择一项强化${reroll ? ` · 金币 <b class="wallet">${coins}</b>` : ''}</p>
          <div class="cards">
            ${opts
              .map(
                (o, i) => `
              <button class="card ${o.kind === 'new' ? 'new' : o.kind === 'curse' ? 'curse' : ''}" data-i="${i}">
                <span class="key">${i + 1}</span>
                <span class="tag">${tags[o.kind] ?? o.kind}</span>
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
          <div class="hint">按 1 - ${opts.length} 快速选择</div>
        </div>`;

      this.overlay.querySelectorAll<HTMLButtonElement>('.card').forEach((btn) => {
        btn.onclick = () => pick(opts[Number(btn.dataset.i)]);
      });
      if (reroll) {
        const rbtn = document.getElementById('btn-reroll') as HTMLButtonElement | null;
        if (rbtn) rbtn.onclick = doReroll;
      }
      this.keyHandler = (e: KeyboardEvent) => {
        const n = Number(e.key);
        if (n >= 1 && n <= opts.length) {
          pick(opts[n - 1]);
          return;
        }
        if (reroll && e.key.toLowerCase() === 'r') doReroll();
      };
      window.addEventListener('keydown', this.keyHandler);
    };

    render(options, reroll ? reroll.coins : 0, reroll ? reroll.cost : 0);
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
    this.overlay.classList.add('show');
    this.clearKeys();
    this.overlay.innerHTML = `
      <div class="panel">
        <h2>已暂停</h2>
        <p class="sub">战斗已冻结 · 按 ESC / P 继续</p>
        ${this.weaponDamageHtml(weapons)}
        <div class="pause-actions">
          <button class="btn" id="btn-resume">继续游戏</button>
          <button class="btn ghost" id="btn-settle">直接结算</button>
          <button class="btn ghost" id="btn-restart">重新开始</button>
          <button class="btn ghost" id="btn-quit">退出到主菜单</button>
        </div>
      </div>`;
    const resumeBtn = document.getElementById('btn-resume') as HTMLButtonElement;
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
    this.overlay.classList.add('show');
    this.clearKeys();
    this.overlay.innerHTML = `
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

  /** 结算页武器伤害排行：按占比画条，附 DPS 与持有时间，直观看出主力输出 */
  private weaponDamageHtml(list: WeaponDps[]): string {
    if (list.length === 0) return '';
    const total = list.reduce((n, w) => n + w.dmg, 0);
    return `
      <div class="dmglist">
        <div class="dmg-title">武器总伤害与 DPS${total > 0 ? ` · 合计 ${total.toLocaleString('zh-CN')}` : ''}</div>
        ${list
          .map((w) => {
            const pct = total > 0 ? Math.round((w.dmg / total) * 100) : 0;
            return `
            <div class="dmgrow">
              <span class="ic">${w.icon}</span>
              <span class="nm">${w.name}</span>
              <span class="dbar"><i style="width:${pct}%"></i></span>
              <b>${w.dmg.toLocaleString('zh-CN')}</b>
              <span class="dps">${w.dps.toLocaleString('zh-CN')}<i>/s</i></span>
              <span class="uptime">${fmtTime(w.time)}</span>
            </div>`;
          })
          .join('')}
      </div>`;
  }

  /** 结算页清怪速率：每分钟击杀柱状图，能看出后期压力变化 */
  private killRateHtml(rate: number, timeline: readonly number[], kills: number): string {
    const max = Math.max(1, ...timeline);
    return `
      <div class="killrate">
        <div class="dmg-title">清怪速率 · 平均 ${rate} 个/分 · 合计 ${kills}</div>
        <div class="kchart">
          ${timeline
            .map(
              (v, i) => `
            <div class="kcol" title="第 ${i + 1} 分钟 · ${v} 个">
              <i style="height:${Math.round((v / max) * 100)}%"></i>
              <span>${i + 1}'</span>
            </div>`
            )
            .join('')}
        </div>
      </div>`;
  }

  /** 结算页平衡建议：按语气配色，并展示已记录的局数 */
  private balanceAdviceHtml(advices: readonly BalanceAdvice[], recorded: number, avgRate: number): string {
    return `
      <div class="advice">
        <div class="dmg-title">平衡性建议 · 已记录 ${recorded} 局${
          avgRate > 0 ? ` · 历史平均清怪 ${avgRate} 个/分` : ''
        }</div>
        <ul>${advices.map((a) => `<li class="${a.tone}">${a.text}</li>`).join('')}</ul>
      </div>`;
  }

  showGameOver(
    s: {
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
    },
    onRestart: () => void,
    newAchievements: string[],
    onQuit: () => void
  ): void {
    this.overlay.classList.add('show');
    this.overlay.innerHTML = `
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
          本局金币 <b>${s.coins}</b> · 结转 <b>+${s.carry}</b> · 钱包 <b>${s.wallet}</b>
        </div>
        ${this.weaponDamageHtml(s.weapons)}
        ${this.killRateHtml(s.killRate, s.killTimeline, s.kills)}
        ${this.balanceAdviceHtml(s.advices, s.recorded, s.avgKillRate)}
        ${newAchievements.length > 0 ? `<div class="newach">新成就：${newAchievements.join(' · ')}</div>` : ''}
        <div class="pause-actions">
          <button class="btn" id="btn-restart">再来一局</button>
          <button class="btn ghost" id="btn-quit">返回主菜单</button>
        </div>
      </div>`;
    const btn = document.getElementById('btn-restart') as HTMLButtonElement;
    btn.onclick = () => {
      sfx.play('click');
      this.hideOverlay();
      onRestart();
    };
    const quitBtn = document.getElementById('btn-quit') as HTMLButtonElement;
    quitBtn.onclick = () => {
      sfx.play('click');
      this.hideOverlay();
      onQuit();
    };
  }
}
