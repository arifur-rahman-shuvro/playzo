import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useTheme } from '@/app/providers/AppProviders';
import { Logo } from '@/components/common/Logo';
import { CloseIcon, MenuIcon, MoonIcon, SunIcon } from '@/components/ui/Icons';

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/games', label: 'Games', end: false },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${isActive ? 'text-fg' : 'text-muted hover:text-fg'}`;

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const next = theme === 'light' ? 'dark' : 'light';

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="container-page flex h-16 items-center justify-between">
        <Link to="/" aria-label="PLAYZO home" className="flex items-center">
          <Logo className="h-7" />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={linkClass}>
              {l.label}
            </NavLink>
          ))}
          <button type="button" onClick={toggle} className="btn btn-ghost ml-2 !min-h-[40px] !px-3" aria-label={`Switch to ${next} theme`}>
            {theme === 'light' ? <MoonIcon /> : <SunIcon />}
          </button>
        </nav>

        <div className="flex items-center gap-1 sm:hidden">
          <button type="button" onClick={toggle} className="btn btn-ghost !px-3" aria-label={`Switch to ${next} theme`}>
            {theme === 'light' ? <MoonIcon /> : <SunIcon />}
          </button>
          <button
            type="button"
            className="btn btn-ghost !px-3"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="container-page flex flex-col gap-1 pb-4 sm:hidden">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={linkClass} onClick={() => setOpen(false)}>
              {l.label}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
