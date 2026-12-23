import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth, useToast } from '../context.jsx';
import { IMAGE_TYPES, itemSelect, lookups, unwrap, uploadImages, useLoad, withImageUrls } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { CUSTODY, Field, Loaded, Page, todayISO } from '../components/ui.jsx';

export default function ReportForm({ type }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = useLoad(async () => {
    const meta = await lookups();
    if (!id) return { meta, item: null };
    const [item] = await withImageUrls([unwrap(await supabase.from('items').select(itemSelect(true)).eq('id', id).single())]);
    const secret = unwrap(await supabase.from('item_private').select('identifying_info').eq('item_id', id).maybeSingle());
    return { meta, item: { ...item, identifying_info: secret?.identifying_info } };
  }, [id]);
  const kind = q.data?.item?.type || type;
  return (
    <Page narrow title={id ? 'Edit report' : `Report a ${kind} item`} sub="Fields marked * are required.">
      <Loaded q={q}>{(d) => <Form {...d} type={d.item?.type || type} hint={params} />}</Loaded>
    </Page>
  );
}

function Form({ meta, item, type, hint }) {
  const { user } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const found = type === 'found';
  const [files, setFiles] = useState([]);
  const [images, setImages] = useState(item?.item_images ?? []);
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState(item?.id); // prevents duplicates if a photo upload fails and the user retries
  const v = item ?? { category_id: hint.get('category') || '', title: '' };

  function pick(e) {
    const chosen = [...e.target.files];
    e.target.value = '';
    if (chosen.some((f) => !IMAGE_TYPES.includes(f.type) || f.size > 5 * 1024 * 1024)) return push('Photos must be JPG, PNG or WebP, up to 5 MB each', true);
    if (images.length + files.length + chosen.length > 3) return push('Up to 3 photos', true);
    setFiles([...files, ...chosen]);
  }

  async function removeImage(img) {
    try {
      unwrap(await supabase.storage.from('item-images').remove([img.path]));
      unwrap(await supabase.from('item_images').delete().eq('id', img.id));
      setImages((l) => l.filter((x) => x.id !== img.id));
    } catch (e) { push(e.message, true); }
  }

  async function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const text = (k) => f[k]?.trim() || null;
    if ((text('title')?.length ?? 0) < 3) return push('Item name needs at least 3 characters', true);
    if ((text('description')?.length ?? 0) < 10) return push('Description needs at least 10 characters', true);
    const row = {
      title: text('title'), description: text('description'), category_id: Number(f.category_id), location_id: Number(f.location_id),
      location_detail: text('location_detail'), faculty_id: f.faculty_id ? Number(f.faculty_id) : null,
      event_date: f.event_date, event_time: f.event_time || null, contact_preference: f.contact_preference,
      custody_status: found ? f.custody_status : null,
      verification_questions: found ? [f.q0, f.q1, f.q2].map((s) => s?.trim()).filter(Boolean) : [],
    };
    setBusy(true);
    try {
      let itemId = savedId;
      if (itemId) {
        const rows = unwrap(await supabase.from('items').update(row).eq('id', itemId).select('id'));
        if (!rows.length) throw new Error('This report can no longer be edited');
      } else {
        itemId = unwrap(await supabase.from('items').insert({ ...row, type }).select('id').single()).id;
        setSavedId(itemId);
      }
      unwrap(await supabase.from('item_private').upsert({ item_id: itemId, identifying_info: text('identifying_info') }));
      await uploadImages(user.id, itemId, files);
      push(item ? 'Changes saved' : 'Report published');
      navigate(`/items/${itemId}`);
    } catch (err) { push(err.message, true); setBusy(false); }
  }

  const options = (list, current) => list.filter((o) => o.is_active || o.id === current).map((o) => <option key={o.id} value={o.id}>{o.name}</option>);

  return (
    <form onSubmit={submit} className="card grid gap-4 sm:grid-cols-2">
      <Field label="Item name *" className="sm:col-span-2"><input name="title" className="input" required minLength={3} maxLength={80} defaultValue={v.title} /></Field>
      <Field label="Category *"><select name="category_id" className="input" required defaultValue={v.category_id}><option value="">Choose…</option>{options(meta.categories, v.category_id)}</select></Field>
      <Field label={found ? 'Where you found it *' : 'Last seen location *'}><select name="location_id" className="input" required defaultValue={v.location_id || ''}><option value="">Choose…</option>{options(meta.locations, v.location_id)}</select></Field>
      <Field label="Room or spot"><input name="location_detail" className="input" maxLength={150} defaultValue={v.location_detail || ''} placeholder="e.g. Lab 3, second floor" /></Field>
      <Field label="Related faculty"><select name="faculty_id" className="input" defaultValue={v.faculty_id || ''}><option value="">None</option>{options(meta.faculties, v.faculty_id)}</select></Field>
      <Field label={found ? 'Date found *' : 'Date lost *'}><input type="date" name="event_date" className="input" required max={todayISO()} defaultValue={v.event_date || ''} /></Field>
      <Field label="Approximate time"><input type="time" name="event_time" className="input" defaultValue={v.event_time?.slice(0, 5) || ''} /></Field>
      <Field label="Description *" className="sm:col-span-2" hint={found ? 'Public. Leave out details that only the owner should know.' : 'Public. Colour, brand, size…'}>
        <textarea name="description" className="input" rows={4} required minLength={10} maxLength={1000} defaultValue={v.description || ''} /></Field>
      <Field label={found ? 'Private details for checking claims' : 'Additional identifying information'} className="sm:col-span-2" hint="Private: only you and administrators can read this.">
        <textarea name="identifying_info" className="input" rows={2} maxLength={1000} defaultValue={v.identifying_info || ''} /></Field>

      {found && (
        <>
          <Field label="Where is the item now? *" className="sm:col-span-2"><select name="custody_status" className="input" required defaultValue={v.custody_status || 'with_finder'}>
            {Object.entries(CUSTODY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="label">Ownership questions (up to 3)</legend>
            {[0, 1, 2].map((n) => <input key={n} name={`q${n}`} aria-label={`Question ${n + 1}`} className="input" minLength={5} maxLength={200}
              defaultValue={v.verification_questions?.[n] || ''} placeholder={['What is written or stuck on it?', 'What was inside?', 'What colour is the case?'][n]} />)}
          </fieldset>
        </>
      )}

      <Field label="Contact preference" className="sm:col-span-2" hint="Nothing is shown publicly. Details are shared only with the other person after a claim is approved.">
        <select name="contact_preference" className="input" defaultValue={v.contact_preference || 'email'}>
          <option value="email">Share my university email</option><option value="phone">Share my email and phone</option><option value="in_app">In-app only</option>
        </select></Field>

      <div className="sm:col-span-2">
        <span className="label">Photos (up to 3)</span>
        <div className="mb-2 flex flex-wrap gap-2">
          {images.map((img) => <Thumb key={img.id} src={img.url} onRemove={() => removeImage(img)} />)}
          {files.map((file, i) => <Thumb key={file.name + i} src={URL.createObjectURL(file)} onRemove={() => setFiles(files.filter((_, j) => j !== i))} />)}
        </div>
        <input type="file" aria-label="Add photos" accept={IMAGE_TYPES.join(',')} multiple onChange={pick} className="input" />
        {found && <p className="mt-1 text-xs text-slate-500">Cover ID numbers, card numbers and faces before uploading.</p>}
      </div>
      <button className="btn-primary sm:col-span-2" disabled={busy}>{busy ? 'Saving…' : item ? 'Save changes' : 'Publish report'}</button>
    </form>
  );
}

const Thumb = ({ src, onRemove }) => (
  <div className="relative">
    <img src={src} alt="" className="h-20 w-20 rounded-xl object-cover" />
    <button type="button" onClick={onRemove} aria-label="Remove photo" className="absolute -right-1.5 -top-1.5 rounded-full bg-red-600 p-1 text-white"><X size={12} /></button>
  </div>
);
