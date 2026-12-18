import type { UiDom } from './dom';
import { fmtRate, fmtTime, trackPipsHtml } from './dom';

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
  /** 最近 5 秒的每秒伤害 */
  dps: number;
  dashCd: number;
  /** 当前可用冲刺次数：备用冲刺会给出 2 次 */
  dashCharges: number;
  combo: number;
  boss: { name: string; hp: number; maxHp: number } | null;
  /** 本局装备的大招：未装备为 null */
  ultimate: { icon: string; name: string; cd: number; active: number } | null;
  weapons: { icon: string; name: string; tracks: readonly number[] }[];
  stats: readonly StatRow[];
}

/** HUD：顶栏数值、属性面板、连杀、Boss 血条与大招按钮的增量刷新 */
export class Hud {
  /** 武器 / 属性面板的内容签名，未变化时跳过 DOM 重建 */
  private weaponSig = '';
  private statSig = '';
  // 逐字段缓存：刷新频率 12.5Hz，值没变就不写 DOM，避免无意义的样式重算
  private lvlText = '';
  private hpText = '';
  private hpPct = -1;
  private xpPct = -1;
  private timerText = '';
  private killsText = '';
  private coinsText = '';
  private dpsText = '';
  private lastLowHp = 0;
  private dashElText = '';
  private dashElClass = '';
  private dashCdText = '';
  private dashBtnClass = '';
  private comboText = '';
  private comboClass = 'combo';
  private bossHidden = true;
  private bossName = '';
  private bossPct = -1;
  private ultHidden = true;
  private ultIco = '';
  private ultCd = '';
  private ultReady = false;
  private ultAria = '';

  constructor(private readonly dom: UiDom) {}

  show(): void {
    this.dom.hud.classList.remove('hidden');
  }

  hide(): void {
    this.dom.hud.classList.add('hidden');
  }

  /** 同步暂停按钮图标（暂停中显示播放三角） */
  setPaused(paused: boolean): void {
    const label = paused ? '继续' : '暂停';
    this.dom.pauseBtn.classList.toggle('paused', paused);
    this.dom.pauseBtn.classList.toggle('off', paused);
    this.dom.pauseBtn.setAttribute('aria-label', label);
    this.dom.pauseBtn.title = label;
  }

  setLowHp(v: number): void {
    const opacity = Math.min(0.6, Math.max(0, v) * 0.6);
    if (Math.abs(opacity - this.lastLowHp) < 0.001) return;
    this.lastLowHp = opacity;
    this.dom.lowhp.style.opacity = String(opacity);
  }

