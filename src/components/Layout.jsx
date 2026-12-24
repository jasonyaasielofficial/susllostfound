import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context.jsx';
import { supabase } from '../lib/supabase.js';

function useUnread(userId, path) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!userId) return setCount(0);
    const load = () => supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
      .then(({ count: c }) => setCount(c ?? 0));
    load();
    window.addEventListener('notifications-changed', load);
    const channel = supabase.channel(`n-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, load)
      .subscribe();
    return () => { window.removeEventListener('notifications-changed', load); supabase.removeChannel(channel); };
  }, [userId, path]);
  return count;
}

export default function Layout({ children }) {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const unread = useUnread(user?.id, pathname);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);

  const toggleTheme = () => {
    document.documentElement.classList.toggle('dark', !dark);
    try { localStorage.setItem('theme', dark ? 'light' : 'dark'); } catch { /* storage blocked */ }
    setDark(!dark);
  };
  const links = [['/lost', 'Lost items'], ['/found', 'Found items'], ['/report/lost', 'Report lost'], ['/report/found', 'Report found'],
    ...(user ? [['/dashboard', 'Dashboard'], ['/profile', 'Profile']] : []), ...(isAdmin ? [['/admin', 'Admin']] : [])];
  const nav = links.map(([to, label]) => (
    <NavLink key={to} to={to} className={({ isActive }) =>
      `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-white/15 text-white' : 'text-navy-100 hover:bg-white/10'}`}>{label}</NavLink>
  ));
  const icon = 'relative rounded-lg p-1.5 sm:p-2 text-navy-100 hover:bg-white/10';

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:bg-white focus:p-2">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-navy-900 shadow-lg shadow-navy-950/10">
        <div className="wrap flex h-16 items-center gap-2">
          <Link to="/" aria-label="SUSL Lost & Found home" className="mr-auto flex min-w-0 items-center gap-2">
            <img src="/logo.png" alt="" className="h-10 w-10 shrink-0 rounded-2xl object-cover" />
            <span className="whitespace-nowrap font-display text-xs font-extrabold tracking-wide text-white sm:text-sm">SUSL LOST &amp; FOUND</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">{nav}</nav>
          <button className={icon} onClick={toggleTheme} aria-label="Toggle light or dark theme">{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
          {user ? (
            <>
              <Link to="/notifications" className={icon} aria-label={`Notifications, ${unread} unread`}>
                <Bell size={19} />
                {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-leaf-500 px-1.5 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
              </Link>
              <button className={icon} aria-label="Log out" onClick={async () => { await signOut(); navigate('/'); }}><LogOut size={19} /></button>
            </>
          ) : <Link to="/login" className="btn-green !py-2">Log in</Link>}
          <button className={`${icon} lg:hidden`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu">{open ? <X /> : <Menu />}</button>
        </div>
        {open && <nav aria-label="Mobile" className="wrap fade-in flex flex-col pb-4 lg:hidden">{nav}</nav>}
      </header>
      {profile?.is_suspended && <p role="alert" className="bg-red-600 py-2 text-center text-sm text-white">Your account is suspended. Contact an administrator.</p>}
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t border-slate-200 py-8 dark:border-white/10">
        <div className="wrap muted grid grid-cols-1 items-center gap-2 text-center sm:grid-cols-3">
          <p className="sm:text-left">SUSL Lost &amp; Found · Lost It? Find It. Return It.</p>
          <div className="sm:text-center">
            <p>© {new Date().getFullYear()} SUSL Lost &amp; Found. All rights reserved.</p>
            <p>Designed and built by Jason Yaasiel</p>
          </div>
          <Link className="link sm:text-right" to="/privacy">Privacy and terms</Link>
        </div>
      </footer>
    </div>
  );
}
