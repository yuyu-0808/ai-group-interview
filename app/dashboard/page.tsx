"use client";

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import RadarChart from '@/components/RadarChart';
import LineChart, { type LineSeries, type SessionInfo } from '@/components/LineChart';
import type { DiagnosisResult, DimensionStat } from '@/lib/diagnosis';
import type { TrainingRecord } from '@/lib/types';
import { buildReportHtml } from '@/lib/reportHtml';
import { getDimensionMeta } from '@/lib/dimensions';

type DashboardData = {
  records: TrainingRecord[];
  diagnosis: DiagnosisResult;
};

function fmtDuration(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  return `${h} 小时 ${m % 60} 分`;
}

function fmtDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function Dashboard() {
  const [dark, setDark] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/growth');
      const json = await res.json();
      if (res.ok) {
        setData(json);
      } else {
        setError(json.error || '加载失败');
      }
    } catch (e: any) {
      setError(e.message || '无法连接后端');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleClear = async () => {
    try {
      await fetch('/api/growth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear_records' }),
      });
      setConfirmClear(false);
      await load();
    } catch (e: any) {
      setError(e.message || '清空失败');
    }
  };

  const theme = {
    bgRoot: dark ? 'bg-[#080B12] text-slate-100' : 'bg-[#F4F7FB] text-slate-800',
    glowTop: dark ? 'bg-indigo-900/20' : 'bg-blue-300/30',
    glowBottom: dark ? 'bg-purple-900/10' : 'bg-indigo-300/20',
    header: dark ? 'border-white/5 bg-white/[0.02]' : 'border-slate-200/60 bg-white/70 shadow-sm',
    card: dark ? 'border-white/5 bg-white/[0.02]' : 'border-slate-200/60 bg-white/70 shadow-sm',
    titleText: dark ? 'from-white to-slate-400' : 'from-slate-800 to-slate-500',
    mainText: dark ? 'text-white' : 'text-slate-900',
    subText: dark ? 'text-slate-400' : 'text-slate-500',
    labelText: dark ? 'text-slate-500' : 'text-slate-400',
  };

  const d = data?.diagnosis;
  const records = data?.records || [];

  // 折线图数据
  const lineSeries: LineSeries[] = (d?.dimensionStats || []).map((s) => ({
    key: s.key,
    label: s.label,
    color: s.color,
    values: s.series,
    max: s.max,
  }));
  const sessions: SessionInfo[] = records.map((r, i) => ({
    time: r.started_at ? new Date(r.started_at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) : `第${i + 1}场`,
    total: r.total_score,
    role: r.role_tag,
    dims: r.dimensions,
    mode: r.mode,
  }));

  const targetDim = d?.weaknesses?.[0]?.key || '';

  // 生成某场训练的 HTML 报告
  const buildHtml = (r: TrainingRecord) => buildReportHtml(
    {
      score: r.total_score,
      role_tag: r.role_tag,
      dimensions: r.dimensions,
      advantages: r.advantages || [],
      disadvantages: r.disadvantages || [],
      actionable_advice: r.actionable_advice || '',
    },
    r.transcript || [],
    r.position_label,
    r.mode,
    r.target_dimension ?? null
  );

  // 新标签页回看完整报告
  const openReport = (r: TrainingRecord) => {
    const blob = new Blob([buildHtml(r)], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  // 下载 HTML 报告
  const downloadReport = (r: TrainingRecord) => {
    const blob = new Blob([buildHtml(r)], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AI群面评估报告_${(r.started_at || r.created_at || '').slice(0, 10)}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: `
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${dark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)'}; border-radius: 10px; }
      `}} />

      <div className={`relative flex h-screen w-screen flex-col font-sans overflow-hidden transition-colors duration-700 ${theme.bgRoot}`}>
        {/* 环境光晕 */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          <div className={`absolute -top-[40%] -left-[20%] w-[80%] h-[80%] rounded-full blur-[120px] ${theme.glowTop}`} />
          <div className={`absolute bottom-[10%] -right-[10%] w-[50%] h-[50%] rounded-full blur-[100px] ${theme.glowBottom}`} />
        </div>

        {/* Header */}
        <header className={`relative z-10 flex h-16 items-center justify-between border-b px-6 backdrop-blur-xl ${theme.header}`}>
          <div className="flex items-center gap-3">
            <Link href="/" className={`flex h-9 items-center gap-2 rounded-xl border px-3 text-sm transition-all ${dark ? 'border-white/10 text-slate-300 hover:bg-white/10' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
              返回训练
            </Link>
            <h1 className={`font-semibold tracking-wide text-base bg-gradient-to-r bg-clip-text text-transparent ${theme.titleText}`}>
              成长看板 Growth Dashboard
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => { setConfirmClear(true); }}
              className={`text-xs rounded-lg border px-3 py-1.5 transition-colors ${dark ? 'border-white/10 text-slate-400 hover:text-rose-400 hover:border-rose-500/30' : 'border-slate-200 text-slate-400 hover:text-rose-500'}`}
            >
              清空数据
            </button>
            <button
              onClick={() => setDark(!dark)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${dark ? 'border-white/10 bg-white/10 text-amber-300' : 'border-slate-200 bg-white text-indigo-500'}`}
            >
              {dark ? '☀' : '☾'}
            </button>
          </div>
        </header>

        {/* Body */}
        <main className="relative z-10 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl p-6 space-y-6">
            {loading ? (
              <div className={`py-24 text-center text-sm ${theme.subText}`}>正在加载成长数据...</div>
            ) : error ? (
              <div className={`rounded-2xl border p-10 text-center ${theme.card}`}>
                <p className={`text-rose-500 mb-4`}>⚠️ {error}</p>
                <button onClick={load} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white hover:bg-indigo-500">重试</button>
              </div>
            ) : !d?.hasData ? (
              <div className={`rounded-3xl border p-16 text-center ${theme.card}`}>
                <div className="text-5xl mb-6 opacity-80">📈</div>
                <h2 className={`text-2xl font-bold mb-3 ${theme.mainText}`}>还没有训练数据</h2>
                <p className={`text-sm mb-8 ${theme.subText}`}>完成第一场群面并生成评估报告后，这里会自动生成你的能力雷达图、成长曲线与短板诊断。</p>
                <Link href="/" className="inline-block rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white hover:bg-indigo-500 shadow-[0_0_20px_rgba(99,102,241,0.3)]">
                  🚀 去训练第一场
                </Link>
              </div>
            ) : (
              <>
                {/* 顶部核心成长数据 */}
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatCard dark={dark} label="累计训练场次" value={`${d.totalSessions} 场`} icon="🎯" />
                  <StatCard dark={dark} label="累计训练时长" value={fmtDuration(d.totalDurationSeconds)} icon="⏱️" />
                  <StatCard dark={dark} label="综合平均分" value={`${d.totalScoreAvg}`} sub="/ 100" icon="💯" />
                  <div className={`rounded-2xl border p-5 ${theme.card}`}>
                    <div className={`text-xs mb-3 ${theme.labelText}`}>各维度累计提分</div>
                    <div className="space-y-2">
                      {d.dimensionStats.map((s) => (
                        <div key={s.key} className="flex items-center justify-between text-sm">
                          <span className={`flex items-center gap-2 ${theme.subText}`}>
                            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                            {s.label}
                          </span>
                          <span className={`font-bold ${s.improvement >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {s.improvement >= 0 ? '+' : ''}{s.improvement}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                {/* 短板诊断 */}
                <section className={`rounded-2xl border p-6 ${theme.card}`}>
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-2 w-2 rounded-full bg-indigo-500" />
                    <h3 className={`font-bold ${theme.mainText}`}>短板诊断 · 教练视角</h3>
                  </div>
                  <p className={`text-[15px] leading-relaxed mb-5 ${theme.mainText}`}>{d.coachDiagnosis}</p>

                  {d.weaknesses.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-5">
                      {d.weaknesses.map((w) => (
                        <span key={w.key} className={`rounded-full border px-3 py-1 text-xs ${dark ? 'bg-rose-500/10 border-rose-500/30 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-600'}`}>
                          短板 · {w.label}：{w.reason}
                        </span>
                      ))}
                    </div>
                  )}

                  {d.coachAdvice.length > 0 && (
                    <ul className={`space-y-2 mb-6 text-sm ${theme.subText}`}>
                      {d.coachAdvice.map((a, i) => (
                        <li key={i} className="flex gap-2"><span className="text-indigo-500">▸</span><span>{a}</span></li>
                      ))}
                    </ul>
                  )}

                  <Link
                    href={`/?mode=targeted&target=${targetDim}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-all"
                  >
                    ⚡ 针对短板开练
                    {d.weaknesses[0] && <span className="opacity-80">（{d.weaknesses[0].label}）</span>}
                  </Link>
                </section>

                {/* 图表区 */}
                <section className="grid lg:grid-cols-2 gap-6">
                  {/* 雷达图 */}
                  <div className={`rounded-2xl border p-6 ${theme.card}`}>
                    <h3 className={`font-bold mb-1 ${theme.mainText}`}>能力雷达图</h3>
                    <p className={`text-xs mb-4 ${theme.labelText}`}>当前各维度平均水平（满分 25）</p>
                    <RadarChart
                      dark={dark}
                      data={d.dimensionStats.map((s: DimensionStat) => ({ key: s.key, label: s.label, color: s.color, max: s.max, value: s.average }))}
                    />
                  </div>

                  {/* 折线图 */}
                  <div className={`rounded-2xl border p-6 ${theme.card}`}>
                    <div className="flex items-center justify-between mb-1">
                      <h3 className={`font-bold ${theme.mainText}`}>成长曲线</h3>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          onClick={() => setSelectedKey(null)}
                          className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${selectedKey === null ? 'bg-indigo-600 text-white' : dark ? 'text-slate-400 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'}`}
                        >
                          全部
                        </button>
                        {d.dimensionStats.map((s) => (
                          <button
                            key={s.key}
                            onClick={() => setSelectedKey(selectedKey === s.key ? null : s.key)}
                            className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${selectedKey === s.key ? 'bg-indigo-600 text-white' : dark ? 'text-slate-400 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'}`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className={`text-xs mb-4 ${theme.labelText}`}>鼠标悬停查看单场详情</p>
                    <LineChart dark={dark} series={lineSeries} sessions={sessions} selectedKey={selectedKey} />
                  </div>
                </section>

                {/* 阶段总结 */}
                <section className={`rounded-2xl border p-6 ${theme.card}`}>
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-2 w-2 rounded-full bg-emerald-500" />
                    <h3 className={`font-bold ${theme.mainText}`}>阶段性成长总结</h3>
                  </div>
                  <p className={`text-[15px] leading-relaxed ${theme.subText}`}>{d.phaseSummary}</p>
                </section>

                {/* 历史训练报告 */}
                <section className={`rounded-2xl border p-6 ${theme.card}`}>
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-2 w-2 rounded-full bg-indigo-500" />
                    <h3 className={`font-bold ${theme.mainText}`}>历史训练报告</h3>
                    <span className={`text-xs ${theme.labelText}`}>回看在浏览器新标签页打开完整报告，下载保存为 HTML 文件</span>
                  </div>
                  <div className="space-y-3">
                    {[...records].reverse().map((r) => (
                      <div key={r.id} className={`flex flex-wrap items-center gap-4 rounded-xl border p-4 ${dark ? 'border-white/5 bg-white/[0.02]' : 'border-slate-200/60 bg-white/60'}`}>
                        <div className="flex-1 min-w-[220px]">
                          <div className={`text-sm font-semibold ${theme.mainText}`}>{r.position_label} · {r.role_tag || '—'}</div>
                          <div className={`text-xs mt-1 ${theme.subText}`}>
                            {fmtDate(r.started_at || r.created_at)} · {r.mode === 'targeted' ? '⚡ 专项补差' : '常规训练'}
                            {r.target_dimension ? ` · 目标：${getDimensionMeta(r.target_dimension).label}` : ''}
                          </div>
                        </div>
                        <div className={`text-2xl font-black ${theme.mainText}`}>
                          {r.total_score}
                          <span className="text-xs font-normal text-slate-400"> 分</span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={() => openReport(r)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${dark ? 'border-white/10 text-slate-300 hover:bg-white/10' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                          >
                            👁 回看
                          </button>
                          <button
                            onClick={() => downloadReport(r)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${dark ? 'border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/10' : 'border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100'}`}
                          >
                            ⬇ 下载
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>
        </main>
      </div>

      {/* 清空确认弹窗 */}
      {confirmClear && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-md">
          <div className={`w-full max-w-sm rounded-3xl border p-8 ${dark ? 'bg-[#0B0F19] border-white/10' : 'bg-white border-slate-200'}`}>
            <h3 className={`text-lg font-bold mb-3 ${theme.mainText}`}>清空全部训练数据？</h3>
            <p className={`text-sm mb-6 ${theme.subText}`}>所有历史记录、诊断与成长曲线将被删除，且无法恢复。</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmClear(false)} className={`rounded-xl px-5 py-2 text-sm ${theme.subText}`}>取消</button>
              <button onClick={handleClear} className="rounded-xl bg-rose-500 px-5 py-2 text-sm font-bold text-white hover:bg-rose-600">确认清空</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function StatCard({ dark, label, value, sub, icon }: { dark: boolean; label: string; value: string; sub?: string; icon: string }) {
  return (
    <div className={`rounded-2xl border p-5 ${dark ? 'border-white/5 bg-white/[0.02]' : 'border-slate-200/60 bg-white/70 shadow-sm'}`}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-base">{icon}</span>
        <span className={`text-xs ${dark ? 'text-slate-500' : 'text-slate-400'}`}>{label}</span>
      </div>
      <div className={`flex items-baseline gap-1 text-2xl font-black ${dark ? 'text-white' : 'text-slate-900'}`}>
        {value}
        {sub && <span className="text-sm font-bold text-indigo-500">{sub}</span>}
      </div>
    </div>
  );
}
