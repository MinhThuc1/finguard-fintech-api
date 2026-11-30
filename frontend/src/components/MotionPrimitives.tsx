import { motion, type HTMLMotionProps } from 'motion/react';
import type { ReactNode } from 'react';

export const FG_EASE = [0.22, 1, 0.36, 1] as const;

export const FG_SPRING = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.75,
} as const;

export const pageVariants = {
  initial: { opacity: 0, y: 12 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.32,
      ease: FG_EASE,
      staggerChildren: 0.055,
    },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.16, ease: FG_EASE },
  },
};

export const itemVariants = {
  initial: { opacity: 0, y: 12 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.34, ease: FG_EASE },
  },
};

export function MotionPage({
  children,
  className = '',
  ...rest
}: HTMLMotionProps<'div'> & { children: ReactNode }) {
  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function MotionItem({
  children,
  className = '',
  ...rest
}: HTMLMotionProps<'div'> & { children: ReactNode }) {
  return (
    <motion.div variants={itemVariants} className={className} {...rest}>
      {children}
    </motion.div>
  );
}
