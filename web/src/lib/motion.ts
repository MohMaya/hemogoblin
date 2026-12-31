import type { Transition } from 'motion/react';

export const SPRING_PILL: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 38,
  mass: 0.7,
};

export const SPRING_DISCLOSURE: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

export const SPRING_TOAST: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.75,
};

export const EASE_CONTENT: Transition = {
  duration: 0.16,
  ease: [0.23, 1, 0.32, 1],
};
