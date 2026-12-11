import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/theme.css';
import { App } from './App';
import { MobileController } from './components/MobileController';

const isMobileRoute = window.location.pathname.startsWith('/mobile');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isMobileRoute ? <MobileController /> : <App />}
  </React.StrictMode>
);
