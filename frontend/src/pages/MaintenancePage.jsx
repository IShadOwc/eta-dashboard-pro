import React from 'react';
import { Wrench } from 'lucide-react';

const MaintenancePage = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-900 p-6">
      <div className="max-w-lg w-full text-center">
        <div className="w-24 h-24 bg-orange-100 dark:bg-orange-900/30 text-orange-500 rounded-full flex items-center justify-center mx-auto mb-8 animate-pulse">
          <Wrench size={48} />
        </div>
        <h1 className="text-4xl font-bold text-neutral-900 dark:text-white mb-4">Przerwa Techniczna</h1>
        <p className="text-lg text-neutral-600 dark:text-neutral-400 mb-8">
          System jest obecnie w trybie konserwacji. Wgrywamy nowe aktualizacje lub przeprowadzamy prace serwisowe bazy danych. 
          Prosimy o cierpliwość i powrót za kilka minut.
        </p>
        
        <button 
          onClick={() => window.location.reload()}
          className="px-6 py-3 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-medium rounded-xl transition-colors"
        >
          Sprawdź ponownie
        </button>
      </div>
    </div>
  );
};

export default MaintenancePage;
