import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase.js';

export const unwrap = ({ data, error }) => { if (error) throw error; return data; };

/** Loads async data with loading / error state; ignores out-of-date responses. */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const run = useRef(0);
  const reload = useCallback(async () => {
    const id = ++run.current;
    setState((s) => ({ ...s, error: null, loading: true }));
    try {
      const data = await fn();
      if (id === run.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (id === run.current) setState({ data: null, error, loading: false });
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

const PUBLIC_COLS = 'id,type,title,description,category_id,location_id,location_detail,faculty_id,event_date,event_time,custody_status,status,expires_at,created_at';
const RELATIONS = 'category:categories(name),location:locations!items_location_id_fkey(name),faculty:locations!items_faculty_id_fkey(name),item_images(id,path)';

/** Visitors may only request public columns. */
export const itemSelect = (signedIn) =>
  `${PUBLIC_COLS}${signedIn ? ',reporter_id,contact_preference,verification_questions,moderation_note' : ''},${RELATIONS}`;

/** Photos are in a private bucket, so swap stored paths for short-lived signed URLs. */
export async function withImageUrls(items) {
  const paths = items.flatMap((i) => i.item_images?.map((p) => p.path) ?? []);
  if (!paths.length) return items;
  const signed = unwrap(await supabase.storage.from('item-images').createSignedUrls(paths, 3600));
  const urls = Object.fromEntries(signed.map((s) => [s.path, s.signedUrl]));
  return items.map((i) => ({ ...i, item_images: i.item_images.map((p) => ({ ...p, url: urls[p.path] })) }));
}

export const lookups = async () => {
  const [categories, locations] = await Promise.all([
    supabase.from('categories').select('*').order('name').then(unwrap),
    supabase.from('locations').select('*').order('name').then(unwrap),
  ]);
  return { categories, locations, faculties: locations.filter((l) => l.kind === 'faculty') };
};

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Re-encodes a photo: shrinks it and strips metadata such as GPS position. */
async function cleanImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not read that image'))), 'image/jpeg', 0.85));
}

export async function uploadImages(userId, itemId, files) {
  for (const file of files) {
    const path = `${userId}/${itemId}/${crypto.randomUUID()}.jpg`;
    unwrap(await supabase.storage.from('item-images').upload(path, await cleanImage(file), { contentType: 'image/jpeg' }));
    const { error } = await supabase.from('item_images').insert({ item_id: itemId, path });
    if (error) { await supabase.storage.from('item-images').remove([path]); throw error; }
  }
}

export async function deleteItem(item) {
  const paths = item.item_images?.map((p) => p.path) ?? [];
  if (paths.length) unwrap(await supabase.storage.from('item-images').remove(paths));
  const rows = unwrap(await supabase.from('items').delete().eq('id', item.id).select('id'));
  if (!rows.length) throw new Error('This report can no longer be deleted');
}
