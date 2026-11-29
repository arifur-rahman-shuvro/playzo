import { Link } from 'react-router-dom';
import { Logo } from '@/components/common/Logo';

export function Footer() {
  return (
    <footer className="border-t border-line" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="container-page flex flex-col items-start justify-between gap-4 py-8 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2">
          <Logo className="h-6" />
          <p className="text-sm text-muted">Open. Play. Enjoy.</p>
        </div>
        <div className="flex flex-col gap-1 text-sm text-muted sm:items-end">
          <Link to="/games" className="hover:text-fg">
            Browse games
          </Link>
          <p>Free. No sign-up. Nothing you play is saved.</p>
        </div>
      </div>
    </footer>
  );
}
