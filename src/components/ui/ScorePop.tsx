import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

/**
 * Animated score number: pops when the value changes and floats a "+N" delta above it.
 * Reduced motion is handled globally by <MotionConfig reducedMotion="user"> (transforms are skipped).
 */
export function ScorePop({ value }: { value: number }) {
  const prev = useRef(value);
  const [delta, setDelta] = useState<{ n: number; id: number } | null>(null);

  useEffect(() => {
    if (value !== prev.current) {
      const n = value - prev.current;
      prev.current = value;
      if (n > 0) {
        setDelta({ n, id: Date.now() });
        const t = window.setTimeout(() => setDelta(null), 700);
        return () => window.clearTimeout(t);
      }
    }
  }, [value]);

  return (
    <span className="relative inline-block font-semibold tabular-nums">
      <motion.span key={value} className="inline-block" initial={{ scale: 1.5, color: 'rgb(var(--accent))' }} animate={{ scale: 1, color: 'rgb(var(--fg))' }} transition={{ type: 'spring', stiffness: 520, damping: 18 }}>
        {value}
      </motion.span>
      <AnimatePresence>
        {delta && (
          <motion.span
            key={delta.id}
            aria-hidden="true"
            className="pointer-events-none absolute -top-4 left-1/2 text-xs font-bold text-success"
            initial={{ opacity: 0, y: 4, x: '-50%' }}
            animate={{ opacity: 1, y: -10, x: '-50%' }}
            exit={{ opacity: 0, y: -18, x: '-50%' }}
            transition={{ duration: 0.4 }}
          >
            +{delta.n}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
