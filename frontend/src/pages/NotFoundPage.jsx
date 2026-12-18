import ErrorPage from '../components/ErrorPage.jsx';

// Any address without a route. Owner: Sidar. Uses the shared error layout since SCRUM-165.
export default function NotFoundPage() {
  return <ErrorPage code="404" title="Page not found" text="The page you are looking for does not exist." />;
}
