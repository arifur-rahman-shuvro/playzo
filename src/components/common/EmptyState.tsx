import type { ReactNode } from 'react';
import { assetUrl } from '@/utils/asset';

interface Props {
  title: string;
  description: string;
  /** Show the illustration (used for the empty library). */
  illustration?: boolean;
  action?: ReactNode;
  /** Heading level: use 1 when the empty state is the whole page (404 / not found). */
  level?: 1 | 2;
}

export function EmptyState({ title, description, illustration = false, action, level = 2 }: Props) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center sm:py-16" role="status">
      {illustration && (
        <img
          src={assetUrl('assets/placeholders/empty-library.webp')}
          alt=""
          width={500}
          height={350}
          loading="lazy"
          className="mb-8 h-auto w-full max-w-[420px] rounded-2xl"
        />
      )}
      <Heading className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</Heading>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted sm:text-base">{description}</p>
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
