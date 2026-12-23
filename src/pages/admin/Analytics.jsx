import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { unwrap, useLoad } from '../../lib/api.js';
import { supabase } from '../../lib/supabase.js';
import { Empty, Loaded } from '../../components/ui.jsx';

const tooltip = { contentStyle: { borderRadius: 12, border: 'none', background: '#0b1a3a', color: '#fff' }, itemStyle: { color: '#fff' }, cursor: { fill: 'rgba(100,116,139,.12)' } };

function Chart({ title, data, label, value = 'count', horizontal, color }) {
  return (
    <div className="card">
      <h2 className="mb-3 font-bold">{title}</h2>
      {!data?.some((d) => d[value] > 0) ? <Empty title="No data yet" /> : (
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'}>
            <CartesianGrid stroke="#94a3b833" vertical={Boolean(horizontal)} horizontal={!horizontal} />
            {horizontal
              ? <><XAxis type="number" allowDecimals={false} stroke="#94a3b8" fontSize={12} /><YAxis type="category" dataKey={label} width={130} stroke="#94a3b8" fontSize={12} /></>
              : <><XAxis dataKey={label} stroke="#94a3b8" fontSize={11} /><YAxis allowDecimals={false} width={30} stroke="#94a3b8" fontSize={12} /></>}
            <Tooltip {...tooltip} />
            <Bar dataKey={value} fill={color} radius={horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export default function Analytics() {
  const q = useLoad(async () => unwrap(await supabase.rpc('admin_analytics')));
  return (
    <Loaded q={q}>{(d) => (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[['Lost reports', d.totals.lost], ['Found reports', d.totals.found], ['Items recovered', d.totals.returned], ['Pending claims', d.pending_claims], ['Lost items recovered', `${d.recovery_pct}%`]].map(([label, n]) => (
            <div key={label} className="card"><p className="muted">{label}</p><p className="font-display text-2xl font-extrabold">{n}</p></div>))}
        </div>
        <Chart title="Monthly recoveries (last 12 months)" data={d.monthly} label="month" value="recovered" color="#23975f" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Chart title="Most frequently lost categories" data={d.top_categories} label="name" horizontal color="#3a5f9e" />
          <Chart title="Common lost-item locations" data={d.top_locations} label="name" horizontal color="#3a5f9e" />
        </div>
      </div>
    )}</Loaded>
  );
}
