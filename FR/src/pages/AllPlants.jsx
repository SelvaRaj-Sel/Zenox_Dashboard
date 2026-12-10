import React, { useState } from 'react';
import LocationPicker from '../components/LocationPicker';
import {
  LuPlus,
  LuSearch,
  LuX,
  LuChevronLeft,
  LuChevronRight,
} from 'react-icons/lu';

// Same colours as the Dashboard pins and DetailCard badge
const STATUS_STYLES = {
  online: { label: 'Online', badge: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30', dot: 'bg-emerald-500 animate-pulse' },
  warning: { label: 'Warning', badge: 'bg-amber-500/10 text-amber-700 border-amber-500/30', dot: 'bg-amber-500' },
  fault: { label: 'Fault', badge: 'bg-rose-500/10 text-rose-700 border-rose-500/30', dot: 'bg-rose-500 animate-pulse' },
  offline: { label: 'Offline', badge: 'bg-slate-500/10 text-slate-600 border-slate-400/40', dot: 'bg-slate-400' },
};

const NO_PLANTS = [];
const PAGE_SIZE = 20;

// Page numbers to show: first, last, and the pages around the current one, with '…' gaps.
function pageItems(current, total) {
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const items = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) items.push(`gap-${p}`);
    items.push(p);
  });
  return items;
}

