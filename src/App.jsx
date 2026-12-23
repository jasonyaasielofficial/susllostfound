import { Component, lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { Empty, Page, Spinner } from './components/ui.jsx';
import { useAuth } from './context.jsx';
import Home from './pages/Home.jsx';
import Browse from './pages/Browse.jsx';
import ItemDetail from './pages/ItemDetail.jsx';
import ReportForm from './pages/ReportForm.jsx';
import { ForgotPassword, Login, Register, ResetPassword } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Profile from './pages/Profile.jsx';
import ClaimDetail from './pages/ClaimDetail.jsx';
import Notifications from './pages/Notifications.jsx';
import Privacy from './pages/Privacy.jsx';
const Admin = lazy(() => import('./pages/admin/Admin.jsx')); // keeps the chart library out of the first load

function Protected({ children, admin }) {
  const { user, loading, isAdmin } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (admin && !isAdmin) return <Page title="Not allowed"><Empty title="Administrators only"><Link className="link" to="/">Go home</Link></Empty></Page>;
  return children;
}

class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    return this.state.error
      ? <Page title="Something went wrong"><button className="btn-primary" onClick={() => location.assign('/')}>Reload the app</button></Page>
      : this.props.children;
  }
}

// remount when the route parameter changes so no state leaks between records
const Keyed = ({ page: P, ...props }) => { const { id } = useParams(); return <P key={id || props.type} {...props} />; };

export default function App() {
  const { recovering } = useAuth();
  const { pathname } = useLocation();
  if (recovering && pathname !== '/reset-password') return <Navigate to="/reset-password" replace />;
  const p = (el) => <Protected>{el}</Protected>;
  return (
    <Layout>
      <ErrorBoundary key={pathname}>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/lost" element={<Browse key="lost" type="lost" />} />
            <Route path="/found" element={<Browse key="found" type="found" />} />
            <Route path="/items/:id" element={<Keyed page={ItemDetail} />} />
            <Route path="/items/:id/edit" element={p(<Keyed page={ReportForm} />)} />
            <Route path="/report/lost" element={p(<ReportForm key="lost" type="lost" />)} />
            <Route path="/report/found" element={p(<ReportForm key="found" type="found" />)} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/dashboard" element={p(<Dashboard />)} />
            <Route path="/profile" element={p(<Profile />)} />
            <Route path="/claims/:id" element={p(<Keyed page={ClaimDetail} />)} />
            <Route path="/notifications" element={p(<Notifications />)} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/admin" element={<Protected admin><Admin /></Protected>} />
            <Route path="*" element={<Page title="Page not found"><Link className="link" to="/">Back to home</Link></Page>} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}
