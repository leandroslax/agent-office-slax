import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles/index.css';
import { Router } from './Router.tsx';

// Hosted office deployment; leave the upstream landing page as the default for other builds.
if (import.meta.env.VITE_OFFICE_DEFAULT === '1' && (!location.hash || location.hash === '#/')) {
  history.replaceState(null, '', '#/office');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router />
  </StrictMode>,
);
