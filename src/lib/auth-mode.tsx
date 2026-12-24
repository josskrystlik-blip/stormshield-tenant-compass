import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, logOut, signInWithGoogle } from "./firebase.ts";
import { getDemoState, resetDemoState } from "./demo-store.ts";
import type { ConsoleUser } from "./console-types.ts";

export type AuthMode = "loading" | "firebase" | "demo" | "signed_out";

interface AuthModeContextValue {
  mode: AuthMode;
  user: ConsoleUser | null;
  signInGoogle: () => Promise<void>;
  enterDemo: () => void;
  exit: () => Promise<void>;
  resetDemo: () => void;
}

const AuthModeContext = createContext<AuthModeContextValue | null>(null);

let _activeMode: AuthMode = "loading";
export function getActiveAuthMode(): AuthMode {
  return _activeMode;
}

export function AuthModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AuthMode>("loading");
  const [user, setUser] = useState<ConsoleUser | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        const nextUser: ConsoleUser = {
          uid: fbUser.uid,
          email: fbUser.email ?? `${fbUser.uid}@unknown.local`,
          displayName: fbUser.displayName ?? null,
        };
        _activeMode = "firebase";
        setMode("firebase");
        setUser(nextUser);
      } else if (_activeMode === "demo") {
        setMode("demo");
        setUser(getDemoState().user);
      } else {
        _activeMode = "signed_out";
        setMode("signed_out");
        setUser(null);
      }
    });
    return () => unsub();
  }, []);

  async function signInGoogle() {
    const cred = await signInWithGoogle();
    const fbUser = cred.user;
    _activeMode = "firebase";
    setMode("firebase");
    setUser({
      uid: fbUser.uid,
      email: fbUser.email ?? `${fbUser.uid}@unknown.local`,
      displayName: fbUser.displayName ?? null,
    });
  }

  function enterDemo() {
    const demo = getDemoState();
    _activeMode = "demo";
    setMode("demo");
    setUser(demo.user);
  }

  async function exit() {
    if (_activeMode === "firebase") {
      await logOut();
    }
    _activeMode = "signed_out";
    setMode("signed_out");
    setUser(null);
  }

  function resetDemo() {
    const demo = resetDemoState();
    setUser(demo.user);
  }

  return (
    <AuthModeContext.Provider value={{ mode, user, signInGoogle, enterDemo, exit, resetDemo }}>
      {children}
    </AuthModeContext.Provider>
  );
}

export function useAuthMode() {
  const ctx = useContext(AuthModeContext);
  if (!ctx) throw new Error("useAuthMode must be used within AuthModeProvider");
  return ctx;
}
