import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import './styles/base.css';
import './styles/controls.css';
import './styles/start.css';
import './styles/studio.css';

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
