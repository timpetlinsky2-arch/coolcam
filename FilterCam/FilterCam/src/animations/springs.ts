import { WithSpringConfig, WithTimingConfig, Easing } from 'react-native-reanimated';

export const springSnappy: WithSpringConfig = {
  damping: 18,
  stiffness: 220,
  mass: 0.6,
};

export const springSoft: WithSpringConfig = {
  damping: 20,
  stiffness: 120,
  mass: 0.8,
};

export const springBouncy: WithSpringConfig = {
  damping: 12,
  stiffness: 180,
  mass: 0.7,
};

export const timingFast: WithTimingConfig = {
  duration: 160,
  easing: Easing.out(Easing.cubic),
};

export const timingMedium: WithTimingConfig = {
  duration: 280,
  easing: Easing.inOut(Easing.cubic),
};

export const timingSlow: WithTimingConfig = {
  duration: 450,
  easing: Easing.inOut(Easing.cubic),
};
