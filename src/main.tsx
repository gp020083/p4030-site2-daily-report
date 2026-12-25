import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isGasHosted } from './utils/gasApi';
import './index.css';

// Redirect legacy ?pile=AP185 bookmarks directly to the interactive pile map
if (typeof window !== 'undefined' && !isGasHosted()) {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('pile')) {
      window.location.replace(`./pile-map.html${window.location.search}`);
    }
  } catch {
    // ignore restricted location access
  }
}

if (
  typeof window !== 'undefined' &&
  !isGasHosted() &&
  window.location.protocol === 'https:' &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ignore service worker registration errors
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
