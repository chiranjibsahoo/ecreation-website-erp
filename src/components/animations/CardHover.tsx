'use client';

import React, { useRef, useCallback } from 'react';
import { motion, HTMLMotionProps } from 'motion/react';

interface CardHoverProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  className?: string;
  glow?: boolean;
  spotlight?: boolean;
}

export const CardHover: React.FC<CardHoverProps> = ({
  children,
  className = '',
  glow = true,
  spotlight = true,
  onMouseMove,
  ...props
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (spotlight && cardRef.current) {
        const rect = cardRef.current.getBoundingClientRect();
        cardRef.current.style.setProperty('--cx', `${e.clientX - rect.left}px`);
        cardRef.current.style.setProperty('--cy', `${e.clientY - rect.top}px`);
      }
      onMouseMove?.(e);
    },
    [spotlight, onMouseMove]
  );

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      whileHover={{ y: -5, scale: 1.01, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
      whileTap={{ scale: 0.99 }}
      className={`group relative rounded-2xl transition-shadow duration-300 ${
        glow ? 'hover:shadow-[0_18px_38px_-12px_rgba(217,119,6,0.22)]' : ''
      } ${className}`}
      {...props}
    >
      {spotlight && (
        <>
          {/* Dynamic cursor spotlight overlay (GPU-composited opacity on hover) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-20"
            style={{
              background:
                'radial-gradient(280px circle at var(--cx, 50%) var(--cy, 50%), rgba(245, 158, 11, 0.12), rgba(16, 185, 129, 0.05) 45%, transparent 72%)',
            }}
          />
          {/* Subtle HUD corner ticks that illuminate on hover */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-2.5 w-2.5 h-2.5 border-t-2 border-l-2 border-amber-500/0 group-hover:border-amber-500/70 rounded-tl-sm transition-all duration-300 z-20"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2.5 right-2.5 w-2.5 h-2.5 border-b-2 border-r-2 border-emerald-500/0 group-hover:border-emerald-500/70 rounded-br-sm transition-all duration-300 z-20"
          />
        </>
      )}
      {children}
    </motion.div>
  );
};
