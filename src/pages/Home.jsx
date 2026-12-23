import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardList, HandHeart, Megaphone, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context.jsx';
import { itemSelect, unwrap, useLoad, withImageUrls } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { ItemGrid } from '../components/ItemCard.jsx';
import { Empty, fmtDate, Loaded } from '../components/ui.jsx';

const STEPS = [
  [ClipboardList, 'Report', 'Post what you lost or found, with a photo, place and date.'],
  [Search, 'Match', 'Search the listings. We also alert you to likely matches.'],
  [ShieldCheck, 'Verify', 'Claim a found item by answering questions only the owner would know.'],
  [HandHeart, 'Return', 'Arrange collection and both confirm the handover.'],
];

function Recent({ type }) {
  const { user } = useAuth();
  const q = useLoad(async () => withImageUrls(unwrap(await supabase.from('items').select(itemSelect(Boolean(user)))
    .eq('type', type).eq('status', 'active').gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false }).limit(4))), [type, user?.id]);
  return (
    <section className="wrap mt-12">
      <div className="mb-4 flex items-end justify-between">
        <h2 className="text-xl font-bold">Recently reported {type} items</h2><Link className="link text-sm" to={`/${type}`}>View all</Link>
      </div>
      <Loaded q={q}>{(items) => items.length ? <ItemGrid items={items} />
        : <Empty title={`No ${type} items yet`}><Link className="link" to={`/report/${type}`}>Report one</Link></Empty>}</Loaded>
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [type, setType] = useState('found');
  const stats = useLoad(async () => unwrap(await supabase.rpc('public_stats')));
  const news = useLoad(async () => unwrap(await supabase.from('announcements').select('*').eq('is_published', true)
    .order('created_at', { ascending: false }).limit(3)));

  return (
    <div className="fade-in">
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 pb-20 pt-12 text-white sm:pt-14">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-leaf-500/10 blur-3xl" />
        <div className="wrap relative z-10 grid items-center gap-12 lg:grid-cols-[1.1fr_.9fr]">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-leaf-300">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-leaf-300" />A Personal Project · For the SUSL community
            </p>
            <h1 className="max-w-2xl text-4xl font-extrabold !text-white sm:text-5xl sm:leading-tight">Lost It? Find It. Return It.</h1>
            <p className="mt-4 max-w-xl leading-relaxed text-navy-100">One place for students and staff to report belongings, search what has been found and get it back safely.</p>
            <form role="search" className="mt-8 flex max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-2xl shadow-navy-950/20 sm:flex-row dark:bg-navy-900"
              onSubmit={(e) => { e.preventDefault(); navigate(`/${type}?q=${encodeURIComponent(term.trim())}`); }}>
              <select aria-label="Search in" className="input sm:!w-40" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="found">Found items</option><option value="lost">Lost items</option>
              </select>
              <input aria-label="Search words" className="input" placeholder="Try “calculator” or “student ID”" value={term} onChange={(e) => setTerm(e.target.value)} maxLength={80} />
              <button className="btn-green"><Search size={17} />Search</button>
            </form>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/report/lost" className="btn bg-white text-navy-900 hover:bg-navy-50">I lost something</Link>
              <Link to="/report/found" className="btn border border-white/30 hover:bg-white/10">I found something</Link>
            </div>
          </div>
          <div aria-hidden="true" className="relative mx-auto hidden w-full max-w-md lg:block">
            <div className="absolute -inset-8 rounded-full bg-leaf-400/10 blur-3xl" />
            <div className="relative rounded-3xl border border-white/15 bg-white/[0.06] p-5 shadow-2xl backdrop-blur-sm sm:p-6">
              <img src="/logo.png" alt="" className="mx-auto w-full max-w-[18rem] rounded-2xl shadow-2xl shadow-black/25" />
              <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-center">
                <p className="text-sm font-semibold text-white">A little help goes a long way</p>
                <p className="mt-1 text-xs text-navy-100">One place to reconnect people with their things.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="wrap relative z-10 -mt-10 grid gap-3 sm:grid-cols-3">
        {[['lost', 'Lost reports'], ['found', 'Found reports'], ['returned', 'Successfully returned']].map(([key, label]) => (
          <div key={key} className="card text-center shadow-md shadow-slate-900/5 dark:shadow-black/10">
            <p className="font-display text-3xl font-extrabold text-navy-800 dark:text-white">{stats.error ? '–' : stats.data?.[key] ?? '…'}</p>
            <p className="muted">{label}</p>
          </div>
        ))}
      </section>

      {news.data?.length > 0 && (
        <section className="wrap mt-10">
          <h2 className="mb-4 flex items-center gap-2 text-xl font-bold"><Megaphone size={20} className="text-leaf-500" />Announcements</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {news.data.map((a) => (
              <article key={a.id} className="card"><h3 className="font-bold">{a.title}</h3>
                <p className="mt-1 whitespace-pre-line text-sm">{a.body}</p><p className="muted mt-3">{fmtDate(a.created_at)}</p></article>
            ))}
          </div>
        </section>
      )}

      <Recent type="lost" />
      <Recent type="found" />

      <section className="wrap my-14">
        <h2 className="mb-4 text-xl font-bold">How it works</h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([Icon, title, text], i) => (
            <li key={title} className="card">
              <span className="mb-3 inline-flex rounded-xl bg-leaf-50 p-2.5 text-leaf-600 dark:bg-leaf-500/15 dark:text-leaf-300"><Icon size={22} /></span>
              <h3 className="font-bold">{i + 1}. {title}</h3><p className="muted mt-1">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
