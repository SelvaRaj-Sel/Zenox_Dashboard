import { useEffect, useState } from 'react'
import Sidebar from './components/Sidebar'
import Dashboard from './pages/Dashboard'
import AllPlants from './pages/AllPlants'
import { getPlants, createPlant, editPlant, deletePlant } from '../src/api/Plants'
import { useLivePlants } from './hooks/useLivePlants'

function App() {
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
    <div className="min-h-screen bg-[#EDF3E4] text-[#494354] flex overflow-hidden">
      {/* Fixed Slim Icon Sidebar with navigation switching */}
      <Sidebar activeItem={currentView} setActiveItem={setCurrentView} />

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 ml-15 h-screen overflow-hidden">
        {loading ? (
          <p className="p-8" role="status">Loading plants...</p>
        ) : loadError ? (
          <div className="p-8">
            <p role="alert" className="text-red-600">{loadError}</p>
            <button onClick={() => { setLoading(true); setLoadError(''); setLoadAttempt((attempt) => attempt + 1); }} className="mt-3 text-[#7560AD] underline cursor-pointer">Retry</button>
          </div>
        ) : (
          <>
        {currentView === 'dashboard' && <Dashboard plants={livePlants} />}
        {currentView === 'plants' && <AllPlants plants={livePlants}onAddPlant={handleAddPlant} onRemovePlant={handleRemovePlant} onEditPlant={handleEditPlant} />}
        {currentView === 'users' && (
          <div className="p-8">
            <h1 className="text-2xl font-bold text-[#494354]">Users Directory</h1>
            <p className="text-sm text-[#716B7A] mt-1">Manage system operators and administrators.</p>
          </div>
        )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
