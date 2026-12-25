import type { AudioEngine, AudioFrame } from '../engine/audio/AudioEngine';

export interface RenderContext {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
    audioData: AudioFrame;
    time: number;
    deltaTime: number;
    minLayerRadius?: number;
    audioEngine: AudioEngine;
}

export interface IRenderer {
    draw(context: RenderContext): void;
    config: LayerConfig;
}

export type BlendMode = 'normal' | 'add' | 'screen' | 'overlay';

interface BaseLayerConfig {
    id: string;
    type: string;
    name: string;
    visible: boolean;
    opacity: number;
    blendMode: BlendMode;
    audioDelayMs?: number;
}

// 1. FLUID RING (Catmull-Rom / Spline Blob)
export interface FluidLayerConfig extends BaseLayerConfig {
    type: 'fluid';
    radius: number;
    splineTension: number;
    pointCount: number;

    band: 'bass' | 'mid' | 'treble';
    reactivity: number;
    smoothness: number;

    color: string;
    colorEnd?: string;
    strokeWidth: number;
    filled: boolean;
    glow: number;
    glowColor?: string;

    rotationSpeed: number;
    noiseIntensity: number;
    noiseSpeed: number;
    lockAroundLogo?: boolean;
}

// 2. BARS (Classic Spectrum)
export interface ComponentLayerConfig extends BaseLayerConfig {
    type: 'bars';
    mode: 'circle' | 'line' | 'mirror';
    barCount: number;
    barWidth: number;
    minHeight: number;
    maxHeight: number;

    smoothing: number;

    color: string;
    colorSecondary?: string;
    glow: number;

    radius: number;
    rotationSpeed: number;
    offsetY?: number;
}

// 3. CENTRAL DISC (Badge)
export interface DiscLayerConfig extends BaseLayerConfig {
    type: 'disc';
    radius: number;
    imageUrl?: string;
    scalePulse: number;
    rotationSpeed: number;
    color: string;
    borderWidth: number;
    borderColor: string;
    glow: number;
}

// 4. PARTICLES (2D, Orbit & 3D Perspective Field)
export interface ParticleLayerConfig extends BaseLayerConfig {
    type: 'particles';
    count: number;
    speed: number;
    size: number;

    reactToBeat: boolean;
    drift: number;

    color: string;
    colorSecondary?: string;
    blur: number;

    mode?: 'free' | 'orbit' | 'tunnel-3d';
    orbitRadius?: number;
    orbitSpread?: number;
    orbitSpeed?: number;
    orbitDirection?: 'cw' | 'ccw';

    // Pulse-inspired 3D & wave fields
    perspectiveDepth?: number; // 0 = 2D, >0 = 3D depth (e.g. 900)
    perspectiveFov?: number;   // degrees (e.g. 75)
    sideSineWaveFreq?: number;
    sideSineWaveMag?: number;
    spawnDirectionDeg?: number; // Direction angle or radial outward
    radialOutward?: boolean;
}

// 5. BACKGROUND (Image / Video + Vignette + Beat Shake)
export interface ImageLayerConfig extends BaseLayerConfig {
    type: 'image';
    imageUrl?: string;

    blur: number;
    vignette: number;
    scale: number;

    pulseAmount: number;
    shakeAmount: number;

    animationMode: 'none' | 'zoom' | 'shake' | 'pan';
    amplitude: number;
    speed: number;
    direction?: 'left' | 'right' | 'up' | 'down';
}

export type BackgroundConfig = ImageLayerConfig;

// 6. CENTER LOGO
export interface LogoConfig extends BaseLayerConfig {
    type: 'logo';
    size: number;
    pulse: number;
    objectFit: 'cover' | 'contain';
    circularMask?: boolean;
    borderColor: string;
    borderWidth: number;
    glow: number;
    pulseEnabled?: boolean;

    reactiveRotationEnabled?: boolean;
    reactiveRotationBand?: 'bass' | 'mid' | 'treble';
    reactiveRotationMaxDeg?: number;
    reactiveRotationSpeed?: number;
}

// 7. LINEAR BARS
export interface LinearBarLayerConfig extends BaseLayerConfig {
    type: 'linear-bars';
    variant: 'up' | 'down' | 'both';
    barCount: number;
    barWidth: number;
    gap: number;
    minHeight: number;
    maxHeight: number;

    smoothing: number;
    smoothUp?: number;
    smoothDown?: number;
    physics?: boolean;
    gravity?: number;

    frequencyStart: number;
    frequencyEnd: number;

    color: string;
    colorSecondary?: string;
    useGradient?: boolean;
    gradientColors?: string[];
    glow: number;
    strokeWidth?: number;

    offsetY?: number;
    alignment: 'left' | 'center' | 'right';
    autoFit?: boolean;
    barStyle?: 'bars' | 'line' | 'sharp-bars' | 'round-bars' | 'liquid';
}

