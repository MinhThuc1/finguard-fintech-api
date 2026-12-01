import { ShaderGradient, ShaderGradientCanvas } from '@shadergradient/react';
import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from 'react';
import * as THREE from 'three';
import type { ThemeMode } from '../store/ui.store';

// Patch legacy Three.js shader chunk includes synchronously BEFORE first WebGL compile
// (ShaderGradient's built-in patch runs inside useEffect, which can lose the race in React 19 / Three 0.187+)
const chunkRecord = THREE.ShaderChunk as unknown as Record<string, string>;
chunkRecord.uv2_pars_vertex ??= '';
chunkRecord.uv2_vertex ??= '';
chunkRecord.uv2_pars_fragment ??= '';
chunkRecord.encodings_fragment ??= '';
chunkRecord.cube_uv_reflection_fragment ??= '';
chunkRecord.transmissionmap_pars_fragment ??= '';
chunkRecord.transmissionmap_fragment ??= '';

class WebGlErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[AuthHaloBackground] ShaderGradient error:', error, info);
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

interface AuthHaloBackgroundProps {
  theme: ThemeMode;
}

/**
 * ShaderGradient "04 Nighty night" preset (waterPlane) for AuthPage hero.
 */
export function AuthHaloBackground({ theme }: AuthHaloBackgroundProps) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const isDark = theme === 'dark';

  const palette = isDark
    ? {
        // FinGuard Obsidian Dark + Champagne Gold app palette on 04 Nighty night waterPlane
        color1: '#2d2a24', // Warm Obsidian Charcoal (subtle metallic base)
        color2: '#dfb45f', // FinGuard Champagne Gold (--action)
        color3: '#09090b', // FinGuard Obsidian Canvas (--bg)
        brightness: 1.15,
      }
    : {
        // FinGuard Warm Alabaster Light + Burnished Gold app palette
        color1: '#e7e4dc', // Warm Alabaster Sand (--surface-3)
        color2: '#c99738', // Burnished Gold (harmonizes with --accent #8f6414)
        color3: '#f6f5f1', // Warm Alabaster Canvas (--bg)
        brightness: 1.15,
      };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <WebGlErrorBoundary>
        <ShaderGradientCanvas
          lazyLoad={false}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
          }}
          pointerEvents="none"
          pixelDensity={1.4}
          fov={45}
        >
          <ShaderGradient
            control="props"
            type="waterPlane"
            animate={reducedMotion ? 'off' : 'on'}
            uTime={8}
            uSpeed={0.3}
            uStrength={1.5}
            uDensity={1.5}
            uFrequency={0}
            uAmplitude={0}
            range="disabled"
            positionX={0}
            positionY={0}
            positionZ={0}
            rotationX={50}
            rotationY={0}
            rotationZ={-60}
            cAzimuthAngle={180}
            cPolarAngle={80}
            cDistance={2.8}
            cameraZoom={9.1}
            color1={palette.color1}
            color2={palette.color2}
            color3={palette.color3}
            brightness={palette.brightness}
            reflection={0.1}
            lightType="3d"
            envPreset="city"
            grain="off"
            shader="defaults"
            wireframe={false}
          />
        </ShaderGradientCanvas>
      </WebGlErrorBoundary>

      {/* Full-bleed directional scrim: keeps Nighty night ripples luminous while guaranteeing WCAG contrast for floating hero + form text */}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? 'linear-gradient(105deg, rgba(9, 9, 11, 0.38) 0%, rgba(9, 9, 11, 0.28) 46%, rgba(9, 9, 11, 0.56) 100%)'
            : 'linear-gradient(105deg, rgba(246, 245, 241, 0.46) 0%, rgba(246, 245, 241, 0.34) 46%, rgba(246, 245, 241, 0.64) 100%)',
        }}
      />
    </div>
  );
}
