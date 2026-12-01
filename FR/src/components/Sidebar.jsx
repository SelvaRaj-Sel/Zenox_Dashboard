import React, { useState } from 'react';
import {
  LuLayoutDashboard,
  LuFactory,
  LuUsers,
  LuLayers,
  LuLogOut,
} from 'react-icons/lu';

const Sidebar = ({ activeItem: controlledActive, setActiveItem: controlledSetActive }) => {
  const [internalActive, setInternalActive] = useState('dashboard');
  const activeItem = controlledActive !== undefined ? controlledActive : internalActive;
  const setActiveItem = controlledSetActive !== undefined ? controlledSetActive : setInternalActive;

  const navItems = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LuLayoutDashboard,
    },
    {
      id: 'plants',
      label: 'All Plants',
      icon: LuFactory,
    },
    {
      id: 'users',
      label: 'Users',
      icon: LuUsers,
    },
  ];

  return (
    <aside className="fixed top-0 left-0 h-screen w-15 z-50 flex flex-col justify-between items-center py-6 bg-[#E8E1F4]/70 backdrop-blur-md shadow-[4px_0_24px_rgba(117,96,173,0.15)] border-r border-[#D5DDCB]/60 text-[#494354] select-none">
      
      {/* 1. TOP: Only Zenox Logo with Glow & Hover Name */}
      <div className="relative group cursor-pointer">
        <div className="relative flex items-center justify-center w-11 h-9 rounded-2xl bg-[#7560AD] text-white shadow-md shadow-[#7560AD]/25 ring-1 ring-white/30 transition-all duration-300 group-hover:scale-110 group-hover:shadow-[0_0_22px_rgba(117,96,173,0.7)] group-hover:ring-2 group-hover:ring-[#7560AD]">
          <LuLayers className="w-5 h-5 text-[#FFF9EC] transition-transform duration-300 group-hover:rotate-6" />
          
          {/* Active status pulse dot */}
          {/* <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#7560AD] opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#7560AD]"></span>
          </span> */}
        </div>

        {/* Logo Tooltip on Hover */}
        <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center z-50 pointer-events-none">
          <div className="px-3 py-1.5 bg-[#FFF9EC] text-[#494354] text-xs font-bold rounded-lg shadow-xl border border-[#D5DDCB] whitespace-nowrap flex items-center gap-1.5 animate-in fade-in zoom-in-95 duration-150">
            <span className="tracking-wide">ZENOX</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-[#DDD3EE] text-[#7560AD] font-extrabold border border-[#D5DDCB]">
              FR
            </span>
          </div>
        </div>
      </div>

      {/* 2. CENTER: 3 Navigation Items (Dashboard, All Plants, Users) */}
      <nav className="flex flex-col items-center gap-4 w-full px-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeItem === item.id;

          return (
            <div key={item.id} className="relative group w-full flex justify-center">
              <button
                onClick={() => setActiveItem(item.id)}
                aria-label={item.label}
                className={`relative flex items-center justify-center w-12 h-9 rounded-xl transition-all duration-300 cursor-pointer ${
                  isActive
                    ? 'bg-[#7560AD] text-white shadow-lg shadow-[#7560AD]/35 ring-1 ring-[#7560AD]'
                    : 'text-[#494354] hover:bg-[#DDD3EE] hover:text-[#494354] hover:shadow-[0_0_15px_rgba(117,96,173,0.3)]'
                }`}
              >
                {/* Active Indicator on left border */}
                {isActive && (
                  <span className="absolute -left-3 top-1/2 -translate-y-1/2 w-1.5 h-6 bg-[#7560AD] rounded-r-full shadow-sm" />
                )}

                {/* Icon with hover bounce */}
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isActive ? 'scale-110' : 'group-hover:scale-110'
                  }`}
                />
              </button>

              {/* Tooltip: Shows Name on hover */}
              <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center z-50 pointer-events-none">
                <div className="px-3 py-1.5 bg-[#FFF9EC] text-[#494354] text-xs font-bold rounded-lg shadow-xl border border-[#D5DDCB] whitespace-nowrap animate-in fade-in zoom-in-95 duration-150">
                  {item.label}
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* 3. BOTTOM: User Profile & Sign Out */}
      <div className="flex flex-col items-center gap-3 w-full">
        {/* User Avatar with Hover Glow */}
        <div className="relative group cursor-pointer">
          <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-[#FFF9EC] border border-[#D5DDCB] text-[#7560AD] font-bold text-xs shadow-sm transition-all duration-300 group-hover:scale-105 group-hover:shadow-[0_0_15px_rgba(117,96,173,0.4)] group-hover:border-[#7560AD]">
            AD
            {/* Online Green dot */}
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 border-2 border-[#FFF9EC] rounded-full"></span>
          </div>

          {/* User Name Tooltip on hover */}
          <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center z-50 pointer-events-none">
            <div className="px-3 py-1.5 bg-[#FFF9EC] text-[#494354] text-xs font-semibold rounded-lg shadow-xl border border-[#D5DDCB] whitespace-nowrap flex flex-col">
              <span className="font-bold text-[#494354]">Admin User</span>
              <span className="text-[10px] text-[#716B7A]">admin@zenox.io</span>
            </div>
          </div>
        </div>

        {/* Logout Button */}
        <div className="relative group cursor-pointer">
          <button
            title="Sign Out"
            className="flex items-center justify-center w-9 h-9 rounded-lg text-[#716B7A] hover:text-[#7560AD] hover:bg-[#DDD3EE] transition-all duration-200 cursor-pointer"
          >
            <LuLogOut className="w-4 h-4" />
          </button>
          
          <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center z-50 pointer-events-none">
            <div className="px-2.5 py-1 bg-[#FFF9EC] text-[#494354] text-xs font-semibold rounded-lg shadow-xl border border-[#D5DDCB] whitespace-nowrap">
              Sign Out
            </div>
          </div>
        </div>
      </div>

    </aside>
  );
};

export default Sidebar;
