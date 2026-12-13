import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const EXTENSION_SCHEME_RE = /^(chrome|moz|safari|safari-web)-extension:\/\//i;

window.addEventListener(
  'error',
  (event) => {
    const src = event.filename || '';
    const stack = typeof event.error?.stack === 'string' ? event.error.stack : '';
    if (
      EXTENSION_SCHEME_RE.test(src) ||
      (!src && /(?:chrome|moz|safari|safari-web)-extension:\/\//i.test(stack))
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(<App />);
