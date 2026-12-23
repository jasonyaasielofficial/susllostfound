import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useToast } from '../context.jsx';
import { unwrap, useLoad } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { Empty, fmtDateTime, Loaded, Page } from '../components/ui.jsx';

export default function Notifications() {
  const { attempt } = useToast();
  const q = useLoad(async () => unwrap(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100)));
  const change = (fn) => attempt(async () => { unwrap(await fn()); await q.reload(); window.dispatchEvent(new Event('notifications-changed')); });
  const markRead = (id) => {
    let query = supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    if (id) query = query.eq('id', id);
    return change(() => query);
  };
  return (
    <Page narrow title="Notifications" action={q.data?.some((n) => !n.read_at) && <button className="btn-ghost" onClick={() => markRead()}>Mark all read</button>}>
      <Loaded q={q}>{(list) => list.length ? (
        <ul className="space-y-2">{list.map((n) => (
          <li key={n.id} className={`card flex items-start gap-3 ${n.read_at ? 'opacity-70' : 'border-l-4 !border-l-leaf-500'}`}>
            <Link to={n.link || '#'} className="flex-1" onClick={() => !n.read_at && markRead(n.id)}>
              <p className="font-semibold">{n.title}</p>{n.body && <p className="text-sm">{n.body}</p>}<p className="muted mt-1">{fmtDateTime(n.created_at)}</p>
            </Link>
            <button aria-label="Delete notification" className="p-1 text-slate-400 hover:text-red-600" onClick={() => change(() => supabase.from('notifications').delete().eq('id', n.id))}><Trash2 size={16} /></button>
          </li>))}</ul>
      ) : <Empty title="You're all caught up">Claim updates, matches and announcements appear here.</Empty>}</Loaded>
    </Page>
  );
}
