import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ConfirmProvider } from './context/ConfirmContext';
import { UpdateProvider } from './context/UpdateContext';
import { Toaster } from 'react-hot-toast';
import ProtectedRoute from './components/ProtectedRoute';
import Dashboard from './pages/Dashboard';
import Login from './pages/LoginPage';
import RegisterStorePage from './pages/RegisterStorePage';
import POSTerminal from './pages/POSTerminal';
import ReportsPage from './pages/ReportsPage';
import DailySettlementPage from './pages/DailySettlementPage';
import ProductsPage from './pages/ProductsPage';
import BarcodePage from './pages/BarcodePage';
import ProfilePage from './pages/ProfilePage';
import PrinterSettingsPage from './pages/PrinterSettingsPage';
import InventoryPage from './pages/InventoryPage';
import SystemUpdatePage from './pages/SystemUpdatePage';
import DashboardLayout from './layouts/DashboardLayout';

function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <ConfirmProvider>
          <UpdateProvider>
            <Router>
            <div className="min-h-dvh bg-paper text-ink overflow-x-clip font-sans transition-colors duration-200">
              <Toaster
                position="top-right"
                toastOptions={{
                  duration: 4000,
                  style: {
                    background: 'var(--color-paper-2)',
                    color: 'var(--color-ink)',
                    border: '1px solid var(--color-rule)',
                    borderRadius: 'var(--radius-inner)',
                  },
                  success: {
                    iconTheme: {
                      primary: 'var(--color-success)',
                      secondary: 'var(--color-paper-2)',
                    },
                    style: {
                      background: 'var(--color-success-bg)',
                      color: 'var(--color-success-ink)',
                      border: '1px solid var(--color-success)',
                      fontWeight: 500,
                    },
                  },
                  error: {
                    iconTheme: {
                      primary: 'var(--color-error)',
                      secondary: 'var(--color-paper-2)',
                    },
                    style: {
                      background: 'var(--color-error-bg)',
                      color: 'var(--color-error-ink)',
                      border: '1px solid var(--color-error)',
                      fontWeight: 500,
                    },
                  },
                }}
              />
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<RegisterStorePage />} />

                {/* Admin Dashboard Layout Routes */}
                <Route element={<DashboardLayout />}>
                  <Route path="/" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager', 'cashier']}>
                      <Dashboard />
                    </ProtectedRoute>
                  } />

                  <Route path="/reports" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager', 'owner']} requiredPermission="reports.view">
                      <ReportsPage />
                    </ProtectedRoute>
                  } />

                  <Route path="/daily-settlement" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager', 'owner', 'cashier']} requiredPermission="settlement.view">
                      <DailySettlementPage />
                    </ProtectedRoute>
                  } />

                  <Route path="/products" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager', 'cashier']} requiredPermission="products.view">
                      <ProductsPage />
                    </ProtectedRoute>
                  } />

                  <Route path="/barcodes" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager']} requiredPermission="barcode.print">
                      <BarcodePage />
                    </ProtectedRoute>
                  } />

                  <Route path="/inventory" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager']} requiredPermission="inventory.view">
                      <InventoryPage />
                    </ProtectedRoute>
                  } />

                  <Route path="/profile" element={
                    <ProtectedRoute>
                      <ProfilePage />
                    </ProtectedRoute>
                  } />

                  <Route path="/settings/printer" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager', 'cashier']} requiredPermission="settings.printer">
                      <PrinterSettingsPage />
                    </ProtectedRoute>
                  } />

                  <Route path="/updates" element={
                    <ProtectedRoute allowedRoles={['admin', 'manager', 'cashier']}>
                      <SystemUpdatePage />
                    </ProtectedRoute>
                  } />

                  <Route path="/settings" element={<Navigate to="/settings/printer" replace />} />
                </Route>

                {/* POS has its own layout */}
                <Route path="/pos" element={
                  <ProtectedRoute allowedRoles={['admin', 'cashier', 'manager']} requiredPermission="pos.access">
                    <POSTerminal />
                  </ProtectedRoute>
                } />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
          </Router>
          </UpdateProvider>
        </ConfirmProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

export default App;
