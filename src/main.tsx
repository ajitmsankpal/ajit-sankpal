import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        const triggerUpdate = () => {
          void registration.update().catch(() => {
            // Offline or restricted preview environment
          });
        };
        triggerUpdate();
        window.setInterval(triggerUpdate, 30 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            triggerUpdate();
          }
        });
      },
    });
  } catch {
    // Service worker registration may be restricted in embedded preview frames
  }
}

createRoot(document.getElementById('root')!).render(<App />);
