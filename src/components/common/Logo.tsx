import { useTheme } from '@/app/providers/AppProviders';
import { assetUrl } from '@/utils/asset';

export function Logo({ className = 'h-7' }: { className?: string }) {
  const { theme } = useTheme();
  const file = theme === 'light' ? 'playzo-logo-light.svg' : 'playzo-logo.svg';
  return <img src={assetUrl(`assets/brand/${file}`)} alt="PLAYZO" className={`w-auto ${className}`} draggable={false} />;
}

export function Mark({ className = 'h-10 w-10' }: { className?: string }) {
  return <img src={assetUrl('assets/brand/playzo-mark.svg')} alt="" aria-hidden="true" className={className} draggable={false} />;
}
