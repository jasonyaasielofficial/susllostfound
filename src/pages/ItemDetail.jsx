import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { CalendarDays, Flag, ImageOff, MapPin, Printer } from 'lucide-react';
import { useAuth, useToast } from '../context.jsx';
import { deleteItem, itemSelect, unwrap, useLoad, withImageUrls } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { ItemGrid } from '../components/ItemCard.jsx';
import { Badge, CUSTODY, Empty, Field, fmtDate, Loaded, Page } from '../components/ui.jsx';

export default function ItemDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const q = useLoad(async () => {
    const row = unwrap(await supabase.from('items').select(itemSelect(Boolean(user))).eq('id', id).maybeSingle());
    if (!row) return { item: null };
    const [item] = await withImageUrls([row]);
    if (!user) return { item, claims: [], matches: [] };
    const owner = item.reporter_id === user.id;
    const [claims, secret, scores, myLost] = await Promise.all([
      supabase.from('claims').select('id,status,claimant_id').eq('item_id', id).then(unwrap),
      supabase.from('item_private').select('identifying_info').eq('item_id', id).maybeSingle().then(unwrap),
      owner && item.status === 'active' ? supabase.rpc('find_matches', { p_item: id }).then(unwrap) : [],
      supabase.from('items').select('id,title').eq('reporter_id', user.id).eq('type', 'lost').eq('status', 'active').then(unwrap),
    ]);
    let matches = [];
    if (scores.length) {
      const rows = unwrap(await supabase.from('items').select(itemSelect(true)).in('id', scores.map((s) => s.id)));
      matches = await withImageUrls(scores.map((s) => rows.find((r) => r.id === s.id)).filter(Boolean));
    }
    return { item, claims, secret, matches, myLost };
  }, [id, user?.id]);

  return <Loaded q={q}>{(d) => d.item ? <View {...d} reload={q.reload} />
    : <Page title="Report not found"><Empty title="It may have been removed or expired"><Link className="link" to="/found">Browse items</Link></Empty></Page>}</Loaded>;
}

function View({ item, claims, secret, matches, myLost, reload }) {
  const { user } = useAuth();
  const { attempt } = useToast();
  const navigate = useNavigate();
  const [shot, setShot] = useState(0);
  const owner = user && item.reporter_id === user.id;
  const mine = claims.find((c) => c.claimant_id === user?.id);
  const expired = item.status === 'active' && new Date(item.expires_at) < new Date();
  const open = item.status === 'active' && !expired;
  const rpc = (name, msg) => attempt(async () => { unwrap(await supabase.rpc(name, { p_item: item.id })); await reload(); }, msg);

  return (
    <Page title={item.title} sub={`Reported ${fmtDate(item.created_at)}`}
      action={<div className="flex gap-2"><Badge value={item.type} tone={item.type} /><Badge value={expired ? 'expired' : item.status} /></div>}>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <div className="card flex aspect-[4/3] items-center justify-center overflow-hidden !p-0">
            {item.item_images[shot]?.url ? <img src={item.item_images[shot].url} alt={item.title} className="h-full w-full object-contain" /> : <ImageOff className="text-slate-400" size={40} />}
          </div>
          {item.item_images.length > 1 && <div className="flex gap-2">{item.item_images.map((p, i) => (
            <button key={p.id} onClick={() => setShot(i)} aria-label={`Photo ${i + 1}`} className={`overflow-hidden rounded-xl border-2 ${i === shot ? 'border-leaf-500' : 'border-transparent'}`}>
              <img src={p.url} alt="" className="h-16 w-16 object-cover" /></button>))}</div>}
          <div className="card space-y-3">
            <p className="whitespace-pre-line">{item.description}</p>
            <p className="muted flex items-center gap-2"><MapPin size={16} />{[item.location?.name, item.location_detail, item.faculty?.name].filter(Boolean).join(' · ')}</p>
            <p className="muted flex items-center gap-2"><CalendarDays size={16} />{item.type === 'lost' ? 'Lost' : 'Found'} {fmtDate(item.event_date)} {item.event_time && `around ${item.event_time.slice(0, 5)}`}</p>
            <p className="muted">Category: {item.category?.name}{item.custody_status && ` · Now: ${CUSTODY[item.custody_status]}`}</p>
          </div>
          {secret?.identifying_info && <div className="card border-leaf-300"><h2 className="font-bold">Private details</h2><p className="muted mb-2">Visible to the reporter and administrators only.</p><p>{secret.identifying_info}</p></div>}
          {item.moderation_note && owner && <p className="card border-amber-300 text-sm">Administrator note: {item.moderation_note}</p>}
        </div>

        <aside className="space-y-4 lg:col-span-2">
          {!user && <div className="card"><p className="mb-3">Log in with your university account to claim or report.</p><Link className="btn-primary" to="/login" state={{ from: `/items/${item.id}` }}>Log in</Link></div>}

          {user && !owner && item.type === 'found' && (mine
            ? <div className="card"><p className="mb-3 flex items-center gap-2">Your claim: <Badge value={mine.status} /></p><Link className="btn-primary" to={`/claims/${mine.id}`}>Track claim</Link></div>
            : open && <ClaimForm item={item} myLost={myLost} />)}

          {user && !owner && item.type === 'lost' && open && (
            <div className="card"><h2 className="font-bold">Found this item?</h2><p className="muted my-2">Publish a found report. The owner is alerted when it matches.</p>
              <Link className="btn-green" to={`/report/found?category=${item.category_id}`}>Report what I found</Link></div>
          )}

          {owner && claims.length > 0 && (
            <div className="card"><h2 className="mb-2 font-bold">Claims on this item</h2>
              {claims.map((c, i) => <Link key={c.id} to={`/claims/${c.id}`} className="flex justify-between py-2"><span className="link">Claim {i + 1}</span><Badge value={c.status} /></Link>)}</div>
          )}

          {owner && (
            <div className="card flex flex-wrap gap-2">
              {item.status === 'active' && <Link className="btn-ghost" to={`/items/${item.id}/edit`}>Edit</Link>}
              {item.type === 'lost' && ['active', 'expired'].includes(item.status) && <button className="btn-green" onClick={() => confirm('Have you got this item back?') && rpc('mark_recovered', 'Marked as recovered')}>I got it back</button>}
              {(expired || item.status === 'expired') && <button className="btn-ghost" onClick={() => rpc('renew_item', 'Listed for another 90 days')}>Renew listing</button>}
              {['active', 'expired'].includes(item.status) && <button className="btn-danger" onClick={async () => {
                if (confirm('Delete this report permanently?') && await attempt(() => deleteItem(item), 'Report deleted')) navigate('/dashboard');
              }}>Delete</button>}
            </div>
          )}

          <div className="card flex items-center gap-4">
            <QRCodeSVG value={`${location.origin}/items/${item.id}`} size={96} marginSize={2} className="rounded-lg" />
            <div><p className="muted mb-2">Scan to open this report.</p><button className="btn-ghost" onClick={() => print()}><Printer size={16} />Print</button></div>
          </div>
          {user && !owner && <FlagForm itemId={item.id} />}
        </aside>
      </div>
      {matches.length > 0 && <section className="mt-10"><h2 className="mb-4 text-xl font-bold">Possible matches</h2><ItemGrid items={matches} /></section>}
    </Page>
  );
}

