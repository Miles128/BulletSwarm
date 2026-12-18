

import {
  BOSS_ATK_SPEED_MUL,
  BOSS_BASE_HP,
  BOSS_CHASE_FAR,
  BOSS_CHASE_FAR_PER_BOSS,
  BOSS_CHASE_MAX,
  BOSS_CHASE_MIN,
  BOSS_CHASE_NEAR,
  BOSS_EASE_FLOOR,
  BOSS_EASE_THREAT,
  BOSS_ENRAGE_TIME,
  BOSS_ENRAGE_TIME_2,
  BOSS_HP_PER_MIN,
  BOSS_RAGE_HP,
  BOSS_SKILL_DMG_PER_BOSS,
  BOSS_SKILL_DMG_PER_MIN,
  BOSS_ULT_PROJ_MUL,
  BOSS_ULT_PROJ_PER_THREAT,
} from '../constants';


/** Boss 普通远程攻击弹速：固定为玩家当前移速的 200% */
export function bossBoltSpeed(playerSpeed: number): number {
  return playerSpeed * BOSS_ATK_SPEED_MUL;
}

/** Boss 血量：按 BOSS_HP_PER_MIN 每分钟等比累乘（小怪取该曲线的 0.9 倍速率）；hpMul 已含威胁等级与诅咒加成 */
export function bossHp(elapsed: number, hpMul = 1): number {
  return Math.round(BOSS_BASE_HP * Math.pow(BOSS_HP_PER_MIN, Math.max(0, elapsed) / 60) * hpMul);
}

/**
 * Boss 追击速度：远离玩家时提速到 1.4 倍（首领序号每 +1 再 +7%），贴身时与玩家同速（1 倍），
 * 中间按距离线性过渡。既不会被轻易甩开，也不会贴脸时快得无法拉开。
 */
export function bossChaseSpeed(
  playerSpeed: number,
  bossSpeedMul: number,
  distance: number,
  bossNo = 1
): number {
  const t = Math.max(0, Math.min(1, (distance - BOSS_CHASE_NEAR) / (BOSS_CHASE_FAR - BOSS_CHASE_NEAR)));
  const farMax = BOSS_CHASE_MAX + BOSS_CHASE_FAR_PER_BOSS * Math.max(0, bossNo - 1);
  const mul = BOSS_CHASE_MIN + (farMax - BOSS_CHASE_MIN) * t;
  return playerSpeed * bossSpeedMul * mul;
}

/** Boss 技能伤害：随首领序号与局内时间成长，避免后期固定值打不痛玩家 */
export function bossSkillDamage(base: number, bossNo: number, elapsed: number, threat = 0): number {
  const bossMul = 1 + BOSS_SKILL_DMG_PER_BOSS * Math.max(0, bossNo - 1);
  const timeMul = 1 + (Math.max(0, elapsed) / 60) * BOSS_SKILL_DMG_PER_MIN;
  return Math.round(base * bossMul * timeMul * bossThreatEase(threat));
}

/**
 * 低威胁局的首领降压系数：威胁 0 为 BOSS_EASE_FLOOR（0.75），
 * 之后逐级回收差额，威胁达到 BOSS_EASE_THREAT（3）时回到 1，更高威胁不再额外加成。
 * 只作用于首领血量与首领造成的伤害，金币、经验与技能节奏保持不变。
 */
export function bossThreatEase(threat: number): number {
  const lv = Math.min(BOSS_EASE_THREAT, Math.max(0, threat));
  return BOSS_EASE_FLOOR + (1 - BOSS_EASE_FLOOR) * (lv / BOSS_EASE_THREAT);
}

/**
 * 大招弹幕数量：数据基数 ×1.2 取整，再按威胁等级每 2 级 +1。
 * 裂隙落点与幻影扇形弹共用这条成长，威胁越高覆盖面越密。
 */
export function ultProjectileCount(base: number, threat: number): number {
  const scaled = Math.round(Math.max(0, base) * BOSS_ULT_PROJ_MUL);
  return scaled + Math.floor(Math.max(0, threat) / BOSS_ULT_PROJ_PER_THREAT);
}

