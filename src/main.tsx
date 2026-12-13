import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';

const isAndroidApkHost =
  typeof window !== 'undefined' && window.location.hostname === 'appassets.androidplatform.net';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (isAndroidApkHost) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
      .catch(() => {});
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    if (hadController) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    }
    registerSW({
      immediate: true,
      onOfflineReady() {
        window.dispatchEvent(new CustomEvent('lingoclub:sw-offline-ready'));
      },
      onNeedRefresh() {
        window.dispatchEvent(new CustomEvent('lingoclub:sw-needs-refresh'));
      },
    });
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

