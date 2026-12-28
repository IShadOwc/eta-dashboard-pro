import si from 'systeminformation';

const MAX_HISTORY = 360; // 1 godzina przy zbieraniu co 10 sekund
let statsHistory = [];

export const collectStats = async () => {
  try {
    const [cpuLoad, mem, netStats] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.networkStats()
    ]);

    const timestamp = new Date().toISOString();
    
    // CPU: avg load of all cores
    const cpu = Math.round(cpuLoad.currentLoad);
    
    // RAM: used percentage
    const ram = Math.round((mem.active / mem.total) * 100);
    
    // Network rx/tx in KB/s
    let rx = 0;
    let tx = 0;
    if (netStats && netStats.length > 0) {
      // Sumujemy z głównych interfejsów
      netStats.forEach(net => {
        rx += (net.rx_sec || 0);
        tx += (net.tx_sec || 0);
      });
    }
    // Konwersja na MB/s (do zaokrąglenia)
    rx = Math.round((rx / 1024 / 1024) * 100) / 100; 
    tx = Math.round((tx / 1024 / 1024) * 100) / 100;

    const stat = {
      time: timestamp.substring(11, 19), // HH:mm:ss
      cpu,
      ram,
      rx,
      tx
    };

    statsHistory.push(stat);

    if (statsHistory.length > MAX_HISTORY) {
      statsHistory.shift();
    }
  } catch (error) {
    console.error('Błąd zbierania statystyk:', error);
  }
};

export const getStatsHistory = () => {
  return statsHistory;
};

// Funkcja uruchamiająca interwał
export const startStatsCollector = () => {
  // Wykonaj pierwsze pobranie od razu
  collectStats();
  
  // Zbieraj co 10 sekund
  setInterval(collectStats, 10000);
};
