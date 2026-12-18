import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { LoadingState } from "./components/common/CommonUI";
import { AppLayout } from "./components/layout/AppLayout";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { ToastProvider } from "./contexts/ToastContext";
import { AIAssistant } from "./pages/AIAssistant";
import { Appointments } from "./pages/Appointments";
import { Dashboard } from "./pages/Dashboard";
import { Documents } from "./pages/Documents";
import { EmergencyCard } from "./pages/EmergencyCard";
import { FamilyProfiles } from "./pages/FamilyProfiles";
import { HealthTimeline } from "./pages/HealthTimeline";
import { Login } from "./pages/Login";
import { Medications } from "./pages/Medications";
import { Notifications } from "./pages/Notifications";
import { Register } from "./pages/Register";
import { Settings } from "./pages/Settings";
import { VoiceAssistant } from "./pages/VoiceAssistant";

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ padding: 40 }}>
        <LoadingState label="Restoring MediMemory session..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ padding: 40 }}>
        <LoadingState label="Checking session..." />
      </div>
    );
  }
  if (user) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/login"
              element={
                <PublicOnlyRoute>
                  <Login />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/register"
              element={
                <PublicOnlyRoute>
                  <Register />
                </PublicOnlyRoute>
              }
            />
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/documents" element={<Documents />} />
              <Route path="/ai-assistant" element={<AIAssistant />} />
              <Route path="/voice-assistant" element={<VoiceAssistant />} />
              <Route path="/medications" element={<Medications />} />
              <Route path="/appointments" element={<Appointments />} />
              <Route path="/family" element={<FamilyProfiles />} />
              <Route path="/timeline" element={<HealthTimeline />} />
              <Route path="/emergency-card" element={<EmergencyCard />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
};

export default App;
