/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Menu, MessageSquare, ArrowLeftRight, Loader2 } from 'lucide-react';
import { Sidebar, navItems } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { Numbers } from './components/Numbers';
import { Templates } from './components/Templates';
import { SharedInbox } from './components/SharedInbox';
import { Broadcast } from './components/Broadcast';
import { CRM } from './components/CRM';
import { AIAgent } from './components/AIAgent';
import { Team } from './components/Team';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { SubscriptionPlans } from './components/SubscriptionPlans';
import { Settings } from './components/Settings';
import { Webhooks } from './components/Webhooks';
import { AuthScreen } from './components/AuthScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FirebaseProvider } from './context/FirebaseContext';
import { ToastProvider } from './context/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UserRole } from './types';

function ProtectedRoute({ roles, children }: { roles: UserRole[]; children: React.ReactElement }) {
  const { currentUser } = useAuth();
  if (!currentUser) return null;
  if (!roles.includes(currentUser.role)) {
    const fallback = currentUser.role === 'AGENT' ? '/messages' : '/';
    return <Navigate to={fallback} replace />;
  }
  return children;
}

function AppShell() {
  const { currentUser, currentTenant, loading, isImpersonating, stopImpersonation } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex flex-col items-center justify-center gap-3 text-gray-400">
        <Loader2 className="w-7 h-7 animate-spin text-[#25D366]" />
        <span className="text-sm font-medium">Loading WA Cloud...</span>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen />;
  }

  const activeNav = navItems.find((n) =>
    n.path === '/' ? location.pathname === '/' : location.pathname.startsWith(n.path)
  );
  const isInboxRoute = location.pathname.startsWith('/messages');

  return (
    <div className="flex h-dvh w-full bg-[#0a0a0a] text-gray-100 overflow-hidden">
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onOpenMobile={() => setMobileMenuOpen(true)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Mobile App Header */}
        <header className="lg:hidden shrink-0 bg-[#111111]/95 backdrop-blur-md border-b border-[#242424] px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-1.5 rounded-lg text-gray-300 hover:bg-white/10"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="w-7 h-7 bg-[#25D366] rounded-lg flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4 text-black" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate leading-tight">
                {activeNav?.label || 'WA Cloud'}
              </p>
              <p className="text-[10px] text-gray-400 truncate leading-tight">
                {currentTenant?.name}
              </p>
            </div>
          </div>
          <PWAInstallButton compact />
        </header>

        {/* Impersonation Banner */}
        {isImpersonating && (
          <div className="shrink-0 bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 flex items-center justify-between gap-3 text-xs text-amber-200">
            <span className="truncate">
              Viewing workspace <strong>{currentTenant?.name}</strong> as Customer Admin
            </span>
            <button
              type="button"
              onClick={stopImpersonation}
              className="shrink-0 flex items-center gap-1.5 bg-amber-500 text-black font-bold px-3 py-1 rounded-lg hover:bg-amber-400 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Exit
            </button>
          </div>
        )}

        {/* Main Scrollable App Viewport */}
        <main
          className={
            isInboxRoute
              ? 'flex-1 min-h-0 overflow-hidden pb-[62px] lg:pb-0'
              : 'flex-1 min-h-0 overflow-y-auto pb-24 lg:pb-6'
          }
        >
          <Routes>
            <Route
              path="/"
              element={
                currentUser.role === 'AGENT' ? (
                  <Navigate to="/messages" replace />
                ) : (
                  <Dashboard />
                )
              }
            />
            <Route
              path="/super-admin"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN']}>
                  <SuperAdminPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/messages"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'AGENT']}>
                  <SharedInbox />
                </ProtectedRoute>
              }
            />
            <Route
              path="/broadcast"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'MANAGER']}>
                  <Broadcast />
                </ProtectedRoute>
              }
            />
            <Route
              path="/crm"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'MANAGER']}>
                  <CRM />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ai-agent"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'MANAGER']}>
                  <AIAgent />
                </ProtectedRoute>
              }
            />
            <Route
              path="/templates"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'MANAGER']}>
                  <Templates />
                </ProtectedRoute>
              }
            />
            <Route
              path="/team"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN']}>
                  <Team />
                </ProtectedRoute>
              }
            />
            <Route
              path="/subscription"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'MANAGER']}>
                  <SubscriptionPlans />
                </ProtectedRoute>
              }
            />
            <Route
              path="/numbers"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN']}>
                  <Numbers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/webhooks"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN']}>
                  <Webhooks />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'AGENT']}>
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to={currentUser.role === 'AGENT' ? '/messages' : '/'} replace />} />
          </Routes>
        </main>
      </div>
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <FirebaseProvider>
          <AuthProvider>
            <Router>
              <AppShell />
            </Router>
          </AuthProvider>
        </FirebaseProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
