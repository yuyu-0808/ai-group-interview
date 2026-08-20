// ============================================================================
// 诊断算法 + 教练风格文案生成
// 纯函数，无副作用，输入历史训练记录，输出结构化统计 + 口语化结论
// ============================================================================

import { DIMENSIONS, getDimensionMeta } from './dimensions';
import type { TrainingRecord } from './types';

export type DimensionStat = {
  key: string;
  label: string;
  labelEn: string;
  color: string;
  max: number;
  average: number; // 平均分
  averagePct: number; // 相对满分百分比（0-100，即「相对分位」）
  latest: number; // 最近一场得分
  first: number; // 最早一场得分
  improvement: number; // 累计提分幅度（最近 - 最早）
  trend: number; // 近期趋势（最近3场均值 - 最早3场均值，正=回升）
  volatility: number; // 波动（标准差）
  series: number[]; // 按场次顺序的得分序列
  times: string[]; // 每场的时间标签（用于图表 hover）
};

export type Weakness = {
  key: string;
  label: string;
  reason: string;
};

export type DiagnosisResult = {
  hasData: boolean;
  totalSessions: number;
  totalDurationSeconds: number;
  totalScoreAvg: number;
  dimensionStats: DimensionStat[];
  weaknesses: Weakness[];
  coachDiagnosis: string; // 口语化诊断结论
  coachAdvice: string[]; // 提升建议列表
  phaseSummary: string; // 阶段性成长总结
};

