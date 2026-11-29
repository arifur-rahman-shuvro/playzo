import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/common/EmptyState';

export function NotFoundPage() {
  return (
    <div className="container-page">
      <EmptyState
        level={1}
        title="Page not found"
        description="That page does not exist or has moved."
        action={
          <>
            <Link to="/" className="btn btn-primary">
              Go home
            </Link>
            <Link to="/games" className="btn btn-secondary">
              Browse games
            </Link>
          </>
        }
      />
    </div>
  );
}
