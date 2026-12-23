import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context.jsx';
import { itemSelect, lookups, useLoad, withImageUrls } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { ItemGrid } from '../components/ItemCard.jsx';
import { Empty, Loaded, Page } from '../components/ui.jsx';

const SIZE = 12;
const SORTS = { newest: ['created_at', false], oldest: ['created_at', true], date: ['event_date', false], title: ['title', true] };

export default function Browse({ type }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) || '';
  const [term, setTerm] = useState(get('q'));
  const page = Math.max(1, Number(get('page')) || 1);
  const meta = useLoad(lookups);

  const set = (key, value) => setParams((p) => {
    value ? p.set(key, value) : p.delete(key);
    if (key !== 'page') p.delete('page');
    return p;
  }, { replace: true });

  useEffect(() => { const t = setTimeout(() => { if (term !== get('q')) set('q', term); }, 350); return () => clearTimeout(t); }, [term]); // eslint-disable-line

  const q = useLoad(async () => {
    let query = supabase.from('items').select(itemSelect(Boolean(user)), { count: 'exact' }).eq('type', type)
      .in('status', get('returned') ? ['returned'] : ['active']);
    if (!get('returned')) query = query.gt('expires_at', new Date().toISOString());
    if (get('q').trim()) query = query.textSearch('search', get('q'), { type: 'websearch', config: 'english' });
    for (const key of ['category_id', 'location_id', 'faculty_id']) if (get(key)) query = query.eq(key, get(key));
    if (get('from')) query = query.gte('event_date', get('from'));
    if (get('to')) query = query.lte('event_date', get('to'));
    const [col, ascending] = SORTS[get('sort')] || SORTS.newest;
    const { data, error, count } = await query.order(col, { ascending }).range((page - 1) * SIZE, page * SIZE - 1);
    if (error) throw error;
    return { items: await withImageUrls(data), count };
  }, [type, user?.id, params.toString()]);

  const Select = ({ name, label, options }) => (
    <select className="input" aria-label={label} value={get(name)} onChange={(e) => set(name, e.target.value)}>
      <option value="">{label}</option>{options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );

  return (
    <Page title={type === 'lost' ? 'Lost items' : 'Found items'}
      sub={type === 'lost' ? 'Seen one of these? Open it and report what you found.' : 'Think one is yours? Open it and submit a claim.'}
      action={<Link to={`/report/${type}`} className="btn-green">Report {type} item</Link>}>
      <div className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input className="input lg:col-span-2" aria-label="Search" placeholder="Search name or description" value={term} onChange={(e) => setTerm(e.target.value)} maxLength={80} />
        {Select({ name: 'category_id', label: 'All categories', options: meta.data?.categories })}
        {Select({ name: 'location_id', label: 'All locations', options: meta.data?.locations })}
        {Select({ name: 'faculty_id', label: 'All faculties', options: meta.data?.faculties })}
        <label className="flex items-center gap-2 text-sm">From<input type="date" className="input" value={get('from')} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm">To<input type="date" className="input" value={get('to')} onChange={(e) => set('to', e.target.value)} /></label>
        <select className="input" aria-label="Sort by" value={get('sort') || 'newest'} onChange={(e) => set('sort', e.target.value)}>
          <option value="newest">Newest reports</option><option value="oldest">Oldest reports</option><option value="date">Latest {type} date</option><option value="title">Name A–Z</option>
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(get('returned'))} onChange={(e) => set('returned', e.target.checked ? '1' : '')} />Show returned items</label>
        <button className="btn-ghost" onClick={() => { setTerm(''); setParams({}); }}>Clear filters</button>
      </div>
      <Loaded q={q}>{({ items, count }) => {
        const pages = Math.max(1, Math.ceil(count / SIZE));
        return items.length ? (
          <>
            <p className="muted mb-3">{count} result{count === 1 ? '' : 's'}</p>
            <ItemGrid items={items} />
            {pages > 1 && (
              <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-3">
                <button className="btn-ghost" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Previous</button>
                <span className="muted">Page {page} of {pages}</span>
                <button className="btn-ghost" disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Next</button>
              </nav>
            )}
          </>
        ) : <Empty title="Nothing matches">Try fewer filters or different words.</Empty>;
      }}</Loaded>
    </Page>
  );
}
