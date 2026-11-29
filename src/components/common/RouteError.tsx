import { Link, useRouteError } from 'react-router-dom';

/** Router-level error screen: never leave the user on a blank page. */
export function RouteError() {
  const error = useRouteError();
  const message = error instanceof Error ? error.message : 'Something unexpected happened.';
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-bg px-6 text-center text-fg">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 max-w-md text-sm text-muted">{message}</p>
      <div className="mt-6 flex gap-3">
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Reload
        </button>
        <Link to="/" className="btn btn-secondary">
          Go home
        </Link>
      </div>
    </main>
  );
}
