import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isGasHosted } from './utils/gasApi';
import './index.css';

export const SW_WAITING_EVENT = 'p4030-sw-waiting';

// Redirect legacy ?pile=AP185 bookmarks directly to the interactive pile map
if (typeof window !== 'undefined' && !isGasHosted()) {
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.get('tab') && params.get('pile')) {
      window.location.replace(`./pile-map.html${window.location.search}`);
    }
  } catch {
    // ignore restricted location access
  }
}

function notifyWaiting(reg: ServiceWorkerRegistration) {
  if (!reg.waiting) return;
  window.dispatchEvent(new CustomEvent(SW_WAITING_EVENT, { detail: reg }));
}

if (
  typeof window !== 'undefined' &&
  !isGasHosted() &&
  window.location.protocol === 'https:' &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        if (reg.waiting) {
          notifyWaiting(reg);
        }
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              notifyWaiting(reg);
            }
          });
        });
      })
      .catch(() => {
        // ignore service worker registration errors
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
