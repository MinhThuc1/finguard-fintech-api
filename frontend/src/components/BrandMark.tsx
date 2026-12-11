import { AnimatePresence, motion, type Transition } from 'motion/react';
import { FG_EASE, FG_SPRING } from './MotionPrimitives';

export type BrandTone = 'brand' | 'gold' | 'burnished' | 'light' | 'dark' | 'current';
export type BrandAnimation = 'interactive' | 'intro' | 'outro' | 'loading' | 'none';
export type BrandLockupLayout = 'horizontal' | 'stacked';

export const RAIL_PATHS = {
  top: 'M 46 36 H 210 Q 222 36 217 47 L 207 64.32 Q 202 74 192 74 H 46 Q 36 74 36 64 V 46 Q 36 36 46 36 Z',
  mid: 'M 46 109 H 170 Q 182 109 177 120 L 167 137.32 Q 162 147 152 147 H 46 Q 36 147 36 137 V 119 Q 36 109 46 109 Z',
  foot: 'M 46 182 H 100 Q 112 182 107 193 L 97 210.32 Q 92 220 82 220 H 46 Q 36 220 36 210 V 192 Q 36 182 46 182 Z',
  returnRail:
    'M 156 182 H 210 Q 220 182 220 192 V 210 Q 220 220 210 220 H 138 Q 126 220 131 209 L 141 191.68 Q 146 182 156 182 Z',
} as const;

const TONE_MARK_CLASS: Record<BrandTone, string> = {
  brand: 'text-accent',
  gold: 'text-[#dfb45f]',
  burnished: 'text-[#8f6414]',
  light: 'text-[#f7f6f2]',
  dark: 'text-[#161513]',
  current: 'text-current',
};

const TONE_WORDMARK_CLASS: Record<BrandTone, string> = {
  brand: 'text-ink',
  gold: 'text-[#f7f6f2]',
  burnished: 'text-[#161513]',
  light: 'text-[#f7f6f2]',
  dark: 'text-[#161513]',
  current: 'text-current',
};

const INTRO_SPRING: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 26,
  mass: 0.72,
};

const OUTRO_EASE: Transition = {
  duration: 0.36,
  ease: [0.4, 0, 1, 1],
};

export interface BrandMarkProps {
  size?: number;
  tone?: BrandTone;
  animation?: BrandAnimation;
  className?: string;
  onAnimationComplete?: () => void;
}

/**
 * FinGuard Atomic Ledger Brand Mark (Rail Glide Motion).
 * Four independent rounded SVG rails supporting intro, outro, loading loop, and hover glide.
 */
export function BrandMark({
  size = 22,
  tone = 'brand',
  animation = 'interactive',
  className = '',
  onAnimationComplete,
}: BrandMarkProps) {
  const toneClass = TONE_MARK_CLASS[tone];

  if (animation === 'none') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        width={size}
        height={size}
        aria-hidden="true"
        className={`shrink-0 overflow-visible ${toneClass} ${className}`}
      >
        <path fill="currentColor" d={RAIL_PATHS.top} />
        <path fill="currentColor" d={RAIL_PATHS.mid} />
        <path fill="currentColor" d={RAIL_PATHS.foot} />
        <path fill="currentColor" d={RAIL_PATHS.returnRail} />
      </svg>
    );
  }

  if (animation === 'intro') {
    return (
      <motion.svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        width={size}
        height={size}
        aria-hidden="true"
        className={`shrink-0 overflow-visible ${toneClass} ${className}`}
      >
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.top}
          initial={{ x: -34, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 34, opacity: 0, transition: { ...OUTRO_EASE, delay: 0.04 } }}
          transition={{ ...INTRO_SPRING, delay: 0.02 }}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.mid}
          initial={{ x: -26, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 26, opacity: 0, transition: { ...OUTRO_EASE, delay: 0.08 } }}
          transition={{ ...INTRO_SPRING, delay: 0.09 }}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.foot}
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 18, opacity: 0, transition: { ...OUTRO_EASE, delay: 0.12 } }}
          transition={{ ...INTRO_SPRING, delay: 0.16 }}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.returnRail}
          initial={{ x: 34, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: -34, opacity: 0, transition: { ...OUTRO_EASE, delay: 0 } }}
          transition={{ ...INTRO_SPRING, delay: 0.22 }}
          onAnimationComplete={onAnimationComplete}
        />
      </motion.svg>
    );
  }

  if (animation === 'outro') {
    return (
      <motion.svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        width={size}
        height={size}
        aria-hidden="true"
        className={`shrink-0 overflow-visible ${toneClass} ${className}`}
      >
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.top}
          initial={{ x: 0, opacity: 1 }}
          animate={{ x: 36, opacity: 0 }}
          transition={{ ...OUTRO_EASE, delay: 0.05 }}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.mid}
          initial={{ x: 0, opacity: 1 }}
          animate={{ x: 28, opacity: 0 }}
          transition={{ ...OUTRO_EASE, delay: 0.1 }}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.foot}
          initial={{ y: 0, opacity: 1 }}
          animate={{ y: 22, opacity: 0 }}
          transition={{ ...OUTRO_EASE, delay: 0.14 }}
          onAnimationComplete={onAnimationComplete}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.returnRail}
          initial={{ x: 0, opacity: 1 }}
          animate={{ x: -36, opacity: 0 }}
          transition={{ ...OUTRO_EASE, delay: 0 }}
        />
      </motion.svg>
    );
  }

  if (animation === 'loading') {
    const loopTransition = (delay: number): Transition => ({
      duration: 1.5,
      repeat: Infinity,
      ease: 'easeInOut',
      delay,
    });

    return (
      <motion.svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        width={size}
        height={size}
        aria-hidden="true"
        className={`shrink-0 overflow-visible ${toneClass} ${className}`}
      >
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.top}
          animate={{ x: [0, 8, 0], opacity: [0.65, 1, 0.65] }}
          transition={loopTransition(0)}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.mid}
          animate={{ x: [0, 5, 0], opacity: [0.55, 1, 0.55] }}
          transition={loopTransition(0.14)}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.foot}
          animate={{ opacity: [0.5, 1, 0.5] }}
          transition={loopTransition(0.28)}
        />
        <motion.path
          fill="currentColor"
          d={RAIL_PATHS.returnRail}
          animate={{ x: [0, -8, 0], opacity: [0.65, 1, 0.65] }}
          transition={loopTransition(0.2)}
        />
      </motion.svg>
    );
  }

  return (
    <motion.svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      aria-hidden="true"
      initial="rest"
      whileHover="hover"
      className={`shrink-0 overflow-visible ${toneClass} ${className}`}
    >
      <motion.path
        fill="currentColor"
        d={RAIL_PATHS.top}
        variants={{ rest: { x: 0 }, hover: { x: 7 } }}
        transition={FG_SPRING}
      />
      <motion.path
        fill="currentColor"
        d={RAIL_PATHS.mid}
        variants={{ rest: { x: 0 }, hover: { x: 4 } }}
        transition={{ ...FG_SPRING, delay: 0.02 }}
      />
      <motion.path
        fill="currentColor"
        d={RAIL_PATHS.foot}
        variants={{ rest: { x: 0 }, hover: { x: 0 } }}
        transition={FG_SPRING}
      />
      <motion.path
        fill="currentColor"
        d={RAIL_PATHS.returnRail}
        variants={{ rest: { x: 0 }, hover: { x: -7 } }}
        transition={{ ...FG_SPRING, delay: 0.03 }}
      />
    </motion.svg>
  );
}