// 8. CIRCULAR BARS & LIQUID WAVE
export interface CircularBarLayerConfig extends BaseLayerConfig {
    type: 'circular-bars';
    barCount: number;
    barWidth: number;
    minHeight: number;
    maxHeight: number;

    smoothing: number;
    smoothUp?: number;
    smoothDown?: number;
    physics?: boolean;
    gravity?: number;

    frequencyStart: number;
    frequencyEnd: number;

    color: string;
    colorSecondary?: string;
    useGradient?: boolean;
    gradientColors?: string[];
    glow: number;

    // Clean outward stroke & fill control for Liquid / Line modes
    filled?: boolean;
    strokeWidth?: number;
    strokeColor?: string;

    // Optional Dual Segment overlay (Pulse Segment1 + Segment2 concept)
    dualBarsOverlay?: boolean;
    dualBarsHeightRatio?: number;

    radius: number;
    rotationSpeed: number;
    mirror: boolean;
    barStyle?: 'bars' | 'line' | 'sharp-bars' | 'round-bars' | 'liquid';
    lockAroundLogo?: boolean;

    // Liquid Physics
    tension?: number;
    friction?: number;
    elasticity?: number;
    pointCount?: number;
    sensitivity?: number;
    margin?: number;
}

// 9. POST-PROCESSING & pulse MULTI-FBO BLOOM STACK CONFIG
export interface PostFxConfig {
    // 3-Halo Multi-FBO Volumetric Bloom (Pulse BlurStackEffect concept)
    bloomEnabled: boolean;
    bloomIntensity: number;     // 0..3
    bloomRadius: number;        // 1..16 (blur spread)
    bloomBlendMode: 'add' | 'screen';
    halo1Scale: number;         // e.g. 1.00
    halo1Color: string;         // e.g. '#00f2fe'
    halo2Scale: number;         // e.g. 1.08
    halo2Color: string;         // e.g. '#4facfe'
    halo3Scale: number;         // e.g. 1.20
    halo3Color: string;         // e.g. '#a855f7'
    showCrispContent: boolean;  // showUnblurredContent on top

    // Radial / Zoom Motion Blur reactive to Bass/Beat
    motionBlurEnabled: boolean;
    motionBlurAmount: number;   // 0..1.5
    motionBlurBeatReactive: boolean;

    // Chromatic Aberration / RGB Split
    rgbSplitEnabled: boolean;
    rgbSplitAmount: number;     // 0..1.5
    rgbSplitBeatReactive: boolean;

    // Mirror Effect
    mirrorMode: 'none' | 'horizontal' | 'vertical' | 'quad';
    mirrorFlip?: boolean;

    // FXAA Sub-pixel Anti-Aliasing
    fxaaEnabled: boolean;
}

// 10. AUDIO DSP TUNING (Pulse AudioProvider concept)
export interface AudioDspConfig {
    agcEnabled: boolean;        // Asymmetric Auto-Gain Control pre-FFT
    outputMultiplier: number;   // 0.2..3.0
    hzLinearFactor: number;     // 0.0 (pure log) .. 1.0 (pure linear), default 0.12
    lowerHz: number;            // default 20
    higherHz: number;           // default 16000
    filterRadius: number;       // 0..8 spatial peak-sharpening radius
    filterStrength: number;     // 0..2 spatial peak-sharpening strength
    aWeight: number;            // 0..1 cubic A-weighting (bass taming)
    temporalSmooth: number;     // 0.1..2.0 (scales 20 * dt * smooth)
    beatSmooth: number;         // 0.05..0.95
}

export const DEFAULT_POST_FX: PostFxConfig = {
    bloomEnabled: true,
    bloomIntensity: 1.15,
    bloomRadius: 6,
    bloomBlendMode: 'add',
    halo1Scale: 1.0,
    halo1Color: '#00f2fe',
    halo2Scale: 1.07,
    halo2Color: '#3b82f6',
    halo3Scale: 1.18,
    halo3Color: '#9333ea',
    showCrispContent: true,

    motionBlurEnabled: false,
    motionBlurAmount: 0.35,
    motionBlurBeatReactive: true,

    rgbSplitEnabled: false,
    rgbSplitAmount: 0.35,
    rgbSplitBeatReactive: true,

    mirrorMode: 'none',
    mirrorFlip: false,

    fxaaEnabled: true,
};

export const DEFAULT_AUDIO_DSP: AudioDspConfig = {
    agcEnabled: true,
    outputMultiplier: 1.0,
    hzLinearFactor: 0.12,
    lowerHz: 20,
    higherHz: 16000,
    filterRadius: 3,
    filterStrength: 0.85,
    aWeight: 0.18,
    temporalSmooth: 0.85,
    beatSmooth: 0.35,
};

export type LayerConfig =
    | FluidLayerConfig
    | ComponentLayerConfig
    | DiscLayerConfig
    | ParticleLayerConfig
    | ImageLayerConfig
    | LogoConfig
    | LinearBarLayerConfig
    | CircularBarLayerConfig;

export type VisualizerConfig = LayerConfig;
