import { useAuth } from '../context/AuthContext.jsx';
import ErrorPage from './ErrorPage.jsx';

// Shown when a logged-in user opens a page their role may not use (req 17). Owner: Neslihan (SCRUM-56).
// Uses the shared error layout since SCRUM-165. It is always inside a ProtectedRoute, so after
// logging out that one opens /login?redirect=<this page>.
export default function NoAccess() {
  const { logout } = useAuth();
  return (
    <ErrorPage code="403" title="No access" text="Your account does not have permission to open this page.">
      <button type="button" className="btn btn-primary" onClick={logout}>
        Log in with another account
      </button>
    </ErrorPage>
  );
}