  update(s: HudState): void {
    const dom = this.dom;

    const lvl = `Lv.${s.level}`;
    if (lvl !== this.lvlText) {
      this.lvlText = lvl;
      dom.lvl.textContent = lvl;
    }
    // 进度条用 transform: scaleX，只走合成层不触发布局
    const hpRatio = Math.max(0, Math.min(1, s.hp / s.maxHp));
    const hpPct = Math.round(hpRatio * 1000) / 1000;
    if (hpPct !== this.hpPct) {
      this.hpPct = hpPct;
      dom.hpfill.style.transform = `scaleX(${hpPct})`;
    }
    const hpText = `${Math.max(0, Math.ceil(s.hp))} / ${s.maxHp}`;
    if (hpText !== this.hpText) {
      this.hpText = hpText;
      dom.hptext.textContent = hpText;
    }
    const xpPct = Math.round(Math.max(0, Math.min(1, s.xp / s.xpNext)) * 1000) / 1000;
    if (xpPct !== this.xpPct) {
      this.xpPct = xpPct;
      dom.xpfill.style.transform = `scaleX(${xpPct})`;
    }
    const timerText = fmtTime(s.time);
    if (timerText !== this.timerText) {
      this.timerText = timerText;
      dom.timer.textContent = timerText;
    }
    const killsText = String(s.kills);
    if (killsText !== this.killsText) {
      this.killsText = killsText;
      dom.kills.textContent = killsText;
    }
    const coinsText = String(s.coins);
    if (coinsText !== this.coinsText) {
      this.coinsText = coinsText;
      dom.coins.textContent = coinsText;
    }
    const dpsText = fmtRate(s.dps);
    if (dpsText !== this.dpsText) {
      this.dpsText = dpsText;
      dom.dpsEl.textContent = dpsText;
    }

    const sig = s.weapons.map((w) => `${w.icon}${w.name}${w.tracks.join(',')}`).join('|');
    if (sig !== this.weaponSig) {
      this.weaponSig = sig;
      dom.weaponsEl.innerHTML = s.weapons
        .map(
          (w) => `
          <div class="wchip" title="${w.name}">
            <span class="ic">${w.icon}</span>
            <span class="pips">${trackPipsHtml(w.tracks)}</span>
          </div>`
        )
        .join('');
    }

    // 属性面板：数值没变化就不重建 DOM
    const statSig = s.stats.map((st) => `${st.name}${st.value}${st.delta}`).join('|');
    if (statSig !== this.statSig) {
      this.statSig = statSig;
      dom.buffsEl.innerHTML = s.stats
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

    // 冲刺键只画图标，读秒与剩余次数放到图标下方的小字
    const charge = s.dashCharges > 1 ? `×${s.dashCharges}` : '';
    let dashElText: string;
    let dashElClass: string;
    let dashCdText: string;
    let dashBtnClass: string;
    if (s.dashCd > 0) {
      dashElText = `冲刺 ${s.dashCd.toFixed(1)}s${charge}`;
      dashElClass = '';
      dashCdText = `${s.dashCd.toFixed(1)}s${charge}`;
      dashBtnClass = 'dash-btn';
    } else {
      dashElText = `冲刺 就绪${charge}`;
      dashElClass = 'ready';
      dashCdText = charge;
      dashBtnClass = 'dash-btn ready';
    }
    if (dashElText !== this.dashElText) {
      this.dashElText = dashElText;
      dom.dashEl.textContent = dashElText;
    }
    if (dashElClass !== this.dashElClass) {
      this.dashElClass = dashElClass;
      dom.dashEl.className = dashElClass;
    }
    if (dashCdText !== this.dashCdText) {
      this.dashCdText = dashCdText;
      dom.dashCd.textContent = dashCdText;
    }
    if (dashBtnClass !== this.dashBtnClass) {
      this.dashBtnClass = dashBtnClass;
      dom.dashBtn.className = dashBtnClass;
    }

    // 连杀：按档位变色
    let comboText: string;
    let comboClass: string;
    if (s.combo >= 2) {
      comboText = `连杀 x${s.combo}`;
      const tier =
        s.combo >= 100 ? 'c4' : s.combo >= 50 ? 'c3' : s.combo >= 25 ? 'c2' : s.combo >= 10 ? 'c1' : '';
      comboClass = `combo show ${tier}`;
    } else {
      comboText = '';
      comboClass = 'combo';
    }
    if (comboText !== this.comboText) {
      this.comboText = comboText;
      dom.comboEl.textContent = comboText;
    }
    if (comboClass !== this.comboClass) {
      this.comboClass = comboClass;
      dom.comboEl.className = comboClass;
    }

    // Boss 血条
    if (s.boss) {
      if (this.bossHidden) {
        this.bossHidden = false;
        dom.bossbar.classList.remove('hidden');
      }
      if (s.boss.name !== this.bossName) {
        this.bossName = s.boss.name;
        dom.bossname.textContent = s.boss.name;
      }
      const bossPct =
        Math.round(Math.max(0, Math.min(1, s.boss.hp / s.boss.maxHp)) * 1000) / 1000;
      if (bossPct !== this.bossPct) {
        this.bossPct = bossPct;
        dom.bossfill.style.transform = `scaleX(${bossPct})`;
      }
    } else if (!this.bossHidden) {
      this.bossHidden = true;
      dom.bossbar.classList.add('hidden');
    }

    // 大招键同样只画图标：图标是大招的首字，就绪时发光，读秒写在小字里
    if (s.ultimate) {
      if (this.ultHidden) {
        this.ultHidden = false;
        dom.ultBtn.classList.remove('hidden');
      }
      const active = s.ultimate.active > 0;
      const ready = s.ultimate.cd <= 0;
      const suffix = active
        ? `${s.ultimate.active.toFixed(1)}s`
        : ready
          ? ''
          : `${Math.ceil(s.ultimate.cd)}s`;
      if (s.ultimate.icon !== this.ultIco) {
        this.ultIco = s.ultimate.icon;
        dom.ultIco.textContent = s.ultimate.icon;
      }
      if (suffix !== this.ultCd) {
        this.ultCd = suffix;
        dom.ultCd.textContent = suffix;
      }
      const aria = `大招 ${s.ultimate.name}`;
      if (aria !== this.ultAria) {
        this.ultAria = aria;
        dom.ultBtn.setAttribute('aria-label', aria);
      }
      const isReady = ready && !active;
      if (isReady !== this.ultReady) {
        this.ultReady = isReady;
        dom.ultBtn.classList.toggle('ready', isReady);
      }
    } else if (!this.ultHidden) {
      this.ultHidden = true;
      dom.ultBtn.classList.add('hidden');
    }
  }
}
