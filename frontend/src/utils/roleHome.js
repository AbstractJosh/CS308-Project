// Where each role starts after logging in, and where the header's staff link goes (SCRUM-150).
// Owner: Neslihan.

const ROLE_HOMES = {
  CUSTOMER: '/',
  PRODUCT_MANAGER: '/admin/deliveries',
  SALES_MANAGER: '/admin/pricing',
  SUPPORT_AGENT: '/support',
};

// The home page of a role. An unknown role (or no role) gets the shop home page.
export function homeFor(role) {
  return ROLE_HOMES[role] || '/';
}

// Shopping pages only make sense for customers. Staff cannot buy, so they skip these.
const SHOPPING_PAGE = /^\/(cart|checkout)(?=$|[/?#])/;

// Where to go right after login.
// redirect is the ?redirect value, already checked by safeRedirect ('/' when there was none).
// - No redirect: go to the role's home page.
// - Staff with a shopping page as redirect: go to the role's home page instead.
// - Otherwise: keep the redirect, so the user comes back to the page they wanted.
export function pageAfterLogin(role, redirect) {
  if (redirect === '/') return homeFor(role);
  if (role !== 'CUSTOMER' && SHOPPING_PAGE.test(redirect)) return homeFor(role);
  return redirect;
}
