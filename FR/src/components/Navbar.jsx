import React from 'react';
import { LuLayoutDashboard, LuFactory, LuUsers, LuLogOut } from 'react-icons/lu';
import ZenoxLogo from '../assets/Zenox_Logo_nav.png'
import ZenoxLogoWhite from '../assets/Zenox_Logo_white.png' // same logo with white letters, for the dark map


const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LuLayoutDashboard },
  { id: 'plants', label: 'All Plants', icon: LuFactory },
  { id: 'users', label: 'Users', icon: LuUsers },
];

const ITEM_WIDTH_REM = 8.5; // every tab has the same width so the highlight can slide by index

const LIGHT_PAGE = {
  brand: 'text-[#3F3A4A]',
  sub: 'text-[#7560AD]',
  tab: 'text-[#5E5868] hover:text-[#7560AD]',
  count: 'text-[#3F3A4A]',
  divider: 'bg-[#D5DDCB]',
  name: 'text-[#3F3A4A]',
  role: 'text-[#716B7A]',
  logout: 'text-[#716B7A] hover:bg-rose-50 hover:text-rose-600',
};

const DARK_PAGE = {
  brand: 'text-white drop-shadow',
  sub: 'text-[#C9BCE6]',
  tab: 'text-white/80 hover:text-white',
  count: 'text-[#3F3A4A]',
  divider: 'bg-white/25',
  name: 'text-white',
  role: 'text-white/70',
  logout: 'text-white/80 hover:bg-white/15 hover:text-white',
};

// Status chips on the right. `filter` is what the Dashboard map shows when clicked:
// ONLINE shows every plant; the others show only plants in that status.
const STATUS_CHIPS = [
  {
    label: 'ONLINE', filter: 'ALL', title: 'Plants online (click to show all plants)',
    value: (counts) => `${counts.online}/${counts.total}`,
    colors: 'bg-emerald-50 border-emerald-200 text-emerald-700', dot: 'bg-emerald-500', ring: 'ring-emerald-500', pulse: true,
  },
  {
    label: 'FAULT', filter: 'FAULT', title: 'Show plants with a fault',
    value: (counts) => counts.fault,
    colors: 'bg-rose-50 border-rose-200 text-rose-700', dot: 'bg-rose-500', ring: 'ring-rose-500', pulse: true,
  },
  {
    label: 'WARNING', filter: 'WARNING', title: 'Show plants with a warning',
    value: (counts) => counts.warning,
    colors: 'bg-amber-50 border-amber-200 text-amber-700', dot: 'bg-amber-500', ring: 'ring-amber-500',
  },
  {
    label: 'OFFLINE', filter: 'OFFLINE', title: 'Show offline plants',
    value: (counts) => counts.offline,
    colors: 'bg-slate-100 border-slate-200 text-slate-600', dot: 'bg-slate-400', ring: 'ring-slate-400',
  },
];

const EMPTY_COUNTS = { total: 0, online: 0, fault: 0, warning: 0, offline: 0 };

const Navbar = ({
  activeItem,
  setActiveItem,
  statusCounts = EMPTY_COUNTS,
  statusFilter = null, // the Dashboard's current filter, or null on other pages
  onStatusChipClick,
  onDark = false,
  user = 'Admin',
  onLogout,
}) => {
  const initials = user.slice(0, 2).toUpperCase();
  const activeIndex = Math.max(0, NAV_ITEMS.findIndex((item) => item.id === activeItem));
  const c = onDark ? DARK_PAGE : LIGHT_PAGE;

  return (
    <header className="absolute inset-x-0 top-0 z-1100 h-14 flex items-center justify-between gap-4 px-5 bg-transparent backdrop-blur-md select-none">
      
      {/* Brand: no background box. On the dark map the white-lettered logo is used,
          on light pages the normal navy one, so the wordmark always reads clearly. */}
      <button
        type="button"
        onClick={() => setActiveItem('dashboard')}
        aria-label="Zenox – go to dashboard"
        className="flex h-14 shrink-0 items-center py-1 cursor-pointer transition-opacity hover:opacity-80"
      >
        <img
          src={onDark ? ZenoxLogoWhite : ZenoxLogo}
          alt="Zenox"
          draggable="false"
          className="h-full w-auto object-contain"
        />
      </button>


      <nav aria-label="Main">
        <div className="relative flex rounded-full p-1">
          <span
            aria-hidden="true"
            className="absolute top-1 bottom-1 left-1 rounded-full bg-brand-purple shadow-md shadow-brand-purple/35 transition-transform duration-300 ease-out"
            style={{ width: `${ITEM_WIDTH_REM}rem`, transform: `translateX(${activeIndex * 100}%)` }}
          />
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeItem;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveItem(item.id)}
                aria-current={isActive ? 'page' : undefined}
                style={{ width: `${ITEM_WIDTH_REM}rem` }}
                className={`relative z-10 flex h-8 items-center justify-center gap-2 rounded-full text-xs font-bold transition-colors duration-200 cursor-pointer ${
                  isActive ? 'text-white' : c.tab
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Live status + user */}
      <div className="flex items-center gap-3">
        {/* Status chips: click to filter the Dashboard map (ONLINE shows all plants) */}
        <div className="hidden md:flex items-center gap-2">
          {STATUS_CHIPS.map((chip) => {
            const isSelected = statusFilter === chip.filter;
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => onStatusChipClick(chip.filter)}
                aria-pressed={isSelected}
                title={chip.title}
                className={`flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${chip.colors} ${
                  isSelected ? `ring-2 ${chip.ring}` : 'hover:brightness-95'
                }`}
              >
                <span className="relative flex size-2">
                  {chip.pulse && <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-75 ${chip.dot}`} />}
                  <span className={`relative inline-flex size-2 rounded-full ${chip.dot}`} />
                </span>
                {chip.label}
                <span className={`font-extrabold tabular-nums ${c.count}`}>{chip.value(statusCounts)}</span>
              </button>
            );
          })}
        </div>

        <div className={`h-7 w-px ${c.divider}`} />

        <div className="flex items-center gap-2" title={`Signed in as ${user}`}>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-linear-to-br from-[#DDD3EE] to-[#C9BCE6] text-[11px] font-extrabold text-[#5E4A96] ring-2 ring-white">
            {initials}
          </div>
          <div className="hidden lg:flex flex-col leading-tight">
            <span className={`text-xs font-bold ${c.name}`}>{user}</span>
            <span className={`text-[10px] font-medium ${c.role}`}>Administrator</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          title="Sign out"
          aria-label="Sign out"
          className={`flex h-8 w-8 items-center justify-center hover:text-red-500 rounded-full transition-colors cursor-pointer ${c.logout}`}
        >
          <LuLogOut className="h-4 w-4 " />
        </button>
      </div>
    </header>
  );
};

export default Navbar;
