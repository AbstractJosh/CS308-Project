import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import NoAccess from '../../components/NoAccess.jsx';
import NotFoundPage from '../NotFoundPage.jsx';
import { isAdminPage, menuItem } from './adminMenu.js';
import './AdminLayout.css';

// Frame of every /admin page (handbook 9.6). Owner: Neslihan (SCRUM-56).
// RoleRoute already let only managers in. SCRUM-135: the links to the pages are in the top bar
// now (Header, staffMenu), so this only checks the page and shows it.
export default function AdminLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const section = pathname.split('/')[2] || '';

  // A manager opening the other manager's page (a product manager on /admin/pricing).
  let page = <Outlet />;
  if (section && !menuItem(user.role, section)) {
    page = isAdminPage(section) ? <NoAccess /> : <NotFoundPage />;
  }

  return (
    <section className="container section admin-layout">
      <div className="admin-content">{page}</div>
    </section>
  );
}
