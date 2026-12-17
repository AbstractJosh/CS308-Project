import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { onLoginExpired, tokenStore } from '../api/client.js';
import { authApi } from '../api/endpoints.js';

// Who is logged in, for the whole site (handbook 9.7).
// Usage: const { user, loading, sessionError, retry, login, register, logout } = useAuth();
// login(email, password) and register(form) throw the API error (message, status, details),
// so a form can catch it and show it. Without an AuthProvider everyone is simply a guest.
const AuthContext = createContext({
  user: null,
  loading: false,
  sessionError: null,
  retry: () => {},
  login: async () => {},
  register: async () => {},
  logout: () => {},
});

// SCRUM-166: opens /login?reason=expired&redirect=<the page> once, after a token was refused.
// Rendered after the pages, so this address wins over the redirect of a ProtectedRoute.
function ExpiredRedirect({ onDone }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  useEffect(() => {
    // Already logging in or registering: stay, so the ?redirect of that page is not lost.
    if (pathname !== '/login' && pathname !== '/register') {
      navigate(`/login?reason=expired&redirect=${encodeURIComponent(`${pathname}${search}`)}`, { replace: true });
    }
    onDone();
  }, []);

  return null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // Only a saved token needs checking; without one we already know this is a guest.
  const [loading, setLoading] = useState(() => Boolean(tokenStore.get()));
  // Why the saved token could not be checked when the server is down (SCRUM-141).
  // ProtectedRoute shows it with Try again instead of sending the user to login.
  const [sessionError, setSessionError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  // True for a moment after the server refused the token, until ExpiredRedirect has opened login.
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    onLoginExpired(() => {
      endSession();
      setExpired(true);
    });
    return () => onLoginExpired(null);
  }, []);

  useEffect(() => {
    const token = tokenStore.get();
    if (!token) return;

    // The user can log in or out while this runs; then the answer is about an old token.
    const stillCurrent = () => tokenStore.get() === token;

    authApi
      .me()
      .then(({ user: savedUser }) => {
        if (stillCurrent()) setUser(savedUser);
      })
      .catch((err) => {
        if (!stillCurrent()) return;
        // Forget the token when its user was deleted, not when the server is down. A refused
        // token (401) is already gone here: onLoginExpired above cleared it.
        if (err.status === 404) tokenStore.clear();
        else setSessionError(err.message);
      })
      .finally(() => setLoading(false));
  }, [attempt]);

  function startSession({ user: loggedInUser, token }) {
    tokenStore.set(token);
    setSessionError(null);
    setUser(loggedInUser);
  }

  function endSession() {
    tokenStore.clear();
    setSessionError(null);
    setUser(null);
  }

  const value = {
    user,
    loading,
    sessionError,
    retry: () => {
      setSessionError(null);
      setLoading(true);
      setAttempt((count) => count + 1);
    },
    login: async (email, password) => startSession(await authApi.login({ email, password })),
    register: async (form) => startSession(await authApi.register(form)),
    logout: endSession,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
      {expired && <ExpiredRedirect onDone={() => setExpired(false)} />}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
