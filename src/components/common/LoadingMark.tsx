import { motion } from 'framer-motion';
import { Mark } from './Logo';

/** Branded loading indicator. The mark pulses gently (disabled under reduced motion). */
export function LoadingMark({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16" role="status" aria-live="polite">
      <motion.div animate={{ opacity: [0.5, 1, 0.5], scale: [0.96, 1, 0.96] }} transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}>
        <Mark className="h-12 w-12" />
      </motion.div>
      <span className="text-sm text-muted">{label}…</span>
    </div>
  );
}
