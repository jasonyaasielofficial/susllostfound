import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useAuth, useToast } from '../context.jsx';
import { unwrap, useLoad } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { Badge, Empty, Field, fmtDateTime, Loaded, Page } from '../components/ui.jsx';

export default function ClaimDetail() {
  const { id } = useParams();
  const q = useLoad(async () => {
    const claim = unwrap(await supabase.from('claims').select('*, item:items!claims_item_id_fkey(id,title,reporter_id)').eq('id', id).maybeSingle());
    if (!claim) return { claim: null };
    const [contacts, secret] = await Promise.all([
      supabase.rpc('claim_contacts', { p_claim: id }).then(unwrap),
      supabase.from('item_private').select('identifying_info').eq('item_id', claim.item_id).maybeSingle().then(unwrap),
    ]);
    return { claim, contacts, secret };
  }, [id]);
  return (
    <Page narrow title="Claim">
      <Loaded q={q}>{(d) => d.claim ? <View {...d} reload={q.reload} /> : <Empty title="Claim not found" />}</Loaded>
    </Page>
  );
}

function View({ claim, contacts, secret, reload }) {
  const { user, isAdmin } = useAuth();
  const { attempt } = useToast();
  const navigate = useNavigate();
  const claimant = claim.claimant_id === user.id;
  const holder = claim.item?.reporter_id === user.id;
  const reviewer = !claimant && (holder || isAdmin);
  const call = (name, args, msg) => attempt(async () => { unwrap(await supabase.rpc(name, { p_claim: claim.id, ...args })); await reload(); }, msg);
  const steps = ['pending', 'under_review', 'approved', 'returned'];
  const at = steps.indexOf(claim.status);
  const confirmedByMe = claimant ? claim.claimant_confirmed_at : holder ? claim.holder_confirmed_at : null;

  function decide(e) {
    e.preventDefault();
    const status = e.nativeEvent.submitter.value;
    if (status === 'rejected' && !confirm('Reject this claim?')) return;
    call('review_claim', { p_status: status, p_note: new FormData(e.currentTarget).get('note') }, 'Claim updated');
  }

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2"><Link className="link" to={`/items/${claim.item_id}`}>{claim.item?.title}</Link><Badge value={claim.status} /></div>
        {claim.status !== 'rejected' && (
          <ol className="mt-4 grid grid-cols-4 gap-2" aria-label="Progress">
            {steps.map((s, i) => <li key={s} className="text-center text-xs capitalize">
              <div className={`mb-1.5 h-1.5 rounded-full ${i <= at ? 'bg-leaf-500' : 'bg-slate-200 dark:bg-white/10'}`} />{s.replace('_', ' ')}</li>)}
          </ol>
        )}
        {claim.decision_note && <p className="muted mt-3">Note: {claim.decision_note}</p>}
      </div>

      <div className="card space-y-3">
        <h2 className="font-bold">Ownership verification</h2>
        {claim.answers.map((a) => <div key={a.q}><p className="muted">{a.q}</p><p>{a.a}</p></div>)}
        <div><p className="muted">Proof of ownership</p><p className="whitespace-pre-line">{claim.proof}</p></div>
        {secret?.identifying_info && <div className="rounded-xl bg-leaf-50 p-3 dark:bg-leaf-500/10"><p className="muted">Finder's private details (compare with the answers)</p><p>{secret.identifying_info}</p></div>}
      </div>

      {reviewer && ['pending', 'under_review', 'approved'].includes(claim.status) && (
        <form className="card space-y-3" onSubmit={decide}>
          <h2 className="font-bold">Review</h2>
          <Field label="Note to claimant (optional)"><input name="note" className="input" maxLength={500} /></Field>
          <div className="flex flex-wrap gap-2">
            {claim.status === 'pending' && <button className="btn-ghost" value="under_review">Mark under review</button>}
            {claim.status !== 'approved' && <button className="btn-green" value="approved">Approve</button>}
            <button className="btn-danger" value="rejected">{claim.status === 'approved' ? 'Cancel approval' : 'Reject'}</button>
          </div>
        </form>
      )}

      {['approved', 'returned'].includes(claim.status) && (
        <div className="card space-y-4">
          <h2 className="font-bold">Collection</h2>
          {claim.collection_at ? <p>{claim.collection_place} — {fmtDateTime(claim.collection_at)}</p> : <p className="muted">No time arranged yet.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {contacts.map((c) => <div key={c.party} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
              <p className="muted capitalize">{c.party}</p><p className="font-semibold">{c.full_name}</p>
              {c.email && <a className="link block break-all" href={`mailto:${c.email}`}>{c.email}</a>}
              {c.phone && <a className="link block" href={`tel:${c.phone}`}>{c.phone}</a>}</div>)}
          </div>
          {claim.status === 'approved' && reviewer && (
            <form className="grid gap-2 sm:grid-cols-2" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              call('schedule_collection', { p_place: f.get('place'), p_at: new Date(f.get('at')).toISOString() }, 'Collection arranged');
            }}>
              <Field label="Meeting place"><input name="place" className="input" required minLength={3} maxLength={150} /></Field>
              <Field label="Date and time"><input name="at" type="datetime-local" className="input" required /></Field>
              <button className="btn-ghost sm:col-span-2">{claim.collection_at ? 'Change arrangement' : 'Arrange collection'}</button>
            </form>
          )}
          {claim.status === 'approved' && (confirmedByMe
            ? <p className="muted flex items-center gap-1.5"><Check size={16} />You confirmed. Waiting for the other person.</p>
            : <button className="btn-green w-full" onClick={() => confirm('Confirm that the item has been handed over?') && call('confirm_return', {}, 'Handover confirmed')}>
                {claimant ? 'I received my item' : holder ? 'I handed it over' : 'Confirm return (administrator)'}</button>)}
          {claim.status === 'returned' && <p className="font-semibold text-leaf-600">Returned to its owner.</p>}
        </div>
      )}

      {claimant && claim.status === 'pending' && (
        <button className="btn-danger" onClick={async () => {
          if (!confirm('Withdraw this claim?')) return;
          if (await attempt(async () => {
            const rows = unwrap(await supabase.from('claims').delete().eq('id', claim.id).select('id'));
            if (!rows.length) throw new Error('This claim can no longer be withdrawn');
          }, 'Claim withdrawn')) navigate('/dashboard');
        }}>Withdraw claim</button>
      )}
    </div>
  );
}
