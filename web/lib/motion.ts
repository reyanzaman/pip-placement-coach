import type { Transition } from "motion/react";

export const spring: Transition = { type: "spring", bounce: 0, duration: 0.4 };
// Sheets: damping .8 / response .3 expressed as a visual-duration spring.
export const sheet: Transition = { type: "spring", bounce: 0.2, visualDuration: 0.3 };
export const press = { whileTap: { scale: 0.97 }, transition: { duration: 0.1 } } as const;
export const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: spring,
} as const;
export const stagger = (i: number, step = 0.04) => ({ ...spring, delay: Math.min(i * step, 0.6) });
