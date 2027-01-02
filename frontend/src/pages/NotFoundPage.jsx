import ErrorPage from '../components/ErrorPage.jsx';

// Any address without a route. Owner: Sidar. Uses the shared error layout since SCRUM-165.
export default function NotFoundPage() {
  return (
    <ErrorPage
      code="404"
      title="This page got lost in the grinder."
      text="The link may be old, or the product is no longer sold."
    />
  );
}
