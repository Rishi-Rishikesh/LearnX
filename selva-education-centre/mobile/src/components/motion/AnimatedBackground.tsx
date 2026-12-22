import React, { useEffect, useState } from 'react';
import { AppState, AppStateStatus, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { useMotion } from '../../theme/MotionContext';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

const TWO_PI = Math.PI * 2;

// ViewBox coordinate space: 400 x 800
const VB_W = 400;
const VB_H = 800;

interface OrbSpec {
  id: number;
  baseX: number;
  baseY: number;
  baseR: number;
  phaseOffset: number;
  driftX: number;
  driftY: number;
  minIntensity: 'low' | 'medium' | 'high';
}

const GLASS_ORBS: OrbSpec[] = [
  { id: 1, baseX: 368, baseY: 58, baseR: 22, phaseOffset: 0.4, driftX: 10, driftY: 14, minIntensity: 'low' },
  { id: 2, baseX: 24, baseY: 310, baseR: 16, phaseOffset: 2.1, driftX: 10, driftY: 16, minIntensity: 'low' },
  { id: 3, baseX: 344, baseY: 660, baseR: 24, phaseOffset: 3.7, driftX: 14, driftY: 18, minIntensity: 'medium' },
  { id: 4, baseX: 34, baseY: 540, baseR: 12, phaseOffset: 1.5, driftX: 10, driftY: 14, minIntensity: 'medium' },
  { id: 5, baseX: 362, baseY: 420, baseR: 10, phaseOffset: 4.8, driftX: 12, driftY: 16, minIntensity: 'high' },
  { id: 6, baseX: 120, baseY: 748, baseR: 16, phaseOffset: 2.9, driftX: 14, driftY: 16, minIntensity: 'high' },
];

interface ParticleSpec {
  id: number;
  baseX: number;
  baseY: number;
  radius: number;
  phaseOffset: number;
  driftX: number;
  driftY: number;
  speedMul: number;
  minIntensity: 'medium' | 'high';
}

const PARTICLES: ParticleSpec[] = [
  { id: 1, baseX: 72, baseY: 210, radius: 3.2, phaseOffset: 0.2, driftX: 16, driftY: 28, speedMul: 1, minIntensity: 'medium' },
  { id: 2, baseX: 318, baseY: 165, radius: 2.6, phaseOffset: 1.7, driftX: 14, driftY: 24, speedMul: 1, minIntensity: 'medium' },
  { id: 3, baseX: 190, baseY: 430, radius: 3.8, phaseOffset: 3.1, driftX: 20, driftY: 32, speedMul: 1, minIntensity: 'medium' },
  { id: 4, baseX: 85, baseY: 615, radius: 2.9, phaseOffset: 4.4, driftX: 15, driftY: 26, speedMul: 1, minIntensity: 'medium' },
  { id: 5, baseX: 330, baseY: 575, radius: 3.4, phaseOffset: 5.3, driftX: 18, driftY: 30, speedMul: 1, minIntensity: 'medium' },
  { id: 6, baseX: 140, baseY: 120, radius: 2.4, phaseOffset: 0.9, driftX: 22, driftY: 34, speedMul: 2, minIntensity: 'high' },
  { id: 7, baseX: 270, baseY: 310, radius: 4.2, phaseOffset: 2.5, driftX: 24, driftY: 36, speedMul: 1, minIntensity: 'high' },
  { id: 8, baseX: 48, baseY: 470, radius: 2.8, phaseOffset: 3.8, driftX: 18, driftY: 28, speedMul: 2, minIntensity: 'high' },
  { id: 9, baseX: 245, baseY: 690, radius: 3.5, phaseOffset: 5.0, driftX: 20, driftY: 30, speedMul: 1, minIntensity: 'high' },
  { id: 10, baseX: 355, baseY: 400, radius: 2.2, phaseOffset: 1.2, driftX: 16, driftY: 24, speedMul: 2, minIntensity: 'high' },
];

/**
 * Advanced 3D Fluid Animated Background for Selva Education Centre.
 *
 * Renders multi-layered, continuously morphing volumetric fluid ribbons,
 * parallax liquid blobs, traveling specular light reflections, and
 * luminous particles on the UI thread via Reanimated worklets + SVG.
 *
 * Respects:
 *  - Animated Background ON/OFF
 *  - Low (Calm) / Medium (Balanced) / High (Dynamic) intensity
 *  - In-app & OS Reduce Motion accessibility settings
 *  - AppState backgrounding (automatically pauses when app is inactive)
 */
export const AnimatedBackground: React.FC<{ paused?: boolean }> = React.memo(({ paused = false }) => {
  const { palette, isDark } = useTheme();
  const { shouldAnimateBackground, intensity, isReduceMotionActive } = useMotion();
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      setIsAppActive(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  // Periodic seamless phase drivers (0 -> 2π)
  const phaseA = useSharedValue(0);
  const phaseB = useSharedValue(0);

  const active = shouldAnimateBackground && !paused && isAppActive;

  useEffect(() => {
    if (!active) {
      cancelAnimation(phaseA);
      cancelAnimation(phaseB);
      return;
    }

    const durA = intensity === 'high' ? 9500 : intensity === 'medium' ? 16000 : 28000;
    const durB = intensity === 'high' ? 13500 : intensity === 'medium' ? 22000 : 36000;

    phaseA.value = 0;
    phaseB.value = 0;
    phaseA.value = withRepeat(withTiming(TWO_PI, { duration: durA, easing: Easing.linear }), -1, false);
    phaseB.value = withRepeat(withTiming(TWO_PI, { duration: durB, easing: Easing.linear }), -1, false);

    return () => {
      cancelAnimation(phaseA);
      cancelAnimation(phaseB);
    };
  }, [active, intensity, phaseA, phaseB]);

  const amp = intensity === 'high' ? 1.55 : intensity === 'medium' ? 1.0 : 0.45;

  // --- Layer 1: Far-depth morphing volumetric ambient glow blobs ---
  const blobTopProps = useAnimatedProps(() => {
    'worklet';
    const p = phaseA.value;
    const q = phaseB.value;
    return {
      cx: 300 + Math.sin(p) * 38 * amp,
      cy: 155 + Math.cos(q) * 28 * amp,
      rx: 185 + Math.sin(p + 1.1) * 24 * amp,
      ry: 150 + Math.cos(q + 0.6) * 20 * amp,
    };
  });

  const blobBottomProps = useAnimatedProps(() => {
    'worklet';
    const p = phaseA.value;
    const q = phaseB.value;
    return {
      cx: 95 + Math.cos(p + 0.8) * 36 * amp,
      cy: 640 + Math.sin(q + 1.4) * 30 * amp,
      rx: 205 + Math.cos(q) * 26 * amp,
      ry: 165 + Math.sin(p) * 22 * amp,
    };
  });

  // --- Layer 2: Primary 3D folded fluid ribbon (upper-mid sweep) ---
  const ribbon1Props = useAnimatedProps(() => {
    'worklet';
    const p = phaseA.value;
    const q = phaseB.value;
    const s1 = Math.sin(p) * 28 * amp;
    const c1 = Math.cos(p) * 24 * amp;
    const s2 = Math.sin(q + 1.2) * 32 * amp;
    const c2 = Math.cos(q + 0.7) * 26 * amp;

    // Upper crest + lower folded volume create a 3D twisted ribbon silhouette
    const yL1 = 155 + s1 * 0.6;
    const yL2 = 275 + c2 * 0.7;
    const yR1 = 95 + c1 * 0.65;
    const yR2 = 235 + s2 * 0.6;

    const d =
      `M -40 ${yL1.toFixed(1)} ` +
      `C ${(85 + c1 * 0.5).toFixed(1)} ${(55 + s2).toFixed(1)}, ` +
      `${(210 + s1 * 0.4).toFixed(1)} ${(265 + c1).toFixed(1)}, ` +
      `440 ${yR1.toFixed(1)} ` +
      `L 440 ${yR2.toFixed(1)} ` +
      `C ${(275 + c2 * 0.5).toFixed(1)} ${(330 + s1).toFixed(1)}, ` +
      `${(135 + s2 * 0.4).toFixed(1)} ${(165 + c2).toFixed(1)}, ` +
      `-40 ${yL2.toFixed(1)} Z`;

    return { d };
  });

  // Specular highlight curve riding the crest of Ribbon 1
  const ribbon1HighlightProps = useAnimatedProps(() => {
    'worklet';
    const p = phaseA.value;
    const q = phaseB.value;
    const s1 = Math.sin(p) * 28 * amp;
    const c1 = Math.cos(p) * 24 * amp;
    const s2 = Math.sin(q + 1.2) * 32 * amp;

    const yL1 = 157 + s1 * 0.6;
    const yR1 = 97 + c1 * 0.65;
    const d =
      `M -40 ${yL1.toFixed(1)} ` +
      `C ${(85 + c1 * 0.5).toFixed(1)} ${(57 + s2).toFixed(1)}, ` +
      `${(210 + s1 * 0.4).toFixed(1)} ${(267 + c1).toFixed(1)}, ` +
      `440 ${yR1.toFixed(1)}`;
    return { d };
  });

  // --- Layer 3: Secondary 3D fluid ribbon (lower volumetric sweep) ---
  const ribbon2Props = useAnimatedProps(() => {
    'worklet';
    const p = phaseA.value;
    const q = phaseB.value;
    const s1 = Math.sin(q + 2.1) * 30 * amp;
    const c1 = Math.cos(p + 1.5) * 26 * amp;
    const s2 = Math.sin(p + 0.5) * 24 * amp;
    const c2 = Math.cos(q + 2.4) * 28 * amp;

    const yL1 = 560 + s1 * 0.65;
    const yR1 = 505 + c1 * 0.7;
    const yR2 = 690 + s2 * 0.5;
    const yL2 = 720 + c2 * 0.5;

    const d =
      `M -40 ${yL1.toFixed(1)} ` +
      `C ${(110 + s2 * 0.4).toFixed(1)} ${(475 + c1).toFixed(1)}, ` +
      `${(260 + c2 * 0.4).toFixed(1)} ${(645 + s1).toFixed(1)}, ` +
      `440 ${yR1.toFixed(1)} ` +
      `L 440 ${yR2.toFixed(1)} ` +
      `C ${(290 + s1 * 0.5).toFixed(1)} ${(755 + c2).toFixed(1)}, ` +
      `${(120 + c1 * 0.5).toFixed(1)} ${(610 + s2).toFixed(1)}, ` +
      `-40 ${yL2.toFixed(1)} Z`;

    return { d };
  });

  const ribbon2HighlightProps = useAnimatedProps(() => {
    'worklet';
    const p = phaseA.value;
    const q = phaseB.value;
    const s1 = Math.sin(q + 2.1) * 30 * amp;
    const c1 = Math.cos(p + 1.5) * 26 * amp;
    const s2 = Math.sin(p + 0.5) * 24 * amp;
    const c2 = Math.cos(q + 2.4) * 28 * amp;

    const yL1 = 562 + s1 * 0.65;
    const yR1 = 507 + c1 * 0.7;
    const d =
      `M -40 ${yL1.toFixed(1)} ` +
      `C ${(110 + s2 * 0.4).toFixed(1)} ${(477 + c1).toFixed(1)}, ` +
      `${(260 + c2 * 0.4).toFixed(1)} ${(647 + s1).toFixed(1)}, ` +
      `440 ${yR1.toFixed(1)}`;
    return { d };
  });

  // --- Layer 4: Near-field caustic fluid wave (Medium & High) ---
  const ribbon3Props = useAnimatedProps(() => {
    'worklet';
    const p = phaseA.value;
    const q = phaseB.value;
    const s1 = Math.sin(p * 2 + 0.4) * 20 * amp;
    const c1 = Math.cos(q + 1.9) * 24 * amp;
    const s2 = Math.sin(q + 0.3) * 22 * amp;

    const yL1 = 365 + s1 * 0.5;
    const yR1 = 335 + c1 * 0.55;
    const yR2 = 415 + s2 * 0.5;
    const yL2 = 445 + c1 * 0.45;

    const d =
      `M -40 ${yL1.toFixed(1)} ` +
      `C ${(120 + c1 * 0.35).toFixed(1)} ${(295 + s2).toFixed(1)}, ` +
      `${(265 + s1 * 0.35).toFixed(1)} ${(445 + c1).toFixed(1)}, ` +
      `440 ${yR1.toFixed(1)} ` +
      `L 440 ${yR2.toFixed(1)} ` +
      `C ${(255 + s2 * 0.4).toFixed(1)} ${(500 + s1).toFixed(1)}, ` +
      `${(115 + s1 * 0.4).toFixed(1)} ${(365 + c1).toFixed(1)}, ` +
      `-40 ${yL2.toFixed(1)} Z`;

    return { d };
  });

  // Subtle ambient breathing opacity for the volumetric glow layer
  const glowLayerStyle = useAnimatedStyle(() => {
    'worklet';
    const base = intensity === 'high' ? 0.95 : intensity === 'medium' ? 0.78 : 0.55;
    const pulse = intensity === 'low' ? 0.05 : 0.14;
    return {
      opacity: base - pulse + Math.sin(phaseA.value) * pulse,
    };
  });

  // Static fallback when Animated Background is OFF or Reduce Motion is active
  if (!shouldAnimateBackground || isReduceMotionActive) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="xMidYMid slice">
          <Defs>
            <LinearGradient id="selvaStaticBg" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={palette.gradientStart} stopOpacity="1" />
              <Stop offset="0.55" stopColor={palette.gradientMid} stopOpacity="1" />
              <Stop offset="1" stopColor={palette.gradientEnd} stopOpacity="1" />
            </LinearGradient>
            <LinearGradient id="selvaStaticRibbon" x1="0" y1="0" x2="1" y2="0.8">
              <Stop offset="0" stopColor={palette.accent} stopOpacity={isDark ? '0.24' : '0.12'} />
              <Stop offset="1" stopColor={palette.accentBright} stopOpacity={isDark ? '0.10' : '0.06'} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={VB_W} height={VB_H} fill="url(#selvaStaticBg)" />
          <Path
            d="M -40 155 C 85 55, 210 265, 440 95 L 440 235 C 275 330, 135 165, -40 275 Z"
            fill="url(#selvaStaticRibbon)"
          />
          <Path
            d="M -40 560 C 110 475, 260 645, 440 505 L 440 690 C 290 755, 120 610, -40 720 Z"
            fill="url(#selvaStaticRibbon)"
          />
        </Svg>
      </View>
    );
  }

  const visibleOrbs =
    intensity === 'low'
      ? GLASS_ORBS.filter((o) => o.minIntensity === 'low')
      : intensity === 'medium'
        ? GLASS_ORBS.filter((o) => o.minIntensity !== 'high')
        : GLASS_ORBS;

  const visibleParticles =
    intensity === 'low'
      ? []
      : intensity === 'medium'
        ? PARTICLES.filter((p) => p.minIntensity === 'medium')
        : PARTICLES;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* Base atmospheric gradient */}
      <Svg width="100%" height="100%" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="selvaFluidBg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={palette.gradientStart} stopOpacity="1" />
            <Stop offset="0.52" stopColor={palette.gradientMid} stopOpacity="1" />
            <Stop offset="1" stopColor={palette.gradientEnd} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={VB_W} height={VB_H} fill="url(#selvaFluidBg)" />
      </Svg>

      {/* Layer 1: Far-depth volumetric glow blobs */}
      <Animated.View style={[StyleSheet.absoluteFill, glowLayerStyle]}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="fluidBlobTop" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={palette.accentBright} stopOpacity={isDark ? '0.32' : '0.22'} />
              <Stop offset="0.6" stopColor={palette.accent} stopOpacity={isDark ? '0.14' : '0.10'} />
              <Stop offset="1" stopColor={palette.accent} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="fluidBlobBottom" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={palette.accent} stopOpacity={isDark ? '0.36' : '0.20'} />
              <Stop offset="0.65" stopColor={palette.accentDeep} stopOpacity={isDark ? '0.16' : '0.08'} />
              <Stop offset="1" stopColor={palette.accentDeep} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <AnimatedEllipse animatedProps={blobTopProps} fill="url(#fluidBlobTop)" />
          <AnimatedEllipse animatedProps={blobBottomProps} fill="url(#fluidBlobBottom)" />
        </Svg>
      </Animated.View>

      {/* Layer 2, 3, 4: Morphing 3D fluid ribbons, specular highlights, and particles */}
      <Svg width="100%" height="100%" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="ribbonGrad1" x1="0" y1="0" x2="1" y2="0.8">
            <Stop offset="0" stopColor={palette.accentDeep} stopOpacity={isDark ? '0.45' : '0.16'} />
            <Stop offset="0.5" stopColor={palette.accent} stopOpacity={isDark ? '0.34' : '0.22'} />
            <Stop offset="1" stopColor={palette.accentBright} stopOpacity={isDark ? '0.22' : '0.12'} />
          </LinearGradient>
          <LinearGradient id="ribbonGrad2" x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.accentBright} stopOpacity={isDark ? '0.28' : '0.18'} />
            <Stop offset="0.55" stopColor={palette.accent} stopOpacity={isDark ? '0.38' : '0.20'} />
            <Stop offset="1" stopColor={palette.accentDeep} stopOpacity={isDark ? '0.48' : '0.12'} />
          </LinearGradient>
          <LinearGradient id="ribbonGrad3" x1="0" y1="0.2" x2="1" y2="0.8">
            <Stop offset="0" stopColor={palette.accentBright} stopOpacity={isDark ? '0.16' : '0.14'} />
            <Stop offset="0.5" stopColor={palette.fluidGlow} stopOpacity={isDark ? '0.24' : '0.18'} />
            <Stop offset="1" stopColor={palette.accent} stopOpacity={isDark ? '0.12' : '0.08'} />
          </LinearGradient>
          <RadialGradient id="glassOrbGrad" cx="50%" cy="50%" fx="32%" fy="28%" r="52%">
            <Stop offset="0" stopColor={palette.orbHighlight} stopOpacity="0.72" />
            <Stop offset="0.38" stopColor={palette.orbBody} stopOpacity="0.38" />
            <Stop offset="0.82" stopColor={palette.fluidGlow} stopOpacity="0.22" />
            <Stop offset="1" stopColor={palette.orbRim} stopOpacity="0.45" />
          </RadialGradient>
        </Defs>

        {/* Primary 3D fluid ribbon */}
        <AnimatedPath animatedProps={ribbon1Props} fill="url(#ribbonGrad1)" />
        <AnimatedPath
          animatedProps={ribbon1HighlightProps}
          stroke={palette.fluidHighlight}
          strokeWidth={intensity === 'high' ? 2.2 : 1.6}
          fill="none"
        />

        {/* Secondary parallax 3D ribbon */}
        <AnimatedPath animatedProps={ribbon2Props} fill="url(#ribbonGrad2)" />
        {intensity !== 'low' ? (
          <AnimatedPath
            animatedProps={ribbon2HighlightProps}
            stroke={palette.motionStroke}
            strokeWidth={intensity === 'high' ? 2 : 1.4}
            fill="none"
          />
        ) : null}

        {/* Near-field caustic ribbon (Medium & High) */}
        {intensity !== 'low' ? <AnimatedPath animatedProps={ribbon3Props} fill="url(#ribbonGrad3)" /> : null}

        {/* Floating 3D glass orbs (Style D) */}
        {visibleOrbs.map((orb) => (
          <FloatingGlassOrb
            key={orb.id}
            spec={orb}
            phaseA={phaseA}
            phaseB={phaseB}
            amp={amp}
            rimColor={palette.orbRim}
          />
        ))}

        {/* Floating luminous particles (Medium & High) */}
        {visibleParticles.map((pt) => (
          <FluidParticle
            key={pt.id}
            spec={pt}
            phaseA={phaseA}
            phaseB={phaseB}
            amp={amp}
            color={palette.particleColor}
          />
        ))}
      </Svg>
    </View>
  );
});

