import { useEffect, useState } from 'react';
import { LuUserPlus, LuTrash2, LuX } from 'react-icons/lu';
import { ROLES, getUsers, createUser, deleteUser } from '../api/users';

// Badge text and colours for each role.
const ROLE_BADGES = {
  [ROLES.SUPER_ADMIN]: { label: 'Super Admin', className: 'bg-brand-purple/15 text-brand-purple' },
  [ROLES.ADMIN]: { label: 'Admin', className: 'bg-brand-sky/15 text-brand-navy' },
  [ROLES.USER]: { label: 'User', className: 'bg-slate-200 text-slate-600' },
};

const EMPTY_FORM = { username: '', password: '', role: ROLES.USER };

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Popup form for adding a user (super admins only).
function AddUserModal({ onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const updateField = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const saved = await createUser({ ...form, username: form.username.trim() });
      onSaved(saved);
    } catch (saveError) {
      setError(saveError.message);
      setSaving(false);
    }
  };

  const inputClass =
    'mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink-body outline-none focus:border-brand-purple focus:ring-4 focus:ring-brand-purple/15';

  return (
    <div className="fixed inset-0 z-1200 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-card p-6 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink-body">Add User</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-black/5 cursor-pointer">
            <LuX className="size-4" />
          </button>
        </div>

        <label className="block text-xs font-bold text-ink-soft">
          Username
          <input
            className={inputClass}
            value={form.username}
            onChange={updateField('username')}
            placeholder="e.g. operator1"
            autoComplete="off"
            autoFocus
          />
        </label>

        <label className="block text-xs font-bold text-ink-soft">
          Password
          <input
            className={inputClass}
            type="password"
            value={form.password}
            onChange={updateField('password')}
            placeholder="At least 8 characters"
            autoComplete="new-password"
          />
        </label>

        <label className="block text-xs font-bold text-ink-soft">
          Role
          <select className={inputClass} value={form.role} onChange={updateField('role')}>
            <option value={ROLES.USER}>User</option>
            <option value={ROLES.ADMIN}>Admin</option>
          </select>
        </label>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-bold text-ink-soft hover:bg-black/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-brand-purple px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-brand-purple-dark disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving…' : 'Add User'}
          </button>
        </div>
      </form>
    </div>
  );
}

// Users page. Everyone signed in can see the list; only super admins can add or remove users.
// The hidden super admin is never sent by the backend, so it can't appear here.
const UsersPage = ({ role }) => {
  const isSuperAdmin = role === ROLES.SUPER_ADMIN;
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);

  useEffect(() => {
    getUsers()
      .then(setUsers)
      .catch((loadError) => setError(loadError.message))
      .finally(() => setLoading(false));
  }, []);

  // New users go just after the super admin row(s), matching the server's newest-first order.
  const handleSaved = (saved) => {
    setUsers((current) => {
      const superAdmins = current.filter((user) => user.role === ROLES.SUPER_ADMIN);
      const others = current.filter((user) => user.role !== ROLES.SUPER_ADMIN);
      return [...superAdmins, saved, ...others];
    });
    setShowAddModal(false);
  };

  const handleDelete = async (user) => {
    if (!window.confirm(`Remove user "${user.username}"?`)) return;
    try {
      await deleteUser(user.id);
      setUsers((current) => current.filter((item) => item.id !== user.id));
    } catch (deleteError) {
      setError(deleteError.message);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-page p-8 pt-20 text-ink-body">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Users</h1>
          <p className="mt-1 text-sm text-ink-soft">People who can sign in to Zenox.</p>
        </div>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 rounded-xl bg-brand-purple px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-brand-purple-dark cursor-pointer"
          >
            <LuUserPlus className="size-4" />
            Add User
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">
          {error}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-ink-soft">
              <th className="px-6 py-3.5">Username</th>
              <th className="px-4 py-3.5">Role</th>
              <th className="px-4 py-3.5">Added</th>
              {isSuperAdmin && <th className="px-6 py-3.5 text-right">Action</th>}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={4} className="px-6 py-8 text-center text-sm text-ink-soft">Loading users…</td>
              </tr>
            )}
            {!loading && users.length === 0 && (
              <tr>
                <td colSpan={4} className="px-6 py-8 text-center text-sm text-ink-soft">No users yet.</td>
              </tr>
            )}
            {users.map((user) => {
              const badge = ROLE_BADGES[user.role] ?? ROLE_BADGES[ROLES.USER];
              return (
                <tr key={user.id ?? `super-${user.username}`} className="border-b border-line/60 last:border-0">
                  <td className="px-6 py-3.5 text-sm font-semibold">{user.username}</td>
                  <td className="px-4 py-3.5">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${badge.className}`}>{badge.label}</span>
                  </td>
                  <td className="px-4 py-3.5 text-sm text-ink-soft">{formatDate(user.createdAt)}</td>
                  {isSuperAdmin && (
                    <td className="px-6 py-3.5 text-right">
                      {/* Super admins come from .env and can't be removed here */}
                      {user.role !== ROLES.SUPER_ADMIN && (
                        <button
                          type="button"
                          onClick={() => handleDelete(user)}
                          aria-label={`Remove ${user.username}`}
                          className="rounded-lg p-2 text-ink-soft hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        >
                          <LuTrash2 className="size-4" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showAddModal && <AddUserModal onClose={() => setShowAddModal(false)} onSaved={handleSaved} />}
    </div>
  );
};

export default UsersPage;
