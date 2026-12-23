import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth, useToast } from '../../context.jsx';
import { unwrap, useLoad } from '../../lib/api.js';
import { supabase } from '../../lib/supabase.js';
import { Badge, Empty, Field, fmtDate, Loaded, Page } from '../../components/ui.jsx';
import Analytics from './Analytics.jsx';

/** Load a list, plus a helper that runs a change and refreshes it. */
function useList(fn, deps) {
  const q = useLoad(async () => unwrap(await fn()), deps);
  const { attempt } = useToast();
  const act = (change, msg = 'Saved') => attempt(async () => { unwrap(await change()); await q.reload(); }, msg);
  return [q, act];
}
const Rows = ({ q, empty, render }) => (
  <Loaded q={q}>{(rows) => rows.length
    ? <ul className="card divide-y divide-slate-100 !py-1 dark:divide-white/10">{rows.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">{render(r)}</li>)}</ul>
    : <Empty title={empty} />}</Loaded>
);
const Who = ({ title, sub }) => <div className="min-w-0 flex-1"><div className="font-semibold">{title}</div><div className="muted break-words">{sub}</div></div>;

function Users() {
  const { user } = useAuth();
  const [term, setTerm] = useState('');
  const [q, act] = useList(() => {
    let query = supabase.from('profiles').select('*, faculty:locations!profiles_faculty_id_fkey(name)').order('created_at', { ascending: false }).limit(50);
    const s = term.replace(/[^\p{L}\p{N} @._-]/gu, '');
    if (s) query = query.or(`full_name.ilike.%${s}%,email.ilike.%${s}%,student_id.ilike.%${s}%,phone.ilike.%${s}%`);
    return query;
  }, [term]);
  const set = (u, role, suspended) => act(() => supabase.rpc('admin_set_user', { p_user: u.id, p_role: role, p_suspended: suspended }));
  return (
    <>
      <input className="input mb-3" aria-label="Search users" placeholder="Search name, email, number or phone (newest 50 shown)" value={term} onChange={(e) => setTerm(e.target.value)} />
      <Rows q={q} empty="No users found" render={(u) => (
        <>
          <Who title={u.full_name} sub={
            <div className="mt-1 space-y-0.5">
              <div>{u.email}</div>
              <div>Student/staff number: {u.student_id || 'Not provided'}</div>
              <div>Phone: {u.phone || 'Not provided'}</div>
              <div>Faculty: {u.faculty?.name || 'Not set'}</div>
              <div>Joined: {fmtDate(u.created_at)}</div>
            </div>
          } />
          <Badge value={u.role} />
          {u.is_owner && <Badge value="protected owner" tone="green" />}
          {u.is_suspended && <Badge value="suspended" tone="red" />}
          <select className="input !w-32" aria-label={`Role of ${u.full_name}`} value={u.role} disabled={u.id === user.id || u.is_owner} onChange={(e) => set(u, e.target.value, u.is_suspended)}>
            <option value="student">Student</option><option value="staff">Staff</option><option value="admin">Admin</option>
          </select>
          <button className={u.is_suspended ? 'btn-ghost' : 'btn-danger'} disabled={u.id === user.id || u.is_owner}
            onClick={() => confirm(`${u.is_suspended ? 'Restore' : 'Suspend'} ${u.full_name}?`) && set(u, u.role, !u.is_suspended)}>{u.is_suspended ? 'Restore' : 'Suspend'}</button>
          <button className="btn-danger" disabled={u.id === user.id || u.is_owner}
            onClick={() => confirm(`Permanently delete ${u.full_name} (${u.email}) and all associated reports, photos, claims and notifications? This cannot be undone.`) &&
              act(async () => {
                const result = await supabase.functions.invoke('admin-delete-user', { body: { userId: u.id } });
                if (result.error) {
                  let message = result.error.message;
                  if (result.error.context instanceof Response) {
                    const body = await result.error.context.clone().json();
                    if (typeof body.error === 'string') message = body.error;
                  }
                  throw new Error(message);
                }
                return { data: result.data, error: null };
              }, 'User and associated data deleted')}>
            Delete account
          </button>
        </>
      )} />
    </>
  );
}

const moderate = (id, status) => {
  const note = prompt(status === 'removed' ? 'Reason for removal (shown to the reporter):' : 'Note to the reporter (optional):', '');
  return note === null ? null : () => supabase.rpc('admin_set_item_status', { p_item: id, p_status: status, p_note: note });
};

function Items() {
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [q, act] = useList(() => {
    let query = supabase.from('items').select('id,title,type,status,created_at').order('created_at', { ascending: false }).limit(100);
    if (status) query = query.eq('status', status);
    if (type) query = query.eq('type', type);
    return query;
  }, [status, type]);
  const run = (id, s) => { const change = moderate(id, s); if (change) act(change); };
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <select className="input !w-40" aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}><option value="">Lost and found</option><option value="lost">Lost</option><option value="found">Found</option></select>
        <select className="input !w-44" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>
          {['active', 'claim_approved', 'returned', 'expired', 'removed'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select>
        <button className="btn-ghost" onClick={() => act(() => supabase.rpc('expire_old_listings'), 'Old listings expired')}>Expire old listings now</button>
      </div>
      <Rows q={q} empty="No reports" render={(i) => (
        <>
          <Who title={<Link className="hover:underline" to={`/items/${i.id}`}>{i.title}</Link>} sub={`${i.type} · ${fmtDate(i.created_at)}`} />
          <Badge value={i.status} />
          {['removed', 'expired'].includes(i.status) && <button className="btn-ghost" onClick={() => run(i.id, 'active')}>Restore</button>}
          {i.status !== 'removed' && <button className="btn-danger" onClick={() => run(i.id, 'removed')}>Remove</button>}
        </>
      )} />
    </>
  );
}

function Claims() {
  const [status, setStatus] = useState('pending');
  const [q] = useList(() => {
    let query = supabase.from('claims').select('id,status,created_at,item:items!claims_item_id_fkey(title),claimant:profiles!claims_claimant_id_fkey(full_name,email)')
      .order('created_at').limit(100);
    if (status) query = query.eq('status', status);
    return query;
  }, [status]);
  return (
    <>
      <select className="input mb-3 !w-48" aria-label="Claim status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All claims</option>
        {['pending', 'under_review', 'approved', 'rejected', 'returned'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select>
      <Rows q={q} empty="No claims here" render={(c) => (
        <><Who title={c.item?.title} sub={`${c.claimant?.full_name} · ${c.claimant?.email} · ${fmtDate(c.created_at)}`} />
          <Badge value={c.status} /><Link className="btn-ghost" to={`/claims/${c.id}`}>Review</Link></>
      )} />
    </>
  );
}

function Flags() {
  const [q, act] = useList(() => supabase.from('item_flags').select('*, item:items(id,title,status)').eq('status', 'open').order('created_at'));
  const close = (f, status) => supabase.from('item_flags').update({ status }).eq('id', f.id);
  return (
    <Rows q={q} empty="No open reports to moderate" render={(f) => (
      <>
        <Who title={<Link className="hover:underline" to={`/items/${f.item_id}`}>{f.item?.title}</Link>} sub={f.reason} />
        <button className="btn-ghost" onClick={() => act(() => close(f, 'dismissed'), 'Dismissed')}>Dismiss</button>
        <button className="btn-danger" onClick={() => {
          const change = moderate(f.item_id, 'removed');
          if (change) act(async () => { const r = await change(); return r.error ? r : close(f, 'actioned'); }, 'Listing removed');
        }}>Remove listing</button>
      </>
    )} />
  );
}

/** Categories and locations share the same editing screen. */
function Taxonomy({ table, withKind }) {
  const [q, act] = useList(() => supabase.from(table).select('*').order('name'), [table]);
  return (
    <>
      <form className="mb-3 flex flex-wrap gap-2" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = Object.fromEntries(new FormData(form));
        if (await act(() => supabase.from(table).insert({ ...f, name: f.name.trim() }), 'Added')) form.reset();
      }}>
        <input name="name" className="input !w-64" aria-label="New name" placeholder="New name" required minLength={2} maxLength={50} />
        {withKind && <select name="kind" className="input !w-36" aria-label="Kind"><option value="facility">Facility</option><option value="faculty">Faculty</option><option value="other">Other</option></select>}
        <button className="btn-primary">Add</button>
      </form>
      <Rows q={q} empty="Nothing here yet" render={(r) => (
        <>
          <Who title={r.name} sub={r.kind} />
          {!r.is_active && <Badge value="inactive" />}
          <button className="btn-ghost" onClick={() => { const name = prompt('New name', r.name)?.trim(); if (name) act(() => supabase.from(table).update({ name }).eq('id', r.id)); }}>Rename</button>
          <button className="btn-ghost" onClick={() => act(() => supabase.from(table).update({ is_active: !r.is_active }).eq('id', r.id))}>{r.is_active ? 'Deactivate' : 'Activate'}</button>
          <button className="btn-danger" onClick={() => confirm(`Delete "${r.name}"? Entries already used by reports cannot be deleted; deactivate them instead.`) && act(() => supabase.from(table).delete().eq('id', r.id), 'Deleted')}>Delete</button>
        </>
      )} />
    </>
  );
}

function Announcements() {
  const [q, act] = useList(() => supabase.from('announcements').select('*').order('created_at', { ascending: false }));
  const [edit, setEdit] = useState(null);
  return (
    <>
      <form key={edit?.id || 'new'} className="card mb-3 space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const row = { title: f.get('title'), body: f.get('body'), is_published: f.get('published') === 'on' };
        const table = supabase.from('announcements');
        if (await act(() => (edit ? table.update(row).eq('id', edit.id) : table.insert(row)), 'Announcement saved')) { setEdit(null); form.reset(); }
      }}>
        <Field label="Title"><input name="title" className="input" required minLength={3} maxLength={120} defaultValue={edit?.title} /></Field>
        <Field label="Message"><textarea name="body" className="input" rows={3} required minLength={3} maxLength={2000} defaultValue={edit?.body} /></Field>
        <label className="flex gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={edit?.is_published ?? true} />Published (users are notified when first published)</label>
        <button className="btn-primary">{edit ? 'Save' : 'Post announcement'}</button>
        {edit && <button type="button" className="btn-ghost ml-2" onClick={() => setEdit(null)}>Cancel</button>}
      </form>
      <Rows q={q} empty="No announcements" render={(a) => (
        <><Who title={a.title} sub={fmtDate(a.created_at)} />{!a.is_published && <Badge value="draft" />}
          <button className="btn-ghost" onClick={() => setEdit(a)}>Edit</button>
          <button className="btn-danger" onClick={() => confirm('Delete this announcement?') && act(() => supabase.from('announcements').delete().eq('id', a.id), 'Deleted')}>Delete</button></>
      )} />
    </>
  );
}

const TABS = {
  analytics: ['Analytics', () => <Analytics />], users: ['Users', () => <Users />], items: ['Items', () => <Items />],
  claims: ['Claims', () => <Claims />], flags: ['Moderation', () => <Flags />],
  categories: ['Categories', () => <Taxonomy key="c" table="categories" />], locations: ['Locations', () => <Taxonomy key="l" table="locations" withKind />],
  announcements: ['Announcements', () => <Announcements />],
};

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = TABS[params.get('tab')] ? params.get('tab') : 'analytics';
  return (
    <Page title="Administration">
      <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto">
        {Object.entries(TABS).map(([k, [label]]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })}
          className={`btn whitespace-nowrap ${tab === k ? 'bg-navy-800 text-white dark:bg-leaf-600' : 'hover:bg-slate-200 dark:hover:bg-white/10'}`}>{label}</button>)}
      </div>
      {TABS[tab][1]()}
    </Page>
  );
}
