import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../context.jsx';
import { lookups, unwrap, useLoad } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { Badge, Field, Loaded, Page } from '../components/ui.jsx';

export default function Profile() {
  const { profile, refreshProfile } = useAuth();
  const { attempt } = useToast();
  const meta = useLoad(lookups);
  return (
    <Page title="Your profile" sub={profile?.email}>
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
            <p className="muted sm:col-span-2">Account type: <Badge value={profile.is_owner ? 'Owner / Admin' : profile.role} /></p>
            <button className="btn-primary sm:col-span-2">Save profile</button>
          </form>
          <DeleteAccount />
        </div>
      )}</Loaded>
    </Page>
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
