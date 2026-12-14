import { THEME_BY_ID } from '../game/theme';
import type { ThemeId } from '../game/theme';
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
  /** 最近 5 秒的每秒伤害 / 治疗 */
  dps: number;
  hps: number;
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

  constructor(private readonly dom: UiDom) {}

  show(): void {
    this.dom.hud.classList.remove('hidden');
  }

  hide(): void {
    this.dom.hud.classList.add('hidden');
  }

  /** 同步暂停按钮文案（暂停中显示为「继续」） */
  setPaused(paused: boolean): void {
    this.dom.pauseBtn.textContent = paused ? '继续' : '暂停';
    this.dom.pauseBtn.classList.toggle('off', paused);
  }

  /** 同步皮肤按钮文案（T 键或按钮切换后调用） */
  setTheme(id: ThemeId): void {
    this.dom.themeBtn.textContent = `皮肤 · ${THEME_BY_ID[id].name}`;
  }

  setSfxMuted(muted: boolean): void {
    this.dom.sfxBtn.textContent = `音效 · ${muted ? '关' : '开'}`;
    this.dom.sfxBtn.classList.toggle('off', muted);
  }

  setLowHp(v: number): void {
    this.dom.lowhp.style.opacity = String(Math.min(0.6, Math.max(0, v) * 0.6));
  }

  update(s: HudState): void {
    const dom = this.dom;
    dom.lvl.textContent = `Lv.${s.level}`;
    dom.hpfill.style.width = `${Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100))}%`;
    dom.hptext.textContent = `${Math.max(0, Math.ceil(s.hp))} / ${s.maxHp}`;
    dom.xpfill.style.width = `${Math.max(0, Math.min(100, (s.xp / s.xpNext) * 100))}%`;
    dom.timer.textContent = fmtTime(s.time);
    dom.kills.textContent = String(s.kills);
    dom.coins.textContent = String(s.coins);
    dom.dpsEl.textContent = fmtRate(s.dps);
    dom.hpsEl.textContent = fmtRate(s.hps);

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

    const charge = s.dashCharges > 1 ? ` ×${s.dashCharges}` : '';
    if (s.dashCd > 0) {
      dom.dashEl.textContent = `冲刺 ${s.dashCd.toFixed(1)}s${charge}`;
      dom.dashEl.className = '';
      dom.dashBtn.textContent = `${s.dashCd.toFixed(1)}s${charge}`;
      dom.dashBtn.className = 'dash-btn';
    } else {
      dom.dashEl.textContent = `冲刺 就绪${charge}`;
      dom.dashEl.className = 'ready';
      dom.dashBtn.textContent = `冲刺${charge}`;
      dom.dashBtn.className = 'dash-btn ready';
    }

    // 连杀：按档位变色
    if (s.combo >= 2) {
      dom.comboEl.textContent = `连杀 x${s.combo}`;
      const tier =
        s.combo >= 100 ? 'c4' : s.combo >= 50 ? 'c3' : s.combo >= 25 ? 'c2' : s.combo >= 10 ? 'c1' : '';
      dom.comboEl.className = `combo show ${tier}`;
    } else {
      dom.comboEl.textContent = '';
      dom.comboEl.className = 'combo';
    }

    // Boss 血条
    if (s.boss) {
      dom.bossbar.classList.remove('hidden');
      dom.bossname.textContent = s.boss.name;
      dom.bossfill.style.width = `${Math.max(0, Math.min(100, (s.boss.hp / s.boss.maxHp) * 100))}%`;
    } else {
      dom.bossbar.classList.add('hidden');
    }

    // 大招按钮：未装备隐藏；生效中显示剩余增益，冷却中显示读秒
    if (s.ultimate) {
      const active = s.ultimate.active > 0;
      const ready = s.ultimate.cd <= 0;
      const suffix = active
        ? `${s.ultimate.active.toFixed(1)}s`
        : ready
          ? '就绪 · R'
          : `${Math.ceil(s.ultimate.cd)}s`;
      dom.ultBtn.classList.remove('hidden');
      dom.ultBtn.textContent = `${s.ultimate.icon} ${s.ultimate.name} · ${suffix}`;
      dom.ultBtn.classList.toggle('ready', ready && !active);
    } else {
      dom.ultBtn.classList.add('hidden');
    }
  }
}