const AllPlants = ({ plants = NO_PLANTS, onAddPlant, onRemovePlant, onEditPlant }) => {
  const plantList = plants;
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  // 'newest' (default: last added plant first) | 'nameAsc' | 'nameDesc'
  const [sortMode, setSortMode] = useState('newest');
  const [page, setPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);

  // Form State for Add Plant
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    location: '',
    coords: null,
    mqttTopic: '',
    vncIp: '',
  });

  const openAddModal = () => {
    setEditingId(null);
    setError('');
    setFormData({ name: '', code: '', location: '', coords: null, mqttTopic: '', vncIp: '' });
    setIsModalOpen(true);
  };

  const openEditModal = (plant) => {
    setEditingId(plant.id);
    setError('');
    setFormData({
      name: plant.name,
      code: plant.code || '',
      location: plant.location,
      coords: plant.coords ?? null,
      mqttTopic: plant.mqttTopic || '',
      vncIp: plant.vncIp || '',
    });
    setIsModalOpen(true);
  };

  // Filter & Sort Logic
  const filteredPlants = plantList
    .filter((plant) => {
      const q = searchQuery.toLowerCase();
      return (
        plant.name.toLowerCase().includes(q) ||
        plant.location.toLowerCase().includes(q) ||
        (plant.code && plant.code.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (sortMode === 'nameAsc') return a.name.localeCompare(b.name);
      if (sortMode === 'nameDesc') return b.name.localeCompare(a.name);
      return Number(b.id) - Number(a.id); // newest first (IDs increase as plants are added)
    });

  // Pagination: PAGE_SIZE plants per page; the rest go to the next pages.
  const totalPages = Math.max(1, Math.ceil(filteredPlants.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages); // stays valid after removals or a new search
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pagePlants = filteredPlants.slice(pageStart, pageStart + PAGE_SIZE);
  const goToPage = (p) => setPage(Math.max(1, Math.min(totalPages, p)));
  const handleSearchChange = (value) => {
    setSearchQuery(value);
    setPage(1);
  };

  // Handle Remove Row
  const handleRemove = async (id) => {
    if (removingId !== null) return;
    setError('');
    setRemovingId(id);
    try {
      await onRemovePlant(id);
    } catch (error) {
      setError(error.message || 'Unable to remove the plant. Please try again.');
    } finally {
      setRemovingId(null);
    }
  };

  // Handle Form Submit for Adding Plant
  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!formData.name.trim() || !formData.location.trim()) return;

    setSaving(true);
    setError('');
    try {
      const payload = {
        code: formData.code.trim(),
        name: formData.name.trim(),
        location: formData.location.trim(),
        coords: formData.coords,
        mqttTopic: formData.mqttTopic.trim(),
        vncIp: formData.vncIp.trim(),
      };
      if (editingId !== null) {
        await onEditPlant(editingId, payload);
      } else {
        await onAddPlant(payload);
      }
      setFormData({ name: '', code: '', location: '', coords: null, mqttTopic: '', vncIp: '' });
      setIsModalOpen(false);
      setEditingId(null);
    } catch (error) {
      setError(error.message || 'Unable to save the plant. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full bg-[#EDF3E4] text-[#494354] p-8 pt-20 overflow-y-auto">
      {/* Top Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-[#494354] tracking-tight">All Plants</h1>
            <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-[#DDD3EE] text-[#7560AD] border border-[#D5DDCB]">
              {plantList.length} Plants
            </span>
          </div>
          <p className="text-xs text-[#716B7A] font-medium mt-1">
            Real-time status, connected devices, and active alerts across all installations
          </p>
        </div>

        {/* Top Right Corner: Add Plants Button */}
        <div className="flex items-center gap-3 self-end sm:self-auto">
          {/* Quick Search */}
          <div className="relative w-64 hidden md:block">
            <LuSearch className="w-4 h-4 text-[#716B7A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search plants or location..."
              className="w-full pl-9 pr-3.5 py-2 text-xs bg-[#FFF9EC] border border-[#D5DDCB] rounded-xl text-[#494354] placeholder-[#716B7A] focus:outline-none focus:border-[#7560AD] shadow-xs"
            />
          </div>

          <button
            onClick={openAddModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#7560AD] hover:bg-[#645094] text-white font-bold text-xs rounded-xl shadow-md shadow-[#7560AD]/25 transition-all transform hover:-translate-y-0.5 cursor-pointer"
          >
            <LuPlus className="w-4 h-4 text-[#FFF9EC]" />
            <span>Add Plants</span>
          </button>
        </div>
      </div>

      {/* Mobile Search (visible only on small screens) */}
      <div className="md:hidden relative mb-4">
        <LuSearch className="w-4 h-4 text-[#716B7A] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Search plants or location..."
          className="w-full pl-9 pr-3.5 py-2 text-xs bg-[#FFF9EC] border border-[#D5DDCB] rounded-xl text-[#494354] placeholder-[#716B7A] focus:outline-none focus:border-[#7560AD] shadow-xs"
        />
      </div>

      {/* Plants Single-Line Table Container */}
      {error && !isModalOpen && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}
      <div className="bg-[#FFF9EC] border border-[#D5DDCB] rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            {/* Table Header */}
            <thead>
              <tr className="border-b border-[#D5DDCB] bg-[#E8E1F4]/40 text-[11px] font-bold uppercase tracking-wider text-[#716B7A]">
                <th
                  onClick={() =>
                    setSortMode((m) => (m === 'newest' ? 'nameAsc' : m === 'nameAsc' ? 'nameDesc' : 'newest'))
                  }
                  title={
                    sortMode === 'newest'
                      ? 'Sorted: newest first. Click to sort by name A-Z'
                      : sortMode === 'nameAsc'
                        ? 'Sorted: name A-Z. Click to sort Z-A'
                        : 'Sorted: name Z-A. Click to sort newest first'
                  }
                  className="py-3.5 pl-6 pr-4 cursor-pointer hover:text-[#7560AD] select-none transition-colors"
                >
                  <div className="flex items-center gap-1 text-[#7560AD]">
                    <span>PLANT</span>
                    <span className="text-xs">
                      {sortMode === 'nameAsc' ? 'A-Z ▴' : sortMode === 'nameDesc' ? 'Z-A ▾' : 'Newest'}
                    </span>
                  </div>
                </th>
                <th className="py-3.5 px-4">LOCATION</th>
                <th className="py-3.5 px-4">STATUS</th>
                <th className="py-3.5 px-4">FAULTS</th>
                <th className="py-3.5 px-4">ADDED</th>
                <th className="py-3.5 pr-6 pl-4 text-right">ACTION</th>
              </tr>
            </thead>

            {/* Table Body - Single Line Rows */}
            <tbody className="divide-y divide-[#D5DDCB]/60 text-sm">
              {pagePlants.map((plant) => (
                <tr
                  key={plant.id}
                  className="hover:bg-[#DDD3EE]/35 transition-colors group"
                >
                  {/* Column 1: Plant Name & Code Badge */}
                  <td className="py-4 pl-6 pr-4 align-middle">
                    <div className="flex flex-col">
                      <span className="font-bold text-sm text-[#494354] leading-tight">
                        {plant.name}
                      </span>
                      {plant.code && (
                        <span className="inline-block mt-1 w-fit text-[10px] font-semibold tracking-wider text-[#716B7A] bg-[#E8E1F4] border border-[#D5DDCB] px-2 py-0.5 rounded-md">
                          {plant.code}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Column 2: Location */}
                  <td className="py-4 px-4 text-xs font-medium text-[#716B7A] align-middle whitespace-nowrap">
                    {plant.location}
                  </td>

                  {/* Column 3: Device Status */}
                  <td className="py-4 px-4 align-middle whitespace-nowrap">
                    {(() => {
                      const style = STATUS_STYLES[plant.status] || STATUS_STYLES.offline;
                      return (
                        <span
                          title={plant.lastSeenText ? `Last data: ${plant.lastSeenText}` : undefined}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${style.badge}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${style.dot}`}></span>
                          {style.label}
                        </span>
                      );
                    })()}
                  </td>

                  {/* Column 4: Faults (alarm tags or communication lost) */}
                  <td className="py-4 px-4 align-middle text-xs max-w-65">
                    {plant.faultReason ? (
                      <span
                        title={plant.faultReason}
                        className={`block truncate font-semibold ${
                          plant.status === 'fault'
                            ? 'text-rose-700'
                            : plant.status === 'warning'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {plant.faultReason}
                      </span>
                    ) : (
                      <span className="text-[#716B7A] font-bold">-</span>
                    )}
                  </td>

                  {/* Column 5: Added Date */}
                  <td className="py-4 px-4 text-xs font-medium text-[#716B7A] align-middle whitespace-nowrap">
                    {plant.addedDate || '-'}
                  </td>

                  {/* Column 6: Plant Actions */}
                  <td className="py-4 pr-6 pl-4 text-right align-middle whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEditModal(plant)}
                      disabled={removingId !== null || saving}
                      className="mr-2 px-3 py-1 text-xs font-semibold rounded-full border border-[#7560AD] text-[#7560AD] hover:bg-[#E8E1F4] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleRemove(plant.id)}
                      disabled={removingId !== null || saving}
                      className="px-3 py-1 text-xs font-semibold rounded-full border border-[#D5DDCB] text-[#716B7A] hover:border-red-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      {removingId === plant.id ? 'Removing...' : 'Remove'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredPlants.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-3 border-t border-[#D5DDCB] bg-[#E8E1F4]/25">
            <p className="text-xs font-medium text-[#716B7A]">
              Showing <span className="font-bold text-[#494354]">{pageStart + 1}–{pageStart + pagePlants.length}</span> of{' '}
              <span className="font-bold text-[#494354]">{filteredPlants.length}</span> plants
            </p>

            {totalPages > 1 && (
              <nav aria-label="Plants pages" className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  aria-label="Previous page"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D5DDCB] bg-white text-[#494354] hover:border-[#7560AD] hover:text-[#7560AD] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <LuChevronLeft className="h-4 w-4" />
                </button>
                {pageItems(currentPage, totalPages).map((item) =>
                  typeof item === 'number' ? (
                    <button
                      key={item}
                      type="button"
                      onClick={() => goToPage(item)}
                      aria-current={item === currentPage ? 'page' : undefined}
                      className={`h-8 min-w-8 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        item === currentPage
                          ? 'bg-[#7560AD] border-[#7560AD] text-white'
                          : 'bg-white border-[#D5DDCB] text-[#494354] hover:border-[#7560AD] hover:text-[#7560AD]'
                      }`}
                    >
                      {item}
                    </button>
                  ) : (
                    <span key={item} className="px-1 text-xs font-bold text-[#716B7A]">…</span>
                  )
                )}
                <button
                  type="button"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  aria-label="Next page"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D5DDCB] bg-white text-[#494354] hover:border-[#7560AD] hover:text-[#7560AD] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <LuChevronRight className="h-4 w-4" />
                </button>
              </nav>
            )}
          </div>
        )}

        {/* Empty Search State */}
        {filteredPlants.length === 0 && (
          <div className="py-12 text-center text-[#716B7A]">
            <p className="font-bold text-sm text-[#494354]">No matching plants found</p>
            <p className="text-xs mt-1">Try searching with a different name or location</p>
          </div>
        )}
      </div>

      {/* Add Plant Modal Popup */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#FFF9EC] border border-[#D5DDCB] rounded-3xl p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[#D5DDCB]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#7560AD] text-white">
                  <LuPlus className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-lg text-[#494354]">{editingId !== null ? 'Edit Plant' : 'Add New Plant'}</h2>
                  <p className="text-xs text-[#716B7A]">{editingId !== null ? 'Update plant details' : 'Register a new plant installation'}</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                disabled={saving}
                className="p-1.5 rounded-lg text-[#716B7A] hover:bg-[#DDD3EE] hover:text-[#494354] transition-colors cursor-pointer"
              >
                <LuX className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleAddSubmit} className="space-y-4 mt-5">
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[#494354] block mb-1">Plant Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Type your plant name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#D5DDCB] rounded-xl text-[#494354] placeholder-[#716B7A] focus:outline-none focus:border-[#7560AD]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#494354] block mb-1">Code / ID</label>
                  <input
                    type="text"
                    placeholder="Type your plant ID"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#D5DDCB] rounded-xl text-[#494354] placeholder-[#716B7A] focus:outline-none focus:border-[#7560AD]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#494354] block mb-1">Topic</label>
                <input
                  type="text"
                  placeholder="Enter Publisher topic for this plant"
                  value={formData.mqttTopic}
                  onChange={(e) => setFormData({ ...formData, mqttTopic: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#D5DDCB] rounded-xl text-[#494354] placeholder-[#716B7A] focus:outline-none focus:border-[#7560AD]"
                />

              </div>

              <div>
                <label className="text-xs font-bold text-[#494354] block mb-1">VNC IP</label>
                <input
                  type="text"
                  placeholder="HMI VNC IP, e.g. 192.168.1.50"
                  value={formData.vncIp}
                  onChange={(e) => setFormData({ ...formData, vncIp: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#D5DDCB] rounded-xl text-[#494354] placeholder-[#716B7A] focus:outline-none focus:border-[#7560AD]"
                />
              </div>

              <LocationPicker
                location={formData.location}
                coords={formData.coords}
                onChange={(location, coords) => setFormData((prev) => ({ ...prev, location, coords }))}
              />

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#D5DDCB] mt-5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                  className="px-4 py-2 text-xs font-bold text-[#716B7A] hover:bg-[#DDD3EE] rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#7560AD] hover:bg-[#645094] text-white text-xs font-bold rounded-xl shadow-md shadow-[#7560AD]/25 transition-all cursor-pointer"
                >
                  {saving ? 'Saving...' : editingId !== null ? 'Save Changes' : 'Add Plant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AllPlants;

