import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { AnimationIntensity } from '../types/domain';
import { usePreferencesStore } from '../store/preferencesStore';

interface MotionContextValue {
  shouldAnimateBackground: boolean;
  shouldAnimateTransitions: boolean;
  intensity: AnimationIntensity;
  durationMultiplier: number;
  isReduceMotionActive: boolean;
}

const MotionContext = createContext<MotionContextValue>({
  shouldAnimateBackground: true,
  shouldAnimateTransitions: true,
  intensity: 'medium',
  durationMultiplier: 1,
  isReduceMotionActive: false,
});

export const MotionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const animatedBackground = usePreferencesStore((s) => s.animatedBackground);
  const animationIntensity = usePreferencesStore((s) => s.animationIntensity);
  const reduceMotion = usePreferencesStore((s) => s.reduceMotion);
  const [osReduceMotion, setOsReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setOsReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOsReduceMotion);
    return () => sub.remove();
  }, []);

  const value = useMemo<MotionContextValue>(() => {
    const isReduceMotionActive = reduceMotion || osReduceMotion;
    const multiplierMap: Record<AnimationIntensity, number> = {
      low: 0.65,
      medium: 1,
      high: 1.4,
    };
    return {
      shouldAnimateBackground: animatedBackground && !isReduceMotionActive,
      shouldAnimateTransitions: !isReduceMotionActive,
      intensity: animationIntensity,
      durationMultiplier: isReduceMotionActive ? 0 : multiplierMap[animationIntensity],
      isReduceMotionActive,
    };
  }, [animatedBackground, animationIntensity, reduceMotion, osReduceMotion]);

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
};

export function useMotion(): MotionContextValue {
  return useContext(MotionContext);
}
