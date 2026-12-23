import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../context.jsx';
import { itemSelect, lookups, unwrap, useLoad, withImageUrls } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { ItemGrid } from '../components/ItemCard.jsx';
import { Badge, Empty, Field, fmtDate, Loaded, Page } from '../components/ui.jsx';

export default function Dashboard() {
  const { user, profile } = useAuth();
  const [tab, setTab] = useState('lost');
  const q = useLoad(async () => {
    const [items, claims, notes] = await Promise.all([
      supabase.from('items').select(itemSelect(true)).eq('reporter_id', user.id).order('created_at', { ascending: false }).then(unwrap).then(withImageUrls),
      supabase.from('claims').select('id,status,created_at,item:items!claims_item_id_fkey(title)').eq('claimant_id', user.id).order('created_at', { ascending: false }).then(unwrap),
      supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(4).then(unwrap),
    ]);
    return { items, claims, notes };
  }, [user.id]);
  const tabs = [['lost', 'My lost items'], ['found', 'My found items'], ['claims', 'My claims'], ['profile', 'Profile']];

  return (
    <Page title={`Hello, ${profile?.full_name.split(' ')[0] ?? ''}`} sub={profile?.email}
      action={<div className="flex gap-2"><Link className="btn-primary" to="/report/lost">Report lost</Link><Link className="btn-green" to="/report/found">Report found</Link></div>}>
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
          {tab === 'profile' && <Profile />}
        </>
      )}</Loaded>
    </Page>
  );
}

function Profile() {
  const { profile, refreshProfile } = useAuth();
  const { attempt } = useToast();
  const meta = useLoad(lookups);
  return (
    <Loaded q={meta}>{({ faculties }) => (
      <div className="max-w-2xl space-y-6">
        <form className="card grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          attempt(async () => {
            unwrap(await supabase.from('profiles').update({ full_name: f.full_name.trim(), student_id: f.student_id.trim() || null,
              phone: f.phone.trim() || null, faculty_id: f.faculty_id ? Number(f.faculty_id) : null }).eq('id', profile.id));
            await refreshProfile();
          }, 'Profile saved');
        }}>
          <Field label="Full name"><input name="full_name" className="input" required minLength={2} maxLength={100} defaultValue={profile.full_name} /></Field>
          <Field label="Student / staff number"><input name="student_id" className="input" maxLength={30} defaultValue={profile.student_id || ''} /></Field>
          <Field label="Phone" hint="Never public"><input name="phone" type="tel" className="input" pattern="\+?[0-9 \(\)\-]{7,20}" defaultValue={profile.phone || ''} /></Field>
          <Field label="Faculty"><select name="faculty_id" className="input" defaultValue={profile.faculty_id || ''}><option value="">Not set</option>{faculties.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
          <p className="muted sm:col-span-2">Account type: <Badge value={profile.role} /></p>
          <button className="btn-primary sm:col-span-2">Save profile</button>
        </form>
        <DeleteAccount />
      </div>
    )}</Loaded>
  );
}

function DeleteAccount() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { push } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (confirmation !== 'DELETE') return;

    setBusy(true);
    try {
      if (!user?.email) throw new Error('A password-based email account is required to delete this account.');
      const currentPassword = password;
      setPassword('');
      const { error: reauthError } = await supabase.auth.signInWithPassword({ email: user.email, password: currentPassword });
      if (reauthError) throw reauthError;

      const { error } = await supabase.functions.invoke('delete-account');
      if (error) {
        let message = error.message;
        if (error.context instanceof Response) {
          const body = await error.context.clone().json();
          if (typeof body.error === 'string') message = body.error;
        }
        throw new Error(message);
      }
    } catch (error) {
      push(error?.message || 'Account deletion failed. Please try again.', true);
      setBusy(false);
      return;
    }

    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (error) {
      push(`Account deleted, but this browser could not clear its saved session. Refresh the page. ${error?.message || ''}`, true);
      setBusy(false);
      return;
    }

    push('Your account and associated data have been deleted.');
    navigate('/', { replace: true });
  }

  return (
    <section className="card border-red-200 dark:border-red-400/30">
      <h2 className="font-bold text-red-700 dark:text-red-300">Delete account</h2>
      <p className="muted mt-2">Permanently delete your account, reports, photos, claims and notifications. This cannot be undone.</p>
      {!confirming ? (
        <button type="button" className="btn-danger mt-4" onClick={() => setConfirming(true)}>Delete my account</button>
      ) : (
        <form className="mt-4 space-y-3" onSubmit={submit}>
          <Field label="Type DELETE to confirm">
            <input className="input" autoComplete="off" required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
          </Field>
          <Field label="Current password">
            <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-danger" disabled={busy || confirmation !== 'DELETE' || !password}>
              {busy ? 'Deleting account…' : 'Permanently delete account'}
            </button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => { setConfirming(false); setConfirmation(''); setPassword(''); }}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
