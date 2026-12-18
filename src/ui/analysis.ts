import { sortWeapons } from '../game/balance';
import type { BalanceAdvice, WeaponDps, WeaponSort } from '../game/balance';
import { fmtTime } from './dom';

/** 排序口径：与 weaponDamageHtml 的按钮一一对应 */
export const WEAPON_SORTS: { id: WeaponSort; label: string }[] = [
  { id: 'dmg', label: '总伤害' },
  { id: 'dps', label: 'DPS' },
  { id: 'strength', label: '强度' },
  { id: 'eff', label: 'DPS÷强度' },
];

/** 强度保留两位小数：1.25^卡数容易长出长尾 */
const fmtStrength = (v: number): string => (v >= 100 ? Math.round(v).toString() : v.toFixed(2));

/** 武器行：伤害条 + 总伤害 + DPS + 强度 + 性价比 + 持有时间 */
export const weaponRowsHtml = (list: readonly WeaponDps[]): string => {
  const total = list.reduce((n, w) => n + w.dmg, 0);
  return list
    .map((w) => {
      const pct = total > 0 ? Math.round((w.dmg / total) * 100) : 0;
      return `
            <div class="dmgrow">
              <span class="ic">${w.icon}</span>
              <span class="nm">${w.name}</span>
              <span class="dbar"><i style="width:${pct}%"></i></span>
              <b>${w.dmg.toLocaleString('zh-CN')}</b>
              <span class="dps">${w.dps.toLocaleString('zh-CN')}<i>/s</i></span>
              <span class="score" title="有效升级分数：初始 4 分 · 每张升级卡 +1 · 进化 +2">评${w.score}</span>
              <span class="pw" title="1.25^卡数 × 1.5^进化">${fmtStrength(w.strength)}</span>
              <span class="eff">${fmtStrength(w.eff)}</span>
              <span class="uptime">${fmtTime(w.time)}</span>
            </div>`;
    })
    .join('');
};

/** 结算页武器伤害排行：按占比画条，附 DPS、强度、性价比与持有时间，可切换排序口径 */
export const weaponDamageHtml = (list: readonly WeaponDps[], mode: WeaponSort = 'dmg'): string => {
  if (list.length === 0) return '';
  const total = list.reduce((n, w) => n + w.dmg, 0);
  return `
      <div class="dmglist">
        <div class="dmg-head">
          <div class="dmg-title">武器总伤害与 DPS${total > 0 ? ` · 合计 ${total.toLocaleString('zh-CN')}` : ''}</div>
          <div class="dsort">${WEAPON_SORTS.map(
            (s) => `<button class="dsort-btn${s.id === mode ? ' on' : ''}" data-sort="${s.id}">${s.label}</button>`
          ).join('')}</div>
        </div>
        <div class="dmg-key">强度 = 1.25^卡数 × 1.5^进化 · 性价比 = DPS ÷ 强度</div>
        <div data-dmg-rows>${weaponRowsHtml(sortWeapons(list, mode))}</div>
      </div>`;
};

/** 绑定排序按钮：只重排已有行，不重新计算任何数值 */
export const bindWeaponSort = (root: ParentNode, list: readonly WeaponDps[]): void => {
  const rows = root.querySelector<HTMLElement>('[data-dmg-rows]');
  if (!rows) return;
  const buttons = Array.from(root.querySelectorAll<HTMLElement>('[data-sort]'));
  for (const btn of buttons) {
    btn.onclick = () => {
      rows.innerHTML = weaponRowsHtml(sortWeapons(list, btn.dataset.sort as WeaponSort));
      for (const b of buttons) b.classList.toggle('on', b === btn);
    };
  }
};

/** 结算页清怪速率：每分钟击杀柱状图，能看出后期压力变化 */
export const killRateHtml = (rate: number, timeline: readonly number[], kills: number): string => {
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
};

/** 结算页平衡建议：按语气配色，并展示已记录的局数 */
export const balanceAdviceHtml = (advices: readonly BalanceAdvice[], recorded: number, avgRate: number): string => {
  return `
      <div class="advice">
        <div class="dmg-title">平衡性建议 · 已记录 ${recorded} 局${
          avgRate > 0 ? ` · 历史平均清怪 ${avgRate} 个/分` : ''
        }</div>
        <ul>${advices.map((a) => `<li class="${a.tone}">${a.text}</li>`).join('')}</ul>
      </div>`;
};
