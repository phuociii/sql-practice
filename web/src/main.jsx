import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/languages/definitions/sql/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';

import Home from './pages/Home.jsx';
import Workspace from './pages/Workspace.jsx';
import AdminList from './pages/AdminList.jsx';
import AdminEdit from './pages/AdminEdit.jsx';
import { ThemeProvider } from './theme.jsx';
import { ToastProvider } from './components/Toast.jsx';
import './styles.css';

// Dùng Monaco đã cài trong node_modules (chạy được khi không có mạng).
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/sets/:id" element={<Workspace />} />
            <Route path="/admin" element={<AdminList />} />
            <Route path="/admin/:id" element={<AdminEdit />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