/**
 * 陨石落点预判：第 index 颗陨石在「逐颗引爆间隔 × index」后落地，
 * 落点按玩家当前速度向前推这段时间，直线跑动不再能躲开整波。
 */
export function meteorLeadSeconds(index: number, gap: number): number {
  return Math.max(0, index) * Math.max(0, gap);
}

/** Boss 狂暴档位：45 秒一段、75 秒二段，供移速与技能冷却使用 */
export function bossEnrageTier(aliveSeconds: number): number {
  if (aliveSeconds >= BOSS_ENRAGE_TIME_2) return 2;
  if (aliveSeconds >= BOSS_ENRAGE_TIME) return 1;
  return 0;
}

/**
 * 幻影合击的幻影站位：绕玩家均匀铺开，baseAngle 为第一个幻影的方位角。
 * 幻影只用于表现与齐射起点，不进入敌人列表。
 */
export function phantomRingPoints(
  px: number,
  py: number,
  count: number,
  radius: number,
  baseAngle: number
): Array<{ x: number; y: number }> {
  const n = Math.max(0, Math.floor(count));
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = baseAngle + (i / Math.max(1, n)) * Math.PI * 2;
    pts.push({ x: px + Math.cos(a) * radius, y: py + Math.sin(a) * radius });
  }
  return pts;
}

/**
 * 双生幻影生成点：在玩家移动朝向的对面、约等于「首领 → 玩家」距离处出现。
 * 距离夹在 [minDist, maxDist]；玩家静止时退化为首领 → 玩家方向的延长线；
 * 生成点离首领太近时绕玩家偏转到侧后方，避免两只首领叠在一起。
 */
export function twinSpawnPoint(
  px: number,
  py: number,
  bx: number,
  by: number,
  vx: number,
  vy: number,
  minDist = 320,
  maxDist = 560,
  sideDist = 260
): { x: number; y: number } {
  const gap = Math.hypot(px - bx, py - by);
  const dist = Math.max(minDist, Math.min(maxDist, gap > 1 ? gap : minDist));
  const moving = Math.hypot(vx, vy) > 1;
  const baseAngle = moving ? Math.atan2(vy, vx) + Math.PI : Math.atan2(py - by, px - bx);
  const candidates = [baseAngle, baseAngle + Math.PI / 2, baseAngle - Math.PI / 2];
  let best = { x: px + Math.cos(baseAngle) * dist, y: py + Math.sin(baseAngle) * dist };
  let bestGap = Math.hypot(best.x - bx, best.y - by);
  for (const a of candidates) {
    if (bestGap >= sideDist) break;
    const x = px + Math.cos(a) * dist;
    const y = py + Math.sin(a) * dist;
    const d = Math.hypot(x - bx, y - by);
    if (d > bestGap) {
      bestGap = d;
      best = { x, y };
    }
  }
  return best;
}

/** 血量跌破当前阶段阈值时返回下一阶段，否则保持原阶段 */
export function nextBossPhase(hpRatio: number, phase: number): number {
  const cur = Math.max(0, Math.min(BOSS_RAGE_HP.length, Math.floor(phase)));
  if (cur >= BOSS_RAGE_HP.length) return cur;
  return hpRatio <= BOSS_RAGE_HP[cur] ? cur + 1 : cur;
}

/**
 * 追踪弹索敌比较：Boss（bossNo > 0）总优先于普通敌人，同为 Boss 或同为普通时取距离最近。
 * 距离用平方值；bestDist2 初始传入射程平方作哨兵，射程外的目标需在调用侧提前剔除。
 */
export function homingTargetWins(
  candBoss: boolean,
  candDist2: number,
  bestBoss: boolean,
  bestDist2: number
): boolean {
  if (candBoss !== bestBoss) return candBoss;
  return candDist2 < bestDist2;
}

/** 按连乘叠加的增益字段 */
