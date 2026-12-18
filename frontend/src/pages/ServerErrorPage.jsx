import ErrorPage from '../components/ErrorPage.jsx';

// SCRUM-165: shown instead of a page when the server fails (ProtectedRoute). Owner: Ulukan.
export default function ServerErrorPage({ text, onRetry }) {
  return (
    <ErrorPage code="500" title="Something went wrong" text={text}>
      <button type="button" className="btn btn-primary" onClick={onRetry}>
        Try again
      </button>
    </ErrorPage>
  );
}