const FloatingGlassOrb: React.FC<{
  spec: OrbSpec;
  phaseA: SharedValue<number>;
  phaseB: SharedValue<number>;
  amp: number;
  rimColor: string;
}> = ({ spec, phaseA, phaseB, amp, rimColor }) => {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    const t = phaseA.value + spec.phaseOffset;
    const u = phaseB.value + spec.phaseOffset * 0.8;
    return {
      cx: spec.baseX + Math.sin(t) * spec.driftX * amp,
      cy: spec.baseY + Math.cos(u) * spec.driftY * amp,
      r: spec.baseR + Math.sin(t + u) * 1.8 * amp,
    };
  });

  return (
    <AnimatedCircle
      animatedProps={animatedProps}
      fill="url(#glassOrbGrad)"
      stroke={rimColor}
      strokeWidth={0.75}
      opacity={0.78}
    />
  );
};

const FluidParticle: React.FC<{
  spec: ParticleSpec;
  phaseA: SharedValue<number>;
  phaseB: SharedValue<number>;
  amp: number;
  color: string;
}> = ({ spec, phaseA, phaseB, amp, color }) => {
  const animatedProps = useAnimatedProps(() => {
    'worklet';
    const t = phaseA.value * spec.speedMul + spec.phaseOffset;
    const u = phaseB.value + spec.phaseOffset * 0.7;
    return {
      cx: spec.baseX + Math.sin(t) * spec.driftX * amp,
      cy: spec.baseY + Math.cos(u) * spec.driftY * amp,
      opacity: 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t + u)),
    };
  });

  return <AnimatedCircle animatedProps={animatedProps} r={spec.radius} fill={color} />;
};
