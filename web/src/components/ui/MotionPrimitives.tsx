import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { SPRING_DISCLOSURE } from '../../lib/motion';

export function CollapsiblePanel(props: {
  readonly open: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {props.open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={SPRING_DISCLOSURE}
          className={`overflow-hidden ${props.className ?? ''}`}
        >
          {props.children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
