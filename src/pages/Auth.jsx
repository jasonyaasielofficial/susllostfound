import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth, useToast } from '../context.jsx';
import { unwrap } from '../lib/api.js';
import { ALLOWED_DOMAINS, supabase } from '../lib/supabase.js';
import { Field, Page } from '../components/ui.jsx';

/** Shared form shell: collects fields by name, shows busy, error and notice states. */
function AuthForm({ title, sub, button, onSubmit, children, footer }) {
  const [state, setState] = useState({ busy: false, error: '', notice: '' });
  async function submit(e) {
    e.preventDefault();
    setState({ busy: true, error: '', notice: '' });
    try {
      const notice = await onSubmit(Object.fromEntries(new FormData(e.currentTarget)));
      setState({ busy: false, error: '', notice: notice || '' });
    } catch (err) { setState({ busy: false, error: err.message, notice: '' }); }
  }
  return (
    <Page narrow title={title} sub={sub}>
      <form onSubmit={submit} className="card space-y-4">
        {children}
        {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {state.notice && <p role="status" className="rounded-xl bg-leaf-50 p-3 text-sm text-leaf-600 dark:bg-leaf-500/15 dark:text-leaf-300">{state.notice}</p>}
        <button className="btn-primary w-full" disabled={state.busy}>{state.busy ? 'Please wait…' : button}</button>
        <div className="muted flex flex-wrap justify-between gap-2">{footer}</div>
      </form>
    </Page>
  );
}

const EMAIL_HINT = 'A @sab.ac.lk email address is preferred (e.g. 24fis0000@sab.ac.lk).';
const Email = () => <Field label="Email" hint={EMAIL_HINT}><input className="input" name="email" type="email" placeholder="24fis0000@sab.ac.lk" required autoComplete="email" /></Field>;
const NewPassword = ({ label = 'Password' }) => (
  <Field label={label} hint="At least 8 characters"><input className="input" name="password" type="password" minLength={8} maxLength={72} required autoComplete="new-password" /></Field>
);

export function Login() {
  const { user } = useAuth();
  const from = useLocation().state?.from || '/dashboard';
  const { push } = useToast();
  const [email, setEmail] = useState('');
  if (user) return <Navigate to={from} replace />;

  const login = async ({ password }) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.code === 'invalid_credentials') throw new Error('Invalid email or password');
      throw error;
    }
    push('Welcome back');
  };

  const resend = async () => {
    if (!email) return push('Enter your email first', true);
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${location.origin}/login` } });
    push(error ? error.message : 'Verification email sent', Boolean(error));
  };
  return (
    <AuthForm title="Log in" button="Log in"
      onSubmit={login}
      footer={<><Link className="link" to="/register">Create an account</Link><Link className="link" to="/forgot-password">Forgot password?</Link>
        <button type="button" className="link" onClick={resend}>Resend verification email</button></>}>
      <Field label="Email" hint={EMAIL_HINT}><input className="input" type="email" placeholder="24fis0000@sab.ac.lk" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Password"><input className="input" name="password" type="password" required autoComplete="current-password" /></Field>
    </AuthForm>
  );
}

export function Register() {
  const { user } = useAuth();
  if (user) return <Navigate to="/dashboard" replace />;
  return (
    <AuthForm title="Create your account" sub={`Only ${ALLOWED_DOMAINS.map((d) => `@${d}`).join(' or ')} addresses and designated owner accounts can register.`} button="Register"
      footer={<><Link className="link" to="/login">I already have an account</Link><span>By registering you accept the <Link className="link" to="/privacy">privacy and terms</Link>.</span></>}
      onSubmit={async ({ email, password, full_name, student_id }) => {
        if (full_name.trim().length < 2) throw new Error('Enter your full name');
        unwrap(await supabase.auth.signUp({ email: email.trim(), password,
          options: { data: { full_name: full_name.trim(), student_id: student_id.trim() }, emailRedirectTo: `${location.origin}/login` } }));
        return 'Check your inbox and open the verification link, then log in.';
      }}>
      <Field label="Full name"><input className="input" name="full_name" required maxLength={100} autoComplete="name" /></Field>
      <Field label="Student / staff number"><input className="input" name="student_id" maxLength={30} /></Field>
      <Email /><NewPassword />
    </AuthForm>
  );
}

export function ForgotPassword() {
  return (
    <AuthForm title="Reset your password" button="Send reset link" footer={<Link className="link" to="/login">Back to log in</Link>}
      onSubmit={async ({ email }) => {
        unwrap(await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` }));
        return 'If that address has an account, a reset link is on its way.';
      }}>
      <Email />
    </AuthForm>
  );
}

export function ResetPassword() {
  const { user } = useAuth();
  const { push } = useToast();
  return (
    <AuthForm title="Choose a new password" button="Save password" footer={<Link className="link" to="/forgot-password">Request a new link</Link>}
      onSubmit={async ({ password }) => {
        if (!user) throw new Error('This link has expired. Request a new one.');
        unwrap(await supabase.auth.updateUser({ password }));
        push('Password updated. Log in with the new one.');
        await supabase.auth.signOut();
        location.assign('/login'); // full reload clears the recovery state
      }}>
      <NewPassword label="New password" />
    </AuthForm>
  );
}
