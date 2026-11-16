import type { ComponentType, ReactNode } from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';

type SupportedTag =
  | 'div'
  | 'section'
  | 'header'
  | 'nav'
  | 'h1'
  | 'h2'
  | 'p'
  | 'article'
  | 'span';

const MOTION_ELEMENTS = {
  div: motion.create('div'),
  section: motion.create('section'),
  header: motion.create('header'),
  nav: motion.create('nav'),
  h1: motion.create('h1'),
  h2: motion.create('h2'),
  p: motion.create('p'),
  article: motion.create('article'),
  span: motion.create('span'),
};

interface FadeInProps {
  children: ReactNode;
  delay?: number;
  duration?: number;
  x?: number;
  y?: number;
  as?: SupportedTag;
  className?: string;
}

export function FadeIn({
  children,
  delay = 0,
  duration = 0.7,
  x = 0,
  y = 30,
  as = 'div',
  className = '',
}: FadeInProps) {
  const prefersReducedMotion = useReducedMotion();
  const MotionTag = MOTION_ELEMENTS[as] as ComponentType<HTMLMotionProps<'div'>>;

  return (
    <MotionTag
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x, y }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once: true, margin: '50px', amount: 0 }}
      transition={{
        duration: prefersReducedMotion ? 0 : duration,
        delay: prefersReducedMotion ? 0 : delay,
        ease: [0.25, 0.1, 0.25, 1],
      }}
      className={className}
    >
      {children}
    </MotionTag>
  );
}
