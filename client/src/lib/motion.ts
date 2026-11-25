import React from "react";
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  useReducedMotion,
  type Transition,
  type Variants,
} from "motion/react";
import * as m from "motion/react-m";

/**
 * Unified GITA Motion System
 * - Durations strictly within 150ms–250ms (0.15s–0.25s).
 * - Unified cubic-bezier easing.
 * - Animates ONLY `transform` (`x`, `y`, `scale`) and `opacity`.
 * - Uses `LazyMotion` + `domAnimation` + `m` components (never layout animations on large lists).
 * - Honors `prefers-reduced-motion` globally via `MotionConfig reducedMotion="user"` and helpers.
 */

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const;

export const MOTION_DURATION = {
  fast: 0.15, // 150ms — button press, exits, micro-feedback
  base: 0.2, // 200ms — standard fade/slide/scale/sheet/notifications
  slow: 0.24, // 240ms — initial hero / staggered content (max <= 250ms)
} as const;

export const MAX_STAGGER_ITEMS = 8;
export const STAGGER_STEP_SEC = 0.025; // 25ms * 7 = 175ms max offset
export const BUTTON_TAP_SCALE = 0.98;

export const MOTION_TRANSITION: Transition = {
  duration: MOTION_DURATION.base,
  ease: MOTION_EASE,
};

export const fadeVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: MOTION_DURATION.base, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE },
  },
};

export const slideVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.base, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE },
  },
};

export const scaleVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: MOTION_DURATION.base, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE },
  },
};

export const pageVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.18, ease: MOTION_EASE },
  },
};

export const notificationVariants: Variants = {
  hidden: { opacity: 0, y: -8, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.18, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    y: -6,
    scale: 0.98,
    transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE },
  },
};

export function getStaggerDelay(index: number, prefersReduced = false): number {
  if (prefersReduced || index <= 0 || index >= MAX_STAGGER_ITEMS) return 0;
  return index * STAGGER_STEP_SEC;
}

export function getButtonTapProps(prefersReduced = false) {
  if (prefersReduced) return {};
  return {
    whileTap: { scale: BUTTON_TAP_SCALE },
    transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE },
  } as const;
}

const loadMotionFeatures = () =>
  import("./motionFeatures").then((mod) => mod.default);

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return React.createElement(
    LazyMotion,
    { features: loadMotionFeatures },
    React.createElement(
      MotionConfig,
      { reducedMotion: "user", transition: MOTION_TRANSITION },
      children
    )
  );
}

export function PageTransition({
  routeKey,
  children,
  className,
}: {
  routeKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return React.createElement("div", { className }, children);
  }
  return React.createElement(
    m.div,
    {
      key: routeKey,
      initial: "hidden",
      animate: "visible",
      variants: pageVariants,
      className,
    },
    children
  );
}

export { AnimatePresence, LazyMotion, MotionConfig, m, useReducedMotion };
