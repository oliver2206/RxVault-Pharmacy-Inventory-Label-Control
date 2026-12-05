import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { PharmacyDashboard } from './components/PharmacyDashboard.tsx';

function RootViewport() {
  const { firebaseUser, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
        <p className="text-xs font-medium">Verifying dispensary session...</p>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <AuthScreen />;
  }

  return <PharmacyDashboard />;
}

export default function App() {
  return (
    <AuthProvider>
      <RootViewport />
    </AuthProvider>
  );
}
