import { startTransition } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, LogOut, Package } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import './ProfilePage.css';

const ROLE_NAMES = {
  PRODUCT_MANAGER: 'Product manager',
  SALES_MANAGER: 'Sales manager',
  SUPPORT_AGENT: 'Support agent',
};

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  function handleLogout() {
    startTransition(() => {
      navigate('/', { replace: true });
      logout();
    });
    notify('You are logged out');
  }

  return (
    <section className="profile-page">
      <div className="container profile">
        <h1>Hello, {user.name.split(' ')[0]}</h1>

        <div className="profile-layout">
          <div className="card profile-card">
            <h2 className="profile-card-title">Profile</h2>
            <dl className="profile-list">
              {user.role === 'CUSTOMER' && (
                <div>
                  <dt>Customer ID</dt>
                  <dd>{user.id}</dd>
                </div>
              )}
              <div>
                <dt>Name</dt>
                <dd>{user.name}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Home address</dt>
                <dd>{user.homeAddress}</dd>
              </div>
              {user.role === 'CUSTOMER' && (
                <div>
                  <dt>Tax ID</dt>
                  <dd>{user.taxId}</dd>
                </div>
              )}
              {user.role !== 'CUSTOMER' && (
                <div>
                  <dt>Role</dt>
                  <dd>{ROLE_NAMES[user.role] ?? user.role}</dd>
                </div>
              )}
            </dl>
          </div>

          <div className="profile-actions">
            {user.role === 'CUSTOMER' && (
              <Link to="/orders" className="btn btn-secondary">
                <Package size={20} strokeWidth={1.5} aria-hidden="true" />
                Your orders
              </Link>
            )}
            {user.role === 'CUSTOMER' && (
              <Link to="/wishlist" className="btn btn-secondary">
                <Heart size={20} strokeWidth={1.5} aria-hidden="true" />
                Your wishlist
              </Link>
            )}
            <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              <LogOut size={20} strokeWidth={1.5} aria-hidden="true" />
              Log out
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
