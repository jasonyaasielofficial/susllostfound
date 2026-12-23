import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider, ToastProvider } from './context.jsx';
import { configured } from './lib/supabase.js';
import './index.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {configured ? (
      <BrowserRouter>
        <ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider>
      </BrowserRouter>
    ) : (
      <main className="wrap py-20">
        <h1 className="text-2xl font-bold">Setup needed</h1>
        <p className="mt-2">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in <code>.env</code> (see README), then restart.</p>
      </main>
    )}
  </React.StrictMode>,
);
