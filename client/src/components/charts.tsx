import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { STATUS_COLOR } from '../lib/format';
import type { GroupProgress, StreamCounts } from '../lib/types';

const tooltipStyle = { borderRadius: 8, border: '1px solid #e5e7eb', fontSize: 12 };

export function StatusDonut({ data, height = 260, onSlice }: { data: { status: string; count: number }[]; height?: number; onSlice?: (s: string) => void }) {
  const rows = data.filter((d) => d.count > 0);
  const total = rows.reduce((n, d) => n + d.count, 0);
  return (
    <div style={{ position: 'relative' }}>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={rows} dataKey="count" nameKey="status" innerRadius="58%" outerRadius="82%" paddingAngle={1.5}
            onClick={(d: any) => onSlice?.(d.status)} style={{ cursor: onSlice ? 'pointer' : 'default' }}>
            {rows.map((d) => <Cell key={d.status} fill={STATUS_COLOR[d.status] || '#94a3b8'} />)}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} formatter={(v: number, n: string) => [`${v} (${Math.round((v / (total || 1)) * 100)}%)`, n]} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
      <div style={{ position: 'absolute', top: height / 2 - 30, left: 0, right: 0, textAlign: 'center', pointerEvents: 'none' }}>
        <div style={{ fontSize: 24, fontWeight: 700 }}>{total}</div>
        <div className="small muted">APIs</div>
      </div>
    </div>
  );
}

const SERIES = [
  { key: 'completed', label: 'Completed', color: STATUS_COLOR.Completed },
  { key: 'inProgress', label: 'In Progress', color: STATUS_COLOR['In Progress'] },
  { key: 'pending', label: 'Pending', color: STATUS_COLOR.Pending },
  { key: 'blocked', label: 'Blocked', color: STATUS_COLOR.Blocked },
  { key: 'other', label: 'Other (Exist / N.R. / N.A.)', color: '#a5b4fc' },
];

export function GroupStackChart({ data, height = 280, horizontal, onBar }: { data: GroupProgress[]; height?: number; horizontal?: boolean; onBar?: (name: string) => void }) {
  const h = horizontal ? Math.max(height, data.length * 30 + 60) : height;
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: horizontal ? 10 : -10, right: 10, top: 6 }}
        onClick={(e: any) => e?.activeLabel && onBar?.(e.activeLabel)} style={{ cursor: onBar ? 'pointer' : 'default' }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
        {horizontal ? <>
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
          <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
        </> : <>
          <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        </>}
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#f1f5f9' }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        {SERIES.map((s) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={s.color} maxBarSize={44} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

const STREAM_SERIES = [
  { key: 'completed', label: 'Completed', color: STATUS_COLOR.Completed },
  { key: 'inProgress', label: 'In Progress', color: STATUS_COLOR['In Progress'] },
  { key: 'pending', label: 'Pending', color: STATUS_COLOR.Pending },
  { key: 'blocked', label: 'Blocked', color: STATUS_COLOR.Blocked },
  { key: 'notRequired', label: 'Not Required', color: STATUS_COLOR['Not Required'] },
  { key: 'other', label: 'Other', color: '#cbd5e1' },
];

export function StreamChart({ streams, height = 260 }: { streams: { name: string; counts: StreamCounts }[]; height?: number }) {
  const data = STREAM_SERIES.map((s) => ({ name: s.label, color: s.color, ...Object.fromEntries(streams.map((st) => [st.name, (st.counts as any)[s.key]])) }));
  const colors = ['#2563eb', '#0ea5e9', '#7c3aed'];
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -10, right: 10, top: 6 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
        <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#f1f5f9' }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        {streams.map((s, i) => <Bar key={s.name} dataKey={s.name} fill={colors[i % colors.length]} radius={[4, 4, 0, 0]} maxBarSize={38} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}
