"use client";

// 能力雷达图（SVG 手写，无第三方图表依赖，视觉与主站统一）
// 维度数动态：未来新增测评维度，雷达图会自动变成 N 边形，无需改本组件

export type RadarDatum = {
  key: string;
  label: string;
  color: string;
  max: number;
  value: number; // 平均分
};

export default function RadarChart({
  data,
  dark,
}: {
  data: RadarDatum[];
  dark: boolean;
}) {
  const size = 360;
  const cx = size / 2;
  const cy = size / 2;
  const r = 118;
  const n = data.length;
  if (n < 3) return null;

  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const point = (i: number, ratio: number) => ({
    x: cx + r * ratio * Math.cos(angle(i)),
    y: cy + r * ratio * Math.sin(angle(i)),
  });

  const gridLevels = [0.2, 0.4, 0.6, 0.8, 1.0];
  const gridColor = dark ? 'rgba(255,255,255,0.08)' : 'rgba(99,102,241,0.12)';
  const axisColor = dark ? 'rgba(255,255,255,0.10)' : 'rgba(99,102,241,0.15)';
  const labelColor = dark ? '#94a3b8' : '#64748b';

  // 数据多边形
  const dataPolygon = data
    .map((d, i) => {
      const ratio = d.max ? Math.min(d.value / d.max, 1) : 0;
      const p = point(i, ratio);
      return `${p.x},${p.y}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto" role="img" aria-label="能力雷达图">
      {/* 网格环 */}
      {gridLevels.map((lv) => (
        <polygon
          key={lv}
          points={data.map((_, i) => { const p = point(i, lv); return `${p.x},${p.y}`; }).join(' ')}
          fill="none"
          stroke={gridColor}
          strokeWidth={1}
        />
      ))}
      {/* 轴线 */}
      {data.map((_, i) => {
        const p = point(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={axisColor} strokeWidth={1} />;
      })}
      {/* 数据多边形 */}
      <polygon
        points={dataPolygon}
        fill="rgba(99,102,241,0.18)"
        stroke="#6366f1"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      {/* 数据顶点 */}
      {data.map((d, i) => {
        const ratio = d.max ? Math.min(d.value / d.max, 1) : 0;
        const p = point(i, ratio);
        return <circle key={i} cx={p.x} cy={p.y} r={4} fill={d.color} stroke={dark ? '#0b0f19' : '#fff'} strokeWidth={1.5} />;
      })}
      {/* 维度标签 + 分值 */}
      {data.map((d, i) => {
        const lp = point(i, 1.28);
        const vp = point(i, 1.12);
        return (
          <g key={d.key}>
            <text x={lp.x} y={lp.y} textAnchor="middle" dominantBaseline="middle" fontSize={12} fontWeight={600} fill={labelColor}>
              {d.label}
            </text>
            <text x={vp.x} y={vp.y} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight={700} fill={dark ? '#e2e8f0' : '#1e293b'}>
              {d.value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
