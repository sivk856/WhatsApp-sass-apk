import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Phone,
  FileText,
  Settings,
  Activity,
  MessageSquare,
  Send,
  Users,
  ShieldCheck,
  Bot,
  UserSquare2,
  CreditCard,
  LogOut,
  X,
  ArrowLeftRight,
  Menu,
} from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

export interface NavItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  shortLabel: string;
  path: string;
  roles: UserRole[];
  mobilePrimary?: boolean;
}

export const navItems: NavItem[] = [
  { icon: ShieldCheck, label: 'Admin Panel', shortLabel: 'Admin', path: '/super-admin', roles: ['SUPER_ADMIN'] },
  { icon: LayoutDashboard, label: 'Dashboard', shortLabel: 'Home', path: '/', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'], mobilePrimary: true },
  { icon: MessageSquare, label: 'Shared Inbox', shortLabel: 'Inbox', path: '/messages', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'AGENT'], mobilePrimary: true },
  { icon: Send, label: 'Broadcast', shortLabel: 'Broadcast', path: '/broadcast', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'], mobilePrimary: true },
  { icon: UserSquare2, label: 'CRM Contacts', shortLabel: 'CRM', path: '/crm', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'], mobilePrimary: true },
  { icon: Bot, label: 'AI Agent', shortLabel: 'AI', path: '/ai-agent', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'] },
  { icon: FileText, label: 'Templates', shortLabel: 'Templates', path: '/templates', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'] },
  { icon: Users, label: 'Team', shortLabel: 'Team', path: '/team', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { icon: CreditCard, label: 'Subscription', shortLabel: 'Billing', path: '/subscription', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER'] },
  { icon: Phone, label: 'Phone Numbers', shortLabel: 'Numbers', path: '/numbers', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { icon: Activity, label: 'Webhooks', shortLabel: 'Webhooks', path: '/webhooks', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { icon: Settings, label: 'Settings', shortLabel: 'Settings', path: '/settings', roles: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'AGENT'] },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile, onOpenMobile }: SidebarProps) {
  const { currentUser, currentTenant, isImpersonating, logout, stopImpersonation } = useAuth();

  const filteredNavItems = navItems.filter((item) =>
    currentUser ? item.roles.includes(currentUser.role) : false
  );

  const mobileTabs = filteredNavItems.filter((item) => item.mobilePrimary).slice(0, 4);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#111111] text-white border-r border-[#242424]">
      <div className="px-5 py-4 flex items-center justify-between border-b border-[#1f1f1f]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 bg-[#25D366] rounded-xl flex items-center justify-center shrink-0">
            <MessageSquare className="text-black w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="font-bold text-base tracking-tight block leading-tight">WA Cloud</span>
            <span className="text-[11px] text-gray-400 truncate block">{currentTenant?.name || 'Workspace'}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
        {filteredNavItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors',
                isActive
                  ? 'bg-[#25D366]/12 text-[#25D366]'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              )
            }
          >
            <item.icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-[#1f1f1f] space-y-2.5">
        <PWAInstallButton />

        {isImpersonating && (
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              stopImpersonation();
            }}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold hover:bg-amber-500/25 transition-colors cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Return to Admin</span>
          </button>
        )}

        <div className="bg-[#181818] border border-[#262626] rounded-xl p-3 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#25D366]/15 text-[#25D366] font-bold text-xs flex items-center justify-center shrink-0">
            {currentUser?.avatar || currentUser?.name?.slice(0, 2).toUpperCase() || 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-white truncate">{currentUser?.name}</p>
            <p className="text-[10px] text-gray-400 uppercase tracking-wider truncate">
              {currentUser?.role.replace('_', ' ')}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Sign Out"
            className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-full">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (App Mode) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#111111]/95 backdrop-blur-md border-t border-[#242424] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around">
        {mobileTabs.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[10px] font-semibold transition-colors min-w-[56px]',
                isActive ? 'text-[#25D366] bg-[#25D366]/10' : 'text-gray-400 hover:text-white'
              )
            }
          >
            <item.icon className="w-5 h-5" />
            <span>{item.shortLabel}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={onOpenMobile}
          className="flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[10px] font-semibold text-gray-400 hover:text-white min-w-[56px]"
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
