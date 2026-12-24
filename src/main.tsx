import React from 'react';
import ReactDOM from 'react-dom/client';
import DemoApp from './App';
import LiveApp from './LiveApp';
import './styles.css';
import './tasarim.css';
import { initializeTheme } from './ThemeSwitch';
import './live.css';
import './studio.css';
import './theme.css';
import './workspace.css';

initializeTheme();

const App = new URLSearchParams(window.location.search).get('demo') === '1' ? DemoApp : LiveApp;
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>
);
