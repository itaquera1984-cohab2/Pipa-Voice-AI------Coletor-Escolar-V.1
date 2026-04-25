import React, { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import SchoolCollector from './components/SchoolCollector';
import Login from './components/Login';

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check current session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin" />
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Iniciando PIPA Voice...</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <Login onLoginSuccess={(user) => setSession({ user })} />;
  }

  const handleSignOut = async () => {
    if (session?.user?.id === 'demo-user') {
      setSession(null);
    } else {
      await supabase.auth.signOut();
      setSession(null);
    }
  };

  return (
    <SchoolCollector authenticatedUser={session.user} onSignOut={handleSignOut} />
  );
}
