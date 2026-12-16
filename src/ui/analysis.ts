import type { BalanceAdvice, WeaponDps } from '../game/balance';
import { fmtTime } from './dom';

/** 结算页武器 DPS 排行：按 DPS 画条，附总伤害、有效升级分数与持有时间 */
export const weaponDamageHtml = (list: WeaponDps[]): string => {
  if (list.length === 0) return '';
  const total = list.reduce((n, w) => n + w.dmg, 0);
  const topDps = Math.max(1, ...list.map((w) => w.dps));
  return `
      <div class="dmglist">
        <div class="dmg-title">武器 DPS 排行 · 有效升级分数${total > 0 ? ` · 合计伤害 ${total.toLocaleString('zh-CN')}` : ''}</div>
        ${list
          .map((w) => {
            const pct = Math.round((w.dps / topDps) * 100);
            return `
            <div class="dmgrow">
              <span class="ic">${w.icon}</span>
              <span class="nm">${w.name}</span>
              <span class="dbar"><i style="width:${pct}%"></i></span>
              <b>${w.dmg.toLocaleString('zh-CN')}</b>
              <span class="dps">${w.dps.toLocaleString('zh-CN')}<i>/s</i></span>
              <span class="score" title="有效升级分数：初始 4 分 · 每张升级卡 +1 · 进化 +2">评${w.score}</span>
              <span class="uptime">${fmtTime(w.time)}</span>
            </div>`;
          })
          .join('')}
      </div>`;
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
