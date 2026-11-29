import { motion, useReducedMotion } from 'framer-motion';
import { Mark } from './Logo';

/** Branded loading indicator: the mark with an orbiting ring. Static under reduced motion. */
export function LoadingMark({ label = 'Loading' }: { label?: string }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16" role="status" aria-live="polite">
      <div className="relative h-16 w-16">
        {!reduce && (
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-2 border-accent/20 border-t-accent"
            animate={{ rotate: 360 }}
            transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
          />
        )}
        <motion.div
          className="absolute inset-0 flex items-center justify-center"
          animate={reduce ? undefined : { opacity: [0.65, 1, 0.65], scale: [0.94, 1, 0.94] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Mark className="h-9 w-9" />
        </motion.div>
      </div>
      <span className="text-sm text-muted">{label}…</span>
    </div>
  );
}
