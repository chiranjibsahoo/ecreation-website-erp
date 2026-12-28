'use client';

import React from 'react';
import { motion, useScroll, useSpring } from 'motion/react';

export const ScrollTelemetryBar: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.001,
  });

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 h-[3px] z-[70] pointer-events-none bg-transparent"
    >
      <motion.div
        style={{ scaleX }}
        className="h-full w-full origin-left bg-gradient-to-r from-amber-500 via-amber-400 to-emerald-500 shadow-[0_0_10px_rgba(245,158,11,0.55)]"
      />
    </div>
  );
};
