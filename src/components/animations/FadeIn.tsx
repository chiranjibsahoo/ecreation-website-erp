'use client';

import React from 'react';
import { motion, HTMLMotionProps } from 'motion/react';

interface FadeInProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  delay?: number;
  direction?: 'up' | 'down' | 'left' | 'right' | 'none' | 'pop';
  distance?: number;
  duration?: number;
  repeat?: boolean;
}

export const FadeIn: React.FC<FadeInProps> = ({
  children,
  delay = 0,
  direction = 'up',
  distance = 24,
  duration = 0.5,
  repeat = false,
  className = '',
  ...props
}) => {
  const getInitialPosition = () => {
    const baseOpacity = repeat ? 0.18 : 0;
    switch (direction) {
      case 'pop':
        return { y: 20, scale: 0.94, opacity: baseOpacity };
      case 'up':
        return { y: distance, scale: 0.98, opacity: baseOpacity };
      case 'down':
        return { y: -distance, scale: 0.98, opacity: baseOpacity };
      case 'left':
        return { x: distance, scale: 0.98, opacity: baseOpacity };
      case 'right':
        return { x: -distance, scale: 0.98, opacity: baseOpacity };
      default:
        return { opacity: baseOpacity };
    }
  };

  return (
    <motion.div
      initial={getInitialPosition()}
      whileInView={{ x: 0, y: 0, scale: 1, opacity: 1 }}
      viewport={{ once: !repeat, amount: repeat ? 0.14 : undefined, margin: repeat ? '0px' : '-35px' }}
      transition={{
        duration,
        delay,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
};
