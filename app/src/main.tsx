import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DevPlayer } from './ui/DevPlayer';
import './ui/style.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DevPlayer />
  </StrictMode>,
);
