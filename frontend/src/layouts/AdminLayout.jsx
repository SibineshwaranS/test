import React from 'react';
import {
  LayoutDashboard,
  Users,
  FileCode2,
  ClipboardCheck,
  ShieldAlert,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'candidates', label: 'Candidates', icon: Users },
  { id: 'questions', label: 'Question Bank', icon: FileCode2 },
  { id: 'results', label: 'Results & Code', icon: ClipboardCheck },
  { id: 'monitoring', label: 'Monitoring Logs', icon: ShieldAlert },
  { id: 'settings', label: 'Assessment Policy', icon: Settings },
];

export default function AdminLayout({ activeTab, setActiveTab, user, onLogout, children }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const renderSidebar = () => (
    <div className="flex h-full flex-col bg-slatecorp-900 text-slate-300">
      <div className="border-b border-slate-800 px-5 py-4">
        <BrandLogo dark subtitle="Admin Console" />
      </div>

      <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4 space-y-3">
        <div className="rounded-xl bg-slate-800/70 p-3 text-xs">
          <div className="font-semibold text-white truncate">{user?.fullName || 'Administrator'}</div>
          <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0">{renderSidebar()}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{renderSidebar()}</div>
          <div className="flex-1 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <h1 className="text-base font-bold text-slate-900">
              {NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Dashboard'}
            </h1>
          </div>
          <div className="text-xs text-slate-500 font-medium hidden sm:block">
            Velai Illa Pattadhari Assessment
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
