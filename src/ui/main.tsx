import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { init, showToast, errorText } from './state/actions';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

init().catch((error: unknown) => {
  console.error('[abide] init failed', error);
  showToast('danger', errorText(error));
});
