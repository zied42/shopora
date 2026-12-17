import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider } from './context/LanguageContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import AdminDashboard from './pages/admin/Dashboard';
import AdminUsers from './pages/admin/Users';
import AdminProducts from './pages/admin/Products';
import AdminOrders from './pages/admin/Orders';
import AdminSupport from './pages/admin/Support';
import AdminInventory from './pages/admin/Inventory';
import DsCatalog from './pages/dropshipper/Catalog';
import ProductPage from './pages/dropshipper/ProductPage';
import DsCommandes from './pages/dropshipper/Commandes';
import DsSupport from './pages/dropshipper/Support';
import MyProducts from './pages/dropshipper/MyProducts';
import PaymentResult from './pages/PaymentResult';
import Profile from './pages/Profile';
import RolePortals from './RolePortals';
import DevSecOpsDashboard from './pages/DevSecOpsDashboard';

function HomeRedirect() {
  const { user } = useAuth();
  const destination = user?.role === 'admin' ? '/admin'
    : user?.role === 'chef' ? '/chef'
    : user?.role === 'support' ? '/support/desk'
    : user?.role === 'stocking' ? '/stocking'
    : user?.role === 'confirmateur' ? '/confirmateur'
    : user?.role === 'fournisseur' || user?.role === 'seller' ? '/fournisseur'
    : '/shop';
  return <Navigate to={user ? destination : '/login'} replace />;
}

function GlobalToastHost() {
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: 'error' | 'info' }[]>([]);

  useEffect(() => {
    let nextId = 1;
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string; tone?: 'error' | 'info' }>).detail;
      const message = detail?.message?.trim();
      if (!message) return;
      const id = nextId++;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone: detail?.tone ?? 'error' }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    };
    window.addEventListener('shopora:toast', onToast);
    return () => window.removeEventListener('shopora:toast', onToast);
  }, []);

  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed end-4 top-4 z-[110] flex w-[min(92vw,24rem)] flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="alert"
          className="pointer-events-auto flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm text-rose-700 shadow-lg dark:border-rose-900/60 dark:bg-slate-900 dark:text-rose-300"
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            className="text-xs font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <GlobalToastHost />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<HomeRedirect />} />
              <Route path="/login" element={<Login />} />
              <Route path="/staff-login" element={<Login staffOnly />} />
              <Route path="/register" element={<Register />} />
              <Route path="/devsecops" element={<DevSecOpsDashboard />} />

              <Route element={<ProtectedRoute roles={['admin', 'support', 'chef', 'stocking', 'confirmateur', 'dropshipper', 'fournisseur', 'customer', 'seller']} />}>
                <Route path="/profile" element={<Profile />} />
              </Route>

              <Route element={<ProtectedRoute roles={['admin']} />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/users" element={<AdminUsers />} />
                <Route path="/admin/products" element={<AdminProducts />} />
                <Route path="/admin/orders" element={<AdminOrders />} />
                <Route path="/admin/inventory" element={<AdminInventory />} />
                <Route path="/admin/support" element={<AdminSupport />} />
              </Route>

              <Route element={<ProtectedRoute roles={['customer', 'dropshipper']} />}>
                <Route path="/shop" element={<DsCatalog />} />
                <Route path="/shop/:id" element={<ProductPage />} />
                <Route path="/saved" element={<MyProducts />} />
                <Route path="/orders/*" element={<DsCommandes />} />
                <Route path="/support" element={<DsSupport />} />
                <Route path="/payment/result" element={<PaymentResult />} />
              </Route>
              <Route path="*" element={<RolePortals />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
