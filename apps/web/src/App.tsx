import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { KioskPage } from './pages/KioskPage';
import { OperatorPage } from './pages/OperatorPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/kiosk" element={<KioskPage />} />
        <Route path="/operator" element={<OperatorPage />} />
        <Route path="*" element={<Navigate to="/operator" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
