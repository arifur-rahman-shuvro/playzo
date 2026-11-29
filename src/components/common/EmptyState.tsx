import type { ReactNode } from 'react';
import { assetUrl } from '@/utils/asset';

interface Props {
  title: string;
  description: string;
  /** Show the illustration (used for the empty library). */
  illustration?: boolean;
  action?: ReactNode;
}

export function EmptyState({ title, description, illustration = false, action }: Props) {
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
      <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted sm:text-base">{description}</p>
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
