import React, { useState } from 'react';
import {
  BookMarked,
  BookOpen,
  BookOpenCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  HelpCircle,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import type { AdminSection } from '../types/memorizer';

export interface NavItem {
  id: AdminSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { id: 'courses_catalog', label: 'Courses', shortLabel: 'Courses', icon: BookOpen },
  { id: 'exams', label: 'Exams', shortLabel: 'Exams', icon: CalendarClock },
  { id: 'users', label: 'Users', shortLabel: 'Users', icon: Users },
  { id: 'books_catalog', label: 'Books', shortLabel: 'Books', icon: BookMarked },
  { id: 'qb_catalog', label: 'Question Bank', shortLabel: 'Q. Bank', icon: HelpCircle },
  { id: 'articles_catalog', label: 'Articles', shortLabel: 'Articles', icon: FileText },
  { id: 'leaderboards', label: 'Leaderboards', shortLabel: 'Ranks', icon: Trophy },
  { id: 'templates', label: 'Templates & Guide', shortLabel: 'Templates', icon: FileSpreadsheet },
  { id: 'sources', label: 'Drive Sources', shortLabel: 'Sources', icon: FolderKanban },
  { id: 'settings', label: 'Global Config', shortLabel: 'Config', icon: Settings },
];

interface AdminLayoutProps {
  activeSection: AdminSection;
  catalogVersion: number;
  onSelectSection: (section: AdminSection) => void;
  onRefreshAll: () => void;
  isRefreshing: boolean;
  children: React.ReactNode;
}

export function AdminLayout({
  activeSection,
  catalogVersion,
  onSelectSection,
  onRefreshAll,
  isRefreshing,
  children,
}: AdminLayoutProps) {
  const { user, signOutUser, driveAccessToken, reconnectGoogleDrive, reconnectingDrive } =
    useAuth();
  const { showToast } = useToast();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  const handleNavClick = (section: AdminSection) => {
    onSelectSection(section);
    setMobileDrawerOpen(false);
  };

  const handleReconnectDrive = async () => {
    const token = await reconnectGoogleDrive();
    if (token) {
      showToast('Google Drive connected', 'success', 'Read-only Drive scanning is active.');
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen md:shrink-0 border-r border-slate-200 bg-white transition-[width] duration-150 ${
          sidebarCollapsed ? 'md:w-[72px]' : 'md:w-[248px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <BookOpenCheck className="h-4 w-4" />
            </div>
            {!sidebarCollapsed && (
              <span className="truncate font-display text-base font-semibold tracking-tight text-slate-900">
                Memorizer
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex min-h-[40px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-600' : 'text-slate-400'}`}
                />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3">
          {!sidebarCollapsed && (
            <div className="mb-2 rounded-lg bg-slate-50 px-3 py-2">
              <p className="truncate text-xs font-medium text-slate-900">
                {user?.displayName || 'Administrator'}
              </p>
              <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
            </div>
          )}
          <button
            type="button"
            onClick={signOutUser}
            title={sidebarCollapsed ? 'Sign Out' : undefined}
            className={`flex min-h-[40px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 whitespace-nowrap ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <BookOpenCheck className="h-4 w-4" />
                </div>
                <span className="font-display text-base font-semibold text-slate-900">
                  Memorizer Admin
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeSection;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-indigo-600' : 'text-slate-400'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 p-4">
              <p className="truncate text-xs font-medium text-slate-900">
                {user?.displayName || 'Administrator'}
              </p>
              <p className="truncate text-xs text-slate-500">{user?.email}</p>
              <button
                type="button"
                onClick={signOutUser}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-14 md:h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 md:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">Memorizer</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <h1 className="truncate font-display text-base font-semibold text-slate-900 md:text-lg">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden font-mono text-xs text-slate-500 lg:inline tabular-nums">
              Catalog v{catalogVersion}
            </span>

            {!driveAccessToken ? (
              <button
                type="button"
                onClick={handleReconnectDrive}
                disabled={reconnectingDrive}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap"
              >
                <HardDrive className="h-3.5 w-3.5" />
                {reconnectingDrive ? 'Connecting...' : 'Reconnect Google Drive'}
              </button>
            ) : (
              <span className="hidden items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 sm:inline-flex whitespace-nowrap">
                <HardDrive className="h-3.5 w-3.5" />
                Drive Connected
              </span>
            )}

            <button
              type="button"
              onClick={onRefreshAll}
              disabled={isRefreshing}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync Firestore</span>
              <span className="sm:hidden">Sync</span>
            </button>
          </div>
        </header>

        {/* Scrollable Viewport */}
        <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 pb-24 md:p-6 md:pb-8">
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom Nav */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid h-14 grid-cols-5 border-t border-slate-200 bg-white md:hidden"
      >
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = item.id === activeSection;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            !NAV_ITEMS.slice(0, 4).some((n) => n.id === activeSection)
              ? 'text-indigo-600'
              : 'text-slate-500'
          }`}
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