function mean(nums: number[]): number {
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function std(nums: number[]): number {
  if (nums.length < 2) return 0;
  const m = mean(nums);
  return Math.sqrt(nums.reduce((a, b) => a + (b - m) ** 2, 0) / nums.length);
}

function round(n: number, digits = 1): number {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

function fmtTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

// 收集所有出现过的维度 key（配置里的 + 记录 JSON 里可能多出来的），保证扩展维度也能进图表
function collectDimensionKeys(records: TrainingRecord[]): string[] {
  const keys = DIMENSIONS.map((d) => d.key);
  const extra = new Set<string>();
  for (const r of records) {
    for (const k of Object.keys(r.dimensions || {})) {
      if (!keys.includes(k)) extra.add(k);
    }
  }
  return [...keys, ...Array.from(extra)];
}

// 计算单个维度的统计
function computeStat(key: string, records: TrainingRecord[]): DimensionStat {
  const meta = getDimensionMeta(key);
  const series: number[] = records.map((r) => Number(r.dimensions?.[key]) || 0);
  const times: string[] = records.map((r) => fmtTime(r.started_at || r.created_at));

  const n = records.length;
  const average = mean(series);
  const latest = n ? series[n - 1] : 0;
  const first = n ? series[0] : 0;

  // 近期趋势：最近3场均值 vs 最早3场均值（n>=2 才有意义）
  let trend = 0;
  if (n >= 2) {
    const recent = series.slice(-3);
    const early = series.slice(0, 3);
    trend = mean(recent) - mean(early);
  }

  const volatility = std(series);
  const max = meta.max || 25;
  const averagePct = max ? (average / max) * 100 : 0;

  return {
    key,
    label: meta.label,
    labelEn: meta.labelEn,
    color: meta.color,
    max,
    average: round(average),
    averagePct: round(averagePct),
    latest: round(latest),
    first: round(first),
    improvement: round(latest - first),
    trend: round(trend),
    volatility: round(volatility),
    series,
    times,
  };
}

// 短板识别：综合「平均水平 + 下降趋势 + 波动不稳」给每个维度打一个「短板分」，取最低 1-2 个
function identifyWeaknesses(stats: DimensionStat[], totalSessions: number): Weakness[] {
  if (!stats.length) return [];

  const scored = stats.map((s) => {
    // 基础分 = 相对满分百分比（越低越短板）
    let shortage = s.averagePct;
    // 明显下降趋势加重
    if (s.trend < -2) shortage -= Math.min(Math.abs(s.trend) * 1.5, 12);
    // 波动过大（不稳定）加重
    if (s.volatility > 5) shortage -= 6;
    return { stat: s, shortage };
  });

  scored.sort((a, b) => a.shortage - b.shortage);

  const count = totalSessions >= 3 ? 2 : 1; // 数据少时只点 1 个短板，避免过度解读
  return scored.slice(0, count).map(({ stat }) => {
    const parts: string[] = [];
    parts.push(`平均 ${stat.average} 分（满分 ${stat.max}）`);
    if (stat.trend < -1.5) parts.push('近 3 场呈下降趋势');
    else if (stat.trend > 1.5) parts.push('虽然近期在回升，但基础仍偏弱');
    if (stat.volatility > 5) parts.push('发挥不稳定、波动较大');
    return { key: stat.key, label: stat.label, reason: parts.join('，') };
  });
}

// 口语化教练结论（真人教练口吻，避免干巴巴的报表腔）
function buildCoachDiagnosis(
  stats: DimensionStat[],
  weaknesses: Weakness[],
  totalSessions: number,
  totalScoreAvg: number
): string {
  if (!totalSessions) return '还没有训练记录，先去打一场群面，我就能帮你把短板摸出来。';

  const lines: string[] = [];

  // 开场：给个总体定位
  let level = '处在爬坡期，基本功还要再夯实';
  if (totalScoreAvg >= 85) level = '整体水平已经比较能打了，接近「稳进面」的状态';
  else if (totalScoreAvg >= 70) level = '整体在及格线上方，但离「突出」还差一口气';
  lines.push(`练了 ${totalSessions} 场，综合均分 ${round(totalScoreAvg)}，${level}。`);

  // 短板点名：像教练一样直接、有针对性
  if (weaknesses.length) {
    const wText = weaknesses
      .map((w) => `「${w.label}」(${w.reason})`)
      .join(' 和 ');
    lines.push(`最值得盯的是 ${wText}。`);
  }

  // 亮点：给点正反馈
  const sorted = [...stats].sort((a, b) => b.averagePct - a.averagePct);
  const best = sorted[0];
  if (best && best.averagePct >= 70 && totalSessions >= 1) {
    lines.push(`「${best.label}」是你的基本盘，${best.averagePct}% 的水平，继续保持。`);
  }

  return lines.join('');
}

// 提升建议：针对短板给出可落地的一条 coachTip + 一条针对性动作
function buildCoachAdvice(stats: DimensionStat[], weaknesses: Weakness[]): string[] {
  const advice: string[] = [];
  for (const w of weaknesses) {
    const stat = stats.find((s) => s.key === w.key);
    const tip = getDimensionMeta(w.key).coachTip;
    if (tip) advice.push(`【${w.label}】${tip}`);
    if (stat && stat.volatility > 5) {
      advice.push(`【${w.label}】先稳住下限：固定「结论—论据—收束」的发言模板，减少临场起伏。`);
    }
  }
  if (!advice.length) {
    advice.push('各维度相对均衡，接下来可以做「专项补差训练」，把最弱的一维再往上顶一顶。');
  }
  return advice;
}

// 阶段性成长总结：明确进步效果 + 下一阶段建议
function buildPhaseSummary(stats: DimensionStat[], totalSessions: number, totalDurationSeconds: number): string {
  if (!totalSessions) return '暂无训练数据，完成第一场群面后，这里会自动生成你的成长总结。';

  const improved = stats
    .filter((s) => s.improvement > 0.5)
    .sort((a, b) => b.improvement - a.improvement);
  const declined = stats
    .filter((s) => s.improvement < -0.5)
    .sort((a, b) => a.improvement - b.improvement);

  const parts: string[] = [];
  parts.push(
    `共完成 ${totalSessions} 场训练、累计 ${Math.round(totalDurationSeconds / 60)} 分钟。`
  );

  if (improved.length) {
    const top = improved[0];
    parts.push(
      `进步最明显的是「${top.label}」，从 ${top.first} 提到 ${top.latest}，累计 +${top.improvement} 分。`
    );
  } else if (totalSessions >= 2) {
    parts.push('目前各维度还没有拉开明显的向上势头，建议加练频次、盯住薄弱项反复打磨。');
  }

  if (declined.length) {
    const worst = declined[0];
    parts.push(`需要注意「${worst.label}」略有回落（${worst.first}→${worst.latest}），别让它拖后腿。`);
  }

  // 下一阶段建议：指向短板
  const weakest = [...stats].sort((a, b) => a.averagePct - b.averagePct)[0];
  if (weakest) {
    parts.push(`下一阶段优先补「${weakest.label}」：点「针对短板开练」，用定向题目 + 高强度追问把这一维拉起来。`);
  }

  return parts.join('');
}

// 主入口：根据全部历史记录产出完整诊断
export function diagnose(records: TrainingRecord[]): DiagnosisResult {
  const totalSessions = records.length;
  const totalDurationSeconds = records.reduce((a, r) => a + (r.duration_seconds || 0), 0);
  const totalScoreAvg = mean(records.map((r) => r.total_score || 0));

  if (!totalSessions) {
    const emptyStats = DIMENSIONS.map((d) => computeStat(d.key, []));
    return {
      hasData: false,
      totalSessions: 0,
      totalDurationSeconds: 0,
      totalScoreAvg: 0,
      dimensionStats: emptyStats,
      weaknesses: [],
      coachDiagnosis: buildCoachDiagnosis(emptyStats, [], 0, 0),
      coachAdvice: [],
      phaseSummary: buildPhaseSummary(emptyStats, 0, 0),
    };
  }

  const keys = collectDimensionKeys(records);
  const dimensionStats = keys.map((k) => computeStat(k, records));
  const weaknesses = identifyWeaknesses(dimensionStats, totalSessions);

  return {
    hasData: true,
    totalSessions,
    totalDurationSeconds,
    totalScoreAvg: round(totalScoreAvg),
    dimensionStats,
    weaknesses,
    coachDiagnosis: buildCoachDiagnosis(dimensionStats, weaknesses, totalSessions, totalScoreAvg),
    coachAdvice: buildCoachAdvice(dimensionStats, weaknesses),
    phaseSummary: buildPhaseSummary(dimensionStats, totalSessions, totalDurationSeconds),
  };
}
