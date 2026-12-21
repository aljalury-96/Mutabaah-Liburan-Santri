import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WaliPortal } from './components/WaliPortal';
import { auth } from './lib/firebase';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    document.title = "Pesantren Khairukum · Mutaba'ah Liburan Santri";
  }, []);

  return (
    <ErrorBoundary>
      <WaliPortal user={user} authReady={authReady} />
    </ErrorBoundary>
  );
}
