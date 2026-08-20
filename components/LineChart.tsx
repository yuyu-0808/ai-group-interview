"use client";

import { useRef, useState } from 'react';

// 四维得分折线图（SVG 手写）：支持多维度对比 + 单维筛选 + hover 查看单场详情

export type LineSeries = {
  key: string;
  label: string;
  color: string;
  values: number[]; // 每场得分（按场次顺序）
  max: number;
};

export type SessionInfo = {
  time: string;
  total: number;
  role: string;
  dims: Record<string, number>;
  mode: string;
};

const W = 680;
const H = 320;
const L = 46;
const R = 22;
const T = 20;
const B = 34;
const PLOT_W = W - L - R;
const PLOT_H = H - T - B;

export default function LineChart({
  series,
  sessions,
  selectedKey,
  dark,
}: {
  series: LineSeries[];
  sessions: SessionInfo[];
  selectedKey: string | null;
  dark: boolean;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const n = sessions.length;
  const activeSeries = selectedKey ? series.filter((s) => s.key === selectedKey) : series;
  if (n === 0) {
    return <div className={`text-sm py-16 text-center ${dark ? 'text-slate-500' : 'text-slate-400'}`}>暂无训练数据</div>;
  }

  const allMax = activeSeries.reduce((m, s) => Math.max(m, ...s.values), 0);
  const yMax = Math.max(25, Math.ceil((allMax || 25) / 5) * 5);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((p) => Math.round(yMax * p));

  const x = (i: number) => (n === 1 ? L + PLOT_W / 2 : L + (i / (n - 1)) * PLOT_W);
  const y = (v: number) => T + (1 - v / yMax) * PLOT_H;

  const gridColor = dark ? 'rgba(255,255,255,0.07)' : 'rgba(99,102,241,0.10)';
  const axisLabel = dark ? '#64748b' : '#94a3b8';
  const tickLabel = dark ? '#475569' : '#cbd5e1';

  function handleMove(e: React.MouseEvent) {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const viewX = ((e.clientX - rect.left) / rect.width) * W;
    let idx = Math.round(((viewX - L) / PLOT_W) * (n - 1));
    idx = Math.max(0, Math.min(n - 1, idx));
    setHover(idx);
  }

  const hoverX = hover != null ? x(hover) : 0;
  const tooltipLeft = hoverX > W / 2;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto select-none"
      onMouseMove={handleMove}
      onMouseLeave={() => setHover(null)}
    >
      {/* 水平网格 + y 刻度 */}
      {yTicks.map((tv) => (
        <g key={tv}>
          <line x1={L} y1={y(tv)} x2={W - R} y2={y(tv)} stroke={gridColor} strokeWidth={1} />
          <text x={L - 8} y={y(tv)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill={tickLabel}>
            {tv}
          </text>
        </g>
      ))}
      {/* x 轴场次标签 */}
      {sessions.map((s, i) => (
        <text
          key={i}
          x={x(i)}
          y={H - 10}
          textAnchor="middle"
          fontSize={10.5}
          fill={axisLabel}
        >
          {n <= 8 ? `第${i + 1}场` : (i + 1).toString()}
        </text>
      ))}

      {/* hover 竖线 */}
      {hover != null && (
        <line x1={hoverX} y1={T} x2={hoverX} y2={H - B} stroke={dark ? 'rgba(255,255,255,0.35)' : 'rgba(99,102,241,0.4)'} strokeWidth={1} strokeDasharray="3 3" />
      )}

      {/* 折线 */}
      {activeSeries.map((s) => (
        <g key={s.key}>
          <polyline
            points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
            fill="none"
            stroke={s.color}
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {s.values.map((v, i) => (
            <circle
              key={i}
              cx={x(i)}
              cy={y(v)}
              r={hover === i ? 5 : 3}
              fill={s.color}
              stroke={dark ? '#0b0f19' : '#fff'}
              strokeWidth={1.5}
            />
          ))}
        </g>
      ))}

      {/* hover 详情 tooltip */}
      {hover != null && sessions[hover] && (
        <g transform={`translate(${tooltipLeft ? hoverX - 176 : hoverX + 14}, ${T + 4})`}>
          <rect x={0} y={0} width={162} height={46 + series.length * 20} rx={10} fill={dark ? '#1e293b' : '#ffffff'} stroke={dark ? 'rgba(255,255,255,0.15)' : 'rgba(99,102,241,0.25)'} />
          <text x={12} y={20} fontSize={12} fontWeight={700} fill={dark ? '#e2e8f0' : '#1e293b'}>
            第 {hover + 1} 场 · {sessions[hover].time}
          </text>
          <text x={12} y={40} fontSize={11} fill={dark ? '#94a3b8' : '#64748b'}>
            总分 {sessions[hover].total} · {sessions[hover].role}
          </text>
          {series.map((s, i) => (
            <g key={s.key}>
              <circle cx={16} cy={58 + i * 20} r={3.5} fill={s.color} />
              <text x={26} y={62 + i * 20} fontSize={11.5} fill={dark ? '#cbd5e1' : '#334155'}>
                {s.label} {sessions[hover].dims[s.key] ?? '-'}
              </text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}
