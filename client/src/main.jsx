import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { registerPWA } from './services/pwaRegister.js';
import { startVersionPoller } from './services/versionPoller.js';
import './styles/global.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// 生产环境 load 后注册 SW；版本轮询双通道之一
window.addEventListener('load', () => {
  registerPWA();
  startVersionPoller();
});
