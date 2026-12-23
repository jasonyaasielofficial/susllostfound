import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
export const CUSTODY = { with_finder: 'With the finder', security_office: 'Security office', faculty_office: 'Faculty office', library_desk: 'Library desk', other: 'Other (see description)' };

const TONES = {
  lost: 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  found: 'bg-leaf-50 text-leaf-600 dark:bg-leaf-500/15 dark:text-leaf-300',
  green: 'bg-leaf-50 text-leaf-600 dark:bg-leaf-500/15 dark:text-leaf-300',
  red: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  blue: 'bg-navy-100 text-navy-800 dark:bg-white/10 dark:text-navy-100',
};
const STATUS_TONE = { approved: 'green', returned: 'green', active: 'blue', pending: 'lost', open: 'lost', rejected: 'red', removed: 'red' };
export const Badge = ({ value, tone }) => (
  <span className={`badge ${TONES[tone || STATUS_TONE[value] || 'blue']}`}>{String(value).replaceAll('_', ' ')}</span>
);

export const Spinner = ({ label = 'Loading' }) => (
  <div role="status" className="flex items-center justify-center gap-2 py-16 muted"><Loader2 className="animate-spin" size={20} />{label}…</div>
);
export const Empty = ({ title, children }) => (
  <div className="card flex flex-col items-center gap-2 py-12 text-center">
    <Inbox className="text-slate-400" size={36} /><p className="font-semibold">{title}</p><div className="muted">{children}</div>
  </div>
);
export const ErrorBox = ({ error, retry }) => (
  <div role="alert" className="card flex flex-col items-center gap-3 border-red-300 py-8 text-center">
    <AlertTriangle className="text-red-500" /><p className="text-sm">{error.message || 'Could not load this page.'}</p>
    {retry && <button className="btn-ghost" onClick={retry}>Try again</button>}
  </div>
);
/** One place for the loading / error / content states of a useLoad result. */
export const Loaded = ({ q, children }) =>
  q.error ? <ErrorBox error={q.error} retry={q.reload} /> : q.data === null ? <Spinner /> : children(q.data);

export const Field = ({ label, hint, className = '', children }) => (
  <label className={`block ${className}`}>
    <span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
  </label>
);
export const Page = ({ title, sub, action, children, narrow }) => (
  <div className={`wrap fade-in py-8 ${narrow ? '!max-w-2xl' : ''}`}>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>{sub && <p className="muted mt-1">{sub}</p>}</div>
      {action}
    </div>
    {children}
  </div>
);
