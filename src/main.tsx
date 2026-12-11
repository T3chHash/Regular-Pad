import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/theme.css';
import { App } from './App';
import { MobileController } from './components/MobileController';

const isCapacitorNative =
  typeof (window as any).Capacitor !== 'undefined' &&
  typeof (window as any).Capacitor?.isNativePlatform === 'function' &&
  Boolean((window as any).Capacitor.isNativePlatform());

const isMobileRoute =
  isCapacitorNative ||
  window.location.pathname.startsWith('/mobile') ||
  new URLSearchParams(window.location.search).get('mode') === 'mobile';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isMobileRoute ? <MobileController /> : <App />}
  </React.StrictMode>
);