function ClaimForm({ item, myLost }) {
  const { attempt } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    let claimId;
    const ok = await attempt(async () => {
      claimId = unwrap(await supabase.rpc('submit_claim', {
        p_item: item.id, p_answers: item.verification_questions.map((_, i) => f.get(`a${i}`)), p_proof: f.get('proof'),
        p_share_phone: f.get('share_phone') === 'on', p_lost_item: f.get('lost') || null,
      }));
    }, 'Claim submitted');
    if (ok) navigate(`/claims/${claimId}`); else setBusy(false);
  }
  return (
    <form onSubmit={submit} className="card space-y-3">
      <h2 className="font-bold">Claim this item</h2>
      {item.verification_questions.map((question, i) => <Field key={question} label={question}><input name={`a${i}`} className="input" required maxLength={500} /></Field>)}
      <Field label="How can you show it is yours?" hint="Marks, serial number, contents, receipt…"><textarea name="proof" className="input" rows={3} required minLength={10} maxLength={1000} /></Field>
      {myLost?.length > 0 && <Field label="Link your lost report"><select name="lost" className="input"><option value="">None</option>{myLost.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select></Field>}
      <label className="flex gap-2 text-sm"><input type="checkbox" name="share_phone" />Share my phone number with the finder if approved</label>
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Submitting…' : 'Submit claim'}</button>
    </form>
  );
}

function FlagForm({ itemId }) {
  const { attempt } = useToast();
  const [open, setOpen] = useState(false);
  if (!open) return <button className="muted flex items-center gap-1.5 hover:underline" onClick={() => setOpen(true)}><Flag size={14} />Report a problem with this listing</button>;
  return (
    <form className="card space-y-2" onSubmit={async (e) => {
      e.preventDefault();
      const reason = new FormData(e.currentTarget).get('reason');
      if (await attempt(async () => {
        const { error } = await supabase.from('item_flags').insert({ item_id: itemId, reason });
        if (error) throw error.code === '23505' ? new Error('You already reported this listing') : error;
      }, 'Sent to the administrators')) setOpen(false);
    }}>
      <Field label="What is wrong?"><input name="reason" className="input" required minLength={5} maxLength={300} /></Field>
      <button className="btn-danger">Send</button>
    </form>
  );
}
