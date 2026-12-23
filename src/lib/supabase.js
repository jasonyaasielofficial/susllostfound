import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY; // public by design; row level security protects the data

export const configured = Boolean(url && key);
export const supabase = configured ? createClient(url, key) : null;
// comma-separated, e.g. "sab.ac.lk,gmail.com"
export const ALLOWED_DOMAINS = (import.meta.env.VITE_ALLOWED_DOMAIN || 'sab.ac.lk')
  .toLowerCase().split(',').map((d) => d.trim()).filter(Boolean);
