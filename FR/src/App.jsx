import { useCallback, useEffect, useState } from 'react'
import Navbar from './components/Navbar'
import Dashboard from './pages/Dashboard'
import AllPlants from './pages/AllPlants'
import LoginPage from './pages/LoginPage'
import UsersPage from './pages/UsersPage'
import { getPlants, createPlant, editPlant, deletePlant } from '../src/api/Plants'
import { useLivePlants } from './hooks/useLivePlants'
import { closeSocket } from './hooks/useLiveTelemetry'
import { login, getSession, clearSession, onSignedOut } from './api/auth'

function AppShell({ user, role, onLogout }) {
  const [currentView, setCurrentView] = useState(() => {
  const savedPage = sessionStorage.getItem('zenox-current-page');
  const validPages = ['dashboard', 'plants', 'users'];

  return validPages.includes(savedPage) ? savedPage : 'dashboard';
});
  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);

  // Plants with live MQTT status (online / warning / fault / offline), shared by all pages
  const livePlants = useLivePlants(plants);

  // Plants per status, for the status chips in the navbar.
  const statusCounts = {
    total: livePlants.length,
    online: livePlants.filter((plant) => plant.status === 'online').length,
    fault: livePlants.filter((plant) => plant.status === 'fault').length,
    warning: livePlants.filter((plant) => plant.status === 'warning').length,
    offline: livePlants.filter((plant) => plant.status === 'offline').length,
  };

  // Which plants the Dashboard map shows: 'ALL' | 'FAULT' | 'WARNING' | 'OFFLINE'.
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Navbar chip clicked: open the Dashboard with that filter. Clicking the selected chip again shows all.
  const handleStatusChipClick = (filter) => {
    setCurrentView('dashboard');
    setStatusFilter((current) => (current === filter ? 'ALL' : filter));
  };

  useEffect(() => {
  sessionStorage.setItem('zenox-current-page', currentView);
}, [currentView]);

  useEffect(() => {
    let active = true;

    getPlants()
      .then((savedPlants) => {
        if (active) setPlants(savedPlants);
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [loadAttempt]);

  const handleAddPlant = async (newPlant) => {
    const savedPlant = await createPlant(newPlant);
    setPlants((prev) => [savedPlant, ...prev]);
  };

  const handleRemovePlant = async (id) => {
    await deletePlant(id);
    setPlants((prev) => prev.filter((plant) => plant.id !== id));
  };

  const handleEditPlant = async (id, updatedPlant) => {
    const savedPlant = await editPlant(id, updatedPlant);
    setPlants((prev) => prev.map((plant) => plant.id === id ? savedPlant : plant));
  };

  return (
    // Exactly one screen tall. The top bar floats over the page (transparent + blur), so pages
    // leave ~5rem at the top for it; pages scroll inside <main> if they need to.
    <div className="relative h-screen overflow-hidden">
      {/* Top navigation bar */}
      <Navbar
        activeItem={currentView}
        setActiveItem={setCurrentView}
        statusCounts={statusCounts}
        statusFilter={currentView === 'dashboard' ? statusFilter : null}
        onStatusChipClick={handleStatusChipClick}
        onDark={currentView === 'dashboard' && !loading && !loadError}
        user={user}
        onLogout={onLogout}
      />

      {/* Main Content Area */}
      <main className="h-full min-w-0 overflow-hidden">
        {loading ? (
          <p className="p-8 pt-20" role="status">Loading plants...</p>
        ) : loadError ? (
          <div className="p-8 pt-20">
            <p role="alert" className="text-red-600">{loadError}</p>
            <button onClick={() => { setLoading(true); setLoadError(''); setLoadAttempt((attempt) => attempt + 1); }} className="mt-3 text-[#7560AD] underline cursor-pointer">Retry</button>
          </div>
        ) : (
          <>
        {/* The Dashboard is always mounted and only hidden on other pages, so coming back
            (e.g. by a navbar status chip) doesn't rebuild the map; it just zooms to the plants. */}
        <div className={currentView === 'dashboard' ? 'h-full' : 'hidden'}>
          <Dashboard
            plants={livePlants}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            visible={currentView === 'dashboard'}
          />
        </div>
        {currentView === 'plants' && <AllPlants plants={livePlants}onAddPlant={handleAddPlant} onRemovePlant={handleRemovePlant} onEditPlant={handleEditPlant} />}
        {currentView === 'users' && <UsersPage role={role} />}
          </>
        )}
      </main>
    </div>
  );
}


// Sign-in gate. The backend checks the username/password (BC/src/routes/auth.js)
// and gives a token; without a valid token the app shows the login page.
function App() {
  // { username, role } of the signed-in account, or null
  const [account, setAccount] = useState(() => {
    const session = getSession();
    return session ? { username: session.username, role: session.role } : null;
  });

  const handleLogout = useCallback(() => {
    clearSession();
    closeSocket();
    sessionStorage.removeItem('zenox-current-page');
    setAccount(null);
  }, []);

  // If the server rejects the token later (expired, admin removed), sign out.
  useEffect(() => onSignedOut(handleLogout), [handleLogout]);

  // Throws with the server's message (e.g. "Invalid username or password.") so LoginPage can show it.
  const handleLogin = async (credentials) => {
    const session = await login(credentials);
    setAccount({ username: session.username, role: session.role });
  };

  if (!account) return <LoginPage onLogin={handleLogin} />;
  return <AppShell user={account.username} role={account.role} onLogout={handleLogout} />;
}

export default App;
