// ============================================================================
// HTML 评估报告生成器 —— 主页面（新报告下载）与看板页（历史报告回看/下载）共用
// 产出自包含 HTML（内联 CSS，中文，打印友好），无需任何运行时依赖
// ============================================================================

import { DIMENSIONS, getDimensionMeta } from './dimensions';
import type { AdvantageItem, DisadvantageItem, DimensionScores, TranscriptItem } from './types';

export type ReportHtmlInput = {
  score: number;
  role_tag: string;
  dimensions: DimensionScores;
  advantages: AdvantageItem[];
  disadvantages: DisadvantageItem[];
  actionable_advice: string;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildReportHtml(
  report: ReportHtmlInput,
  transcript: TranscriptItem[],
  positionLabel: string,
  mode: string,
  targetDimension: string | null
): string {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const dims = report.dimensions || {};
  const targetLabel = targetDimension ? getDimensionMeta(targetDimension).label : null;

  // 四维得分进度条（维度动态取配置，新增维度自动多一行）
  const dimBars = DIMENSIONS.map((d) => {
    const val = dims[d.key] ?? 0;
    const pct = Math.round((val / d.max) * 100);
    return `
      <div class="dim-row">
        <div class="dim-head"><span class="dim-name"><i style="background:${d.color}"></i>${d.label} <span class="dim-en">${d.labelEn}</span></span><span class="dim-val">${val}<small>/${d.max}</small></span></div>
        <div class="bar"><div class="bar-fill" style="width:${pct}%;background:${d.color}"></div></div>
      </div>`;
  }).join('');

  // 高光时刻
  const advItems = (report.advantages || []).map((a) => {
    const point = typeof a === 'string' ? a : (a as AdvantageItem).point;
    const evidence = typeof a === 'string' ? '' : (a as AdvantageItem).evidence;
    return `<li><b>${escapeHtml(String(point || ''))}</b>${evidence ? `<div class="ev">实证：${escapeHtml(String(evidence))}</div>` : ''}</li>`;
  }).join('');

  // 风险短板
  const disItems = (report.disadvantages || []).map((d) => {
    const point = typeof d === 'string' ? d : (d as DisadvantageItem).point;
    const evidence = typeof d === 'string' ? '' : (d as DisadvantageItem).evidence;
    const better = typeof d === 'string' ? '' : (d as DisadvantageItem).better_answer_demo;
    return `<li><b>${escapeHtml(String(point || ''))}</b>${evidence ? `<div class="ev">实证：${escapeHtml(String(evidence))}</div>` : ''}${better ? `<div class="better">💡 满分话术 Coach：${escapeHtml(String(better))}</div>` : ''}</li>`;
  }).join('');

  // 对话回放
  const transcriptHtml = (transcript || []).map((m) => `
    <div class="msg ${m.isUser ? 'user' : 'ai'}">
      <div class="msg-name">${escapeHtml(m.speaker)}</div>
      <div class="msg-text">${escapeHtml(m.text)}</div>
    </div>`).join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI 群面胜任力评估报告</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; background:#f4f7fb; color:#1e293b; line-height:1.7; padding:32px 16px; }
  .container { max-width:860px; margin:0 auto; }
  header.top { background:linear-gradient(135deg,#6366f1,#8b5cf6); color:#fff; border-radius:20px; padding:32px; margin-bottom:24px; }
  header.top h1 { font-size:24px; font-weight:800; letter-spacing:1px; }
  header.top .meta { margin-top:8px; font-size:13px; opacity:.85; }
  .card { background:#fff; border-radius:16px; padding:24px 28px; margin-bottom:20px; box-shadow:0 2px 12px rgba(0,0,0,.04); }
  .card h2 { font-size:16px; font-weight:700; margin-bottom:16px; padding-left:10px; border-left:4px solid #6366f1; }
  .hero { display:flex; align-items:center; justify-content:space-between; }
  .hero .score { font-size:56px; font-weight:900; color:#4338ca; }
  .hero .score small { font-size:16px; color:#94a3b8; font-weight:500; }
  .hero .role { text-align:right; }
  .hero .role .tag { display:inline-block; background:#eef2ff; color:#4338ca; font-weight:700; padding:8px 16px; border-radius:12px; }
  .hero .role .label { font-size:12px; color:#94a3b8; margin-bottom:6px; }
  .dim-row { margin-bottom:14px; }
  .dim-head { display:flex; justify-content:space-between; align-items:baseline; margin-bottom:6px; font-size:14px; }
  .dim-name i { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:8px; }
  .dim-en { color:#94a3b8; font-size:12px; margin-left:6px; }
  .dim-val { font-weight:800; color:#0f172a; }
  .dim-val small { color:#94a3b8; font-weight:500; margin-left:2px; }
  .bar { height:8px; background:#e2e8f0; border-radius:8px; overflow:hidden; }
  .bar-fill { height:100%; border-radius:8px; }
  ul.list { list-style:none; }
  ul.list li { padding:12px 0; border-bottom:1px solid #f1f5f9; }
  ul.list li:last-child { border-bottom:none; }
  ul.list li b { color:#0f172a; }
  .ev { font-size:13px; color:#64748b; margin-top:4px; }
  .better { margin-top:8px; background:#eef2ff; border:1px solid #e0e7ff; color:#4338ca; border-radius:10px; padding:10px 12px; font-size:13px; }
  .advice { font-size:15px; color:#334155; }
  .msg { padding:10px 14px; border-radius:12px; margin-bottom:10px; }
  .msg.user { background:#eef2ff; }
  .msg.ai { background:#f8fafc; }
  .msg-name { font-size:12px; color:#6366f1; font-weight:600; margin-bottom:4px; }
  .msg-text { font-size:14px; color:#334155; }
  .target-banner { background:#eef2ff; border:1px solid #e0e7ff; color:#4338ca; border-radius:12px; padding:12px 16px; font-size:14px; margin-bottom:16px; }
  footer { text-align:center; font-size:12px; color:#94a3b8; margin-top:24px; }
  @media print { body { background:#fff; padding:0; } .card { box-shadow:none; border:1px solid #e2e8f0; } }
</style>
</head>
<body>
<div class="container">
  <header class="top">
    <h1>AI 群面胜任力评估报告</h1>
    <div class="meta">目标岗位：${escapeHtml(positionLabel)}　|　生成时间：${dateStr}　|　训练模式：${mode === 'targeted' ? '专项补差训练' : '常规训练'}</div>
  </header>

  ${targetLabel ? `<div class="target-banner">🎯 本场专项补差目标：<b>${escapeHtml(targetLabel)}</b>，得分 <b>${targetDimension ? (dims[targetDimension] ?? '-') : '-'}</b> / ${getDimensionMeta(targetDimension || '').max}</div>` : ''}

  <div class="card">
    <div class="hero">
      <div class="score">${report.score}<small> / 100</small></div>
      <div class="role"><div class="label">Role Anchor · 角色定位</div><span class="tag">${escapeHtml(report.role_tag || '')}</span></div>
    </div>
  </div>

  <div class="card">
    <h2>四维胜任力评分</h2>
    ${dimBars}
  </div>

  <div class="card">
    <h2>高光时刻（STAR Anchor）</h2>
    <ul class="list">${advItems || '<li>暂无</li>'}</ul>
  </div>

  <div class="card">
    <h2>风险与短板（Risk Areas）</h2>
    <ul class="list">${disItems || '<li>暂无</li>'}</ul>
  </div>

  <div class="card">
    <h2>HRG 迭代建议</h2>
    <p class="advice">${escapeHtml(report.actionable_advice || '')}</p>
  </div>

  <div class="card">
    <h2>会议实录（Chat Transcript）</h2>
    ${transcriptHtml || '<p>暂无</p>'}
  </div>

  <footer>本报告由 AI 群面模拟与胜任力测评系统自动生成 · 仅供个人求职练习参考</footer>
</div>
</body>
</html>`;
}
