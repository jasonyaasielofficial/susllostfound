import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth, useToast } from '../context.jsx';
import { itemSelect, lookups, unwrap, useLoad, withImageUrls } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { ItemGrid } from '../components/ItemCard.jsx';
import { Badge, Empty, fmtDate, Loaded, Page } from '../components/ui.jsx';

export default function Dashboard() {
  const { user, profile } = useAuth();
  const [tab, setTab] = useState('lost');
  const q = useLoad(async () => {
    const [items, claims, notes] = await Promise.all([
      supabase.from('items').select(itemSelect(true)).eq('reporter_id', user.id).neq('status', 'removed').order('created_at', { ascending: false }).then(unwrap).then(withImageUrls),
      supabase.from('claims').select('id,status,created_at,item:items!claims_item_id_fkey(title)').eq('claimant_id', user.id).order('created_at', { ascending: false }).then(unwrap),
      supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(4).then(unwrap),
    ]);
    return { items, claims, notes };
  }, [user.id]);
  const tabs = [['lost', 'My lost items'], ['found', 'My found items'], ['claims', 'My claims']];

  return (
    <Page title={`Hello, ${profile?.full_name.split(' ')[0] ?? ''}`} sub={profile?.email}
      action={<div className="flex flex-wrap gap-2"><Link className="btn-ghost" to="/profile">Profile</Link><Link className="btn-primary" to="/report/lost">Report lost</Link><Link className="btn-green" to="/report/found">Report found</Link></div>}>
      <Loaded q={q}>{({ items, claims, notes }) => (
        <>
          {notes.length > 0 && (
            <div className="card mb-6">
              <div className="mb-2 flex justify-between"><h2 className="font-bold">Notifications</h2><Link className="link text-sm" to="/notifications">See all</Link></div>
              {notes.map((n) => <Link key={n.id} to={n.link || '/notifications'} className="flex justify-between gap-3 py-1.5 text-sm">
                <span className={n.read_at ? '' : 'font-semibold'}>{n.title}</span><span className="muted shrink-0">{fmtDate(n.created_at)}</span></Link>)}
            </div>
          )}
          <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto">
            {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`btn whitespace-nowrap ${tab === k ? 'bg-navy-800 text-white dark:bg-leaf-600' : 'hover:bg-slate-200 dark:hover:bg-white/10'}`}>{label}</button>)}
          </div>
          {(tab === 'lost' || tab === 'found') && (items.some((i) => i.type === tab)
            ? <ItemGrid items={items.filter((i) => i.type === tab)} />
            : <Empty title={`You have no ${tab} reports`}><Link className="link" to={`/report/${tab}`}>Create one</Link></Empty>)}
          {tab === 'claims' && (claims.length
            ? <div className="card divide-y divide-slate-100 dark:divide-white/10">{claims.map((c) => (
                <Link key={c.id} to={`/claims/${c.id}`} className="flex items-center justify-between gap-3 py-3">
                  <span><span className="font-semibold">{c.item?.title}</span><span className="muted block">{fmtDate(c.created_at)}</span></span><Badge value={c.status} /></Link>))}</div>
            : <Empty title="No claims yet"><Link className="link" to="/found">Browse found items</Link></Empty>)}
        </>
      )}</Loaded>
    </Page>
  );
}
