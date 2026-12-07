import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initCapacitorChrome } from './mobile/capacitorBridge.ts';

void initCapacitorChrome();

createRoot(document.getElementById('root')!).render(<App />);
