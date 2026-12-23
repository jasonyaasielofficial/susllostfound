import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { supabase } from './lib/supabase.js';

const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((text, bad = false) => {
    const id = crypto.randomUUID();
    setList((l) => [...l, { id, text, bad }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 5000);
  }, []);
  /** Runs an action, then reports success or the error. Returns true on success. */
  const attempt = useCallback(async (fn, success) => {
    try { await fn(); if (success) push(success); return true; }
    catch (e) { push(e.message || 'Something went wrong', true); return false; }
  }, [push]);

  return (
    <ToastCtx.Provider value={{ push, attempt }}>
      {children}
      <div aria-live="polite" className="fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2">
        {list.map((t) => (
          <div key={t.id} className={`fade-in flex max-w-sm items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${t.bad ? 'bg-red-600' : 'bg-leaf-600'}`}>
            {t.bad ? <XCircle size={18} /> : <CheckCircle2 size={18} />}{t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [recovering, setRecovering] = useState(false);
  const userId = session?.user?.id;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return setProfile(null);
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    // never leave a signed-in user on a spinner if the profile cannot be read
    setProfile(data ?? { id: userId, full_name: '', role: 'student' });
  }, [userId]);
  useEffect(() => { refreshProfile(); }, [refreshProfile]);

  const current = profile?.id === userId ? profile : null;
  return (
    <AuthCtx.Provider value={{
      loading: session === undefined || (Boolean(userId) && !current),
      user: session?.user ?? null, profile: current, isAdmin: current?.role === 'admin' && !current.is_suspended,
      recovering, refreshProfile, signOut: () => supabase.auth.signOut(),
    }}>
      {children}
    </AuthCtx.Provider>
  );
}
