import React from 'react';
import {
  Shield,
  LayoutGrid,
  Users,
  ShieldAlert,
  Bell,
  FolderOpen,
  BarChart2,
} from 'lucide-react';

export default function Sidebar({ activeTab, setActiveTab }) {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { id: 'gnn', label: 'Flagged Accounts', icon: Users },
    { id: 'interception', label: 'Hold Tester', icon: ShieldAlert },
    { id: 'alerts', label: 'Alerts', icon: Bell },
    { id: 'cases', label: 'Case Files', icon: FolderOpen },
    { id: 'analytics', label: 'Analytics', icon: BarChart2 },
  ];

  return (
    <aside className="w-60 bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 h-screen sticky top-0 overflow-y-auto select-none">
      <div>
        {/* Brand */}
        <div className="p-5 border-b border-slate-100 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center text-white font-bold icon-3d">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-extrabold text-base text-slate-900 tracking-tight">
              RingTrace
            </div>
            <div className="text-xs text-slate-500 font-medium">Fraud Monitor</div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 flex flex-col gap-1.5">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white font-semibold btn-3d'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100/90 font-medium'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Status */}
      <div className="p-4 border-t border-slate-100 text-xs text-slate-500 bg-slate-50/60">
        <div className="flex items-center gap-2 font-medium text-slate-700">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>4 Banks Connected</span>
        </div>
      </div>
    </aside>
  );
}