const LOCKUP_SIZES = {
  sm: { mark: 20, text: 'text-base', gap: 'gap-2', tagline: 'text-[10px]' },
  md: { mark: 24, text: 'text-lg', gap: 'gap-2.5', tagline: 'text-xs' },
  lg: { mark: 36, text: 'text-2xl', gap: 'gap-3', tagline: 'text-xs' },
  xl: { mark: 52, text: 'text-4xl', gap: 'gap-4', tagline: 'text-sm' },
} as const;

export interface BrandLockupProps {
  layout?: BrandLockupLayout;
  size?: keyof typeof LOCKUP_SIZES;
  tone?: BrandTone;
  animation?: BrandAnimation;
  tagline?: string;
  className?: string;
}

/**
 * FinGuard Horizontal & Stacked Logo Lockups with coordinated Rail Glide intro/outro motion.
 */
export function BrandLockup({
  layout = 'horizontal',
  size = 'md',
  tone = 'brand',
  animation = 'interactive',
  tagline,
  className = '',
}: BrandLockupProps) {
  const dims = LOCKUP_SIZES[size];
  const wordClass = TONE_WORDMARK_CLASS[tone];
  const isStacked = layout === 'stacked';

  const wordInitial =
    animation === 'intro'
      ? { opacity: 0, x: isStacked ? 0 : -10, y: isStacked ? 8 : 0, filter: 'blur(4px)' }
      : animation === 'outro'
        ? { opacity: 1, x: 0, y: 0, filter: 'blur(0px)' }
        : false;

  const wordAnimate =
    animation === 'outro'
      ? { opacity: 0, x: isStacked ? 0 : 10, y: isStacked ? -6 : 0, filter: 'blur(4px)' }
      : { opacity: 1, x: 0, y: 0, filter: 'blur(0px)' };

  const wordTransition: Transition =
    animation === 'intro'
      ? { duration: 0.36, delay: 0.24, ease: FG_EASE }
      : animation === 'outro'
        ? { duration: 0.28, ease: [0.4, 0, 1, 1] }
        : { duration: 0.2 };

  return (
    <div
      className={`inline-flex items-center ${isStacked ? 'flex-col text-center' : 'flex-row'} ${dims.gap} ${className}`}
    >
      <BrandMark size={dims.mark} tone={tone} animation={animation} />
      <motion.div
        initial={wordInitial}
        animate={wordAnimate}
        exit={{
          opacity: 0,
          x: isStacked ? 0 : 10,
          y: isStacked ? -6 : 0,
          filter: 'blur(4px)',
          transition: { duration: 0.25, ease: [0.4, 0, 1, 1] },
        }}
        transition={wordTransition}
        className="flex flex-col"
      >
        <span className={`leading-none font-semibold tracking-[-0.03em] ${dims.text} ${wordClass}`}>
          FlowGuard
        </span>
        {tagline && <span className={`mt-1 text-muted ${dims.tagline}`}>{tagline}</span>}
      </motion.div>
    </div>
  );
}

/**
 * Animated Intro / Loading Splash Stage for boot hydration and transitions.
 */
export function BrandSplash({
  visible,
  mode = 'loading',
  caption,
}: {
  visible: boolean;
  mode?: 'intro' | 'loading';
  caption?: string;
}) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="brand-splash"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.32, ease: FG_EASE } }}
          className="grid min-h-[100svh] place-items-center bg-bg text-ink"
        >
          <div className="flex flex-col items-center gap-3">
            <BrandLockup layout="stacked" size="lg" animation={mode} />
            {caption && (
              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28, delay: 0.12, ease: FG_EASE }}
                className="m-0 text-xs text-muted"
              >
                {caption}
              </motion.p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
