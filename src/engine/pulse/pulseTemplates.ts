import {
    DEFAULT_SCENE_OVERRIDES,
    hexToRgba,
    rgbaToHex,
    type PulseBarsElement,
    type PulseParticlesElement,
    type PulseScene,
} from './PulseSceneParser';

export interface PulsePresetEntry {
    id: string;
    name: string;
    subtitle: string;
    category: 'orb' | 'official';
    accent: string;
    templateIndex?: number;
    buildScene: () => PulseScene;
}

/**
 * 100% original Pulse scene graph factory (zero external template JSON dependencies).
 * Creates a clean 2-composition graph: Comp[1] = audio-reactive bars/waves,
 * Comp[0] = background image + BlurEffect glow stack on Comp[1] + circular center image.
 */
function createBasePulseScene(name: string, id: string): PulseScene {
    return {
        id,
        name,
        compositions: [
            {
                index: 0,
                elements: [
                    {
                        objType: 'Image',
                        id: `${id}-bg`,
                        name: 'Plano de Fundo',
                        role: 'background',
                        visible: true,
                        blendMode: 'Alpha',
                        position: [0.5, 0.5],
                        anchorX: 'unset',
                        anchorY: 'unset',
                        alignmentPosition: [0.5, 0.5],
                        scaleIsUniform: false,
                        scale: [1.0, 1.0],
                        rotation: 0,
                        measurePos: [{ what: 'ConstantShake', a: 0.35, b: 0.35 }],
                        measureScale: [{ what: 'Beat', a: 0.035, b: 0.035 }],
                        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
                        customImage: '',
                        keepAspectRatio: true,
                        keepAspectRatioAndCropToFit: true,
                        blurredBorder: true,
                        color: { r: 0.92, g: 0.92, b: 0.92, a: 1 },
                        colorTo: { r: 1, g: 1, b: 1, a: 1 },
                        measureColorBlend: [{ what: 'Nothing', a: 0, b: 0 }],
                        saturation: [{ what: 'Constant', a: 1, b: 1 }],
                        blurEnabled: false,
                        blurDivider: 4,
                        blurRadius: 2,
                        shape: { type: 'None', radius: 1, gap: 0, sides: 3 },
                        maskImage: '',
                        maskMode: 'Transparency',
                        generatedAlbumArtHintForceGen: false,
                        generatedAlbumArtColor: { r: 0.05, g: 0.08, b: 0.14, a: 1 },
                    },
                    {
                        objType: 'BlurEffect',
                        id: `${id}-glow`,
                        name: 'Blur Effect',
                        visible: true,
                        blendMode: 'Add',
                        blendModeContent: 'PreMulAlpha',
                        position: [0.5, 0.5],
                        anchorX: 'unset',
                        anchorY: 'unset',
                        alignmentPosition: [0.5, 0.5],
                        scaleIsUniform: false,
                        scale: [1, 1],
                        rotation: 0,
                        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                        measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
                        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
                        color: { r: 1, g: 1, b: 1, a: 1 },
                        sourceCompositionIndex: 1,
                        maskImage: '',
                        blurRadius: 1.5,
                        blurMultiplier: 2.4,
                        showUnblurredContent: false,
                        showUnblurredContentUnder: true,
                        layer1Scale: [1.0, 1.0],
                        layer2Scale: [1.045, 1.045],
                        layer3Scale: [0, 0],
                        layer1Color: { r: 0, g: 0.95, b: 0.8, a: 0.56 },
                        layer2Color: { r: 0.1, g: 0.7, b: 1.0, a: 0.26 },
                        layer3Color: { r: 1, g: 1, b: 1, a: 0.0 },
                    },
                    {
                        objType: 'Image',
                        id: `${id}-center`,
                        name: 'Imagem Central do Orbe',
                        role: 'center',
                        visible: true,
                        blendMode: 'Alpha',
                        position: [0.5, 0.5],
                        anchorX: 'unset',
                        anchorY: 'unset',
                        alignmentPosition: [0.5, 0.5],
                        scaleIsUniform: true,
                        scale: [0.386, 0.386],
                        rotation: 0,
                        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                        measureScale: [{ what: 'Beat', a: 0.08, b: 0.08 }],
                        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
                        customImage: '',
                        keepAspectRatio: true,
                        keepAspectRatioAndCropToFit: true,
                        blurredBorder: false,
                        color: { r: 1, g: 1, b: 1, a: 1 },
                        colorTo: { r: 1, g: 1, b: 1, a: 1 },
                        measureColorBlend: [{ what: 'Nothing', a: 0, b: 0 }],
                        saturation: [{ what: 'Constant', a: 1, b: 1 }],
                        blurEnabled: false,
                        blurDivider: 4,
                        blurRadius: 0,
                        shape: { type: 'Circle', radius: 1, gap: 0, sides: 3 },
                        maskImage: '',
                        maskMode: 'Transparency',
                        generatedAlbumArtHintForceGen: false,
                        generatedAlbumArtColor: { r: 0.05, g: 0.08, b: 0.14, a: 1 },
                    },
                ],
            },
            {
                index: 1,
                elements: [],
            },
        ],
        audioProviders: [
            {
                objType: 'AudioProvider',
                id: `${id}-ap`,
                name: 'Audio Provider',
                sampleProvider: 'Spectrum',
                sampleOutCount: 96,
                lowerHz: 28,
                higherHz: 2600,
                hzLinearFactor: 0.2,
                freqShift: 0,
                mirrorSamples: false,
                repeatSamples: 1,
                starAndEndGap: 0,
                smooth: 0.9,
                filterRadius: 10,
                filterStrength: 1.1,
                beatSmooth: 0.45,
                beatRangeBarFirst: 0,
                beatRangeBarLast: 0.26,
                beatRangeValueLower: 0.3,
                beatRangeValueHigher: 22,
                lowerFreqMagnitude: 0.0,
                outputMultiplier: 0.96,
            },
        ],
        overrides: { ...DEFAULT_SCENE_OVERRIDES },
    };
}

/**
 * Builds an original Multi-Wave Morphing Liquid Orb Scene with counter-rotating
 * additive/screen phase-lagged liquid lobes orbiting 360° around the center.
 */
export function createOrbitalParticlesElement(opts?: {
    id?: string;
    name?: string;
    colorMode?: 'single' | 'dual' | 'palette' | 'rainbow';
    palette?: string[];
    countLimit?: number;
    orbitRadius?: number;
    orbitBandWidth?: number;
    orbitAngularSpeed?: number;
    orbitRadialDrift?: number;
    orbitBeatPush?: number;
    trailLength?: number;
    particleScale?: number;
    texture?: string;
}): PulseParticlesElement {
    const mode = opts?.colorMode ?? 'palette';
    const palette =
        opts?.palette && opts.palette.length > 0
            ? opts.palette
            : ['#22ff14', '#ffee00', '#ff2a00', '#00f2fe', '#c084fc'];
    const c0 = hexToRgba(palette[0] || '#ffee00', 0.96);
    const c1 = hexToRgba(palette[1] || palette[0] || '#ff5500', 0.88);

    return {
        objType: 'Particles',
        id: opts?.id || `orb-orbit-particles-${Date.now().toString(36)}`,
        name: opts?.name || 'Partículas Orbe (Giro Central)',
        visible: true,
        blendMode: 'Add',
        position: [0.5, 0.5],
        anchorX: 'unset',
        anchorY: 'unset',
        alignmentPosition: [0.5, 0.5],
        scaleIsUniform: true,
        scale: [1.0, 1.0],
        rotation: 0,
        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
        measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
        materialColorMode: mode,
        materialPalette: [...palette],
        materialGlow: 1.15,
        materialOpacity: 0.9,
        materialHueSpeed: mode === 'rainbow' ? 0.08 : 0,
        customImage: opts?.texture || 'internalres:particle_blur01',
        color: { r: 1, g: 1, b: 1, a: 0.84 },
        countLimit: opts?.countLimit ?? 210,
        particleScale: opts?.particleScale ?? 1.95,
        spawnTime: 0.016,
        mirrorX: false,
        mirrorY: false,
        perspectiveDepth: 0,
        perspectiveFov: 90,
        spawnAreaType: 'CircleOrbit',
        orbitRadius: opts?.orbitRadius ?? 0.49,
        orbitBandWidth: opts?.orbitBandWidth ?? 0.22,
        orbitAngularSpeed: opts?.orbitAngularSpeed ?? 1.38,
        orbitRadialDrift: opts?.orbitRadialDrift ?? 0.008,
        orbitBeatPush: opts?.orbitBeatPush ?? 0.12,
        vectorRelativeToCenter: false,
        useRandomVectorInstead: false,
        verticalOrientation: false,
        vectorAngle: 0,
        vectorAngleZ: 0,
        measureOverallSpeed: [{ what: 'Beat', a: 1.45, b: 1.45 }],
        speed: 90,
        speedRandom: 30,
        trailLength: opts?.trailLength ?? 0.18,
        colorFrom: c0,
        colorTo: c1,
        lifetime: 4.2,
        fadeInAndOutTime: 0.45,
        gravity: [0, 0],
        velocityAngle: true,
        sizeAspectRatio: 1.05,
        startSize: 0.5,
        fadeInSize: 1.35,
        endSize: 0.4,
        endSizeRandom: 0.95,
        sideSineWaveFreq: 2.2,
        sideSineWaveFreqRandom: 1.4,
        sideSineWaveMag: 0.35,
        sideSineWaveMagRandom: 0.25,
        forceField: 'None',
        nearCameraFadeOutDistance: 40,
    };
}

/**
 * Creates a floating, simmering/boiling orbital particle system (`BoilingOrbit`) that swirls
 * around the center orb while rising upward, bubbling smoothly, and dissolving cleanly into thin air.
 */
export function createBoilingParticlesElement(opts?: {
    id?: string;
    name?: string;
    colorMode?: 'single' | 'dual' | 'palette' | 'rainbow';
    palette?: string[];
    countLimit?: number;
    orbitRadius?: number;
    orbitBandWidth?: number;
    orbitAngularSpeed?: number;
    orbitRiseSpeed?: number;
    orbitRiseHeight?: number;
    orbitSwirlJitter?: number;
    orbitBeatPush?: number;
    trailLength?: number;
    particleScale?: number;
    texture?: string;
    lifetime?: number;
}): PulseParticlesElement {
    const mode = opts?.colorMode ?? 'palette';
    const palette =
        opts?.palette && opts.palette.length > 0
            ? opts.palette
            : ['#fff3b0', '#ffbe0b', '#fb5607', '#ff006e'];
    const c0 = hexToRgba(palette[0] || '#ffbe0b', 0.96);
    const c1 = hexToRgba(palette[1] || palette[0] || '#fb5607', 0.9);

    return {
        objType: 'Particles',
        id: opts?.id || `orb-boiling-particles-${Date.now().toString(36)}`,
        name: opts?.name || 'Partículas Fervendo (Subindo em Órbita)',
        visible: true,
        blendMode: 'Add',
        position: [0.5, 0.5],
        anchorX: 'unset',
        anchorY: 'unset',
        alignmentPosition: [0.5, 0.5],
        scaleIsUniform: true,
        scale: [1.0, 1.0],
        rotation: 0,
        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
        measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
        materialColorMode: mode,
        materialPalette: [...palette],
        materialGlow: 1.25,
        materialOpacity: 0.92,
        materialHueSpeed: mode === 'rainbow' ? 0.09 : 0,
        customImage: opts?.texture || 'internalres:particle_blur01',
        color: { r: 1, g: 1, b: 1, a: 0.9 },
        countLimit: opts?.countLimit ?? 260,
        particleScale: opts?.particleScale ?? 1.9,
        spawnTime: 0.015,
        mirrorX: false,
        mirrorY: false,
        perspectiveDepth: 0,
        perspectiveFov: 90,
        spawnAreaType: 'BoilingOrbit',
        orbitRadius: opts?.orbitRadius ?? 0.45,
        orbitBandWidth: opts?.orbitBandWidth ?? 0.2,
        orbitAngularSpeed: opts?.orbitAngularSpeed ?? 1.25,
        orbitRadialDrift: 0.025,
        orbitBeatPush: opts?.orbitBeatPush ?? 0.14,
        orbitRiseSpeed: opts?.orbitRiseSpeed ?? 0.46,
        orbitRiseHeight: opts?.orbitRiseHeight ?? 1.75,
        orbitSwirlJitter: opts?.orbitSwirlJitter ?? 0.72,
        vectorRelativeToCenter: false,
        useRandomVectorInstead: false,
        verticalOrientation: false,
        vectorAngle: 270,
        vectorAngleZ: 0,
        measureOverallSpeed: [{ what: 'Beat', a: 1.15, b: 1.15 }],
        speed: 80,
        speedRandom: 30,
        trailLength: opts?.trailLength ?? 0.06,
        colorFrom: c0,
        colorTo: c1,
        lifetime: opts?.lifetime ?? 3.6,
        fadeInAndOutTime: 0.45,
        gravity: [0, 0],
        velocityAngle: false,
        sizeAspectRatio: 1.0,
        startSize: 0.45,
        fadeInSize: 1.38,
        endSize: 0.28,
        endSizeRandom: 0.95,
        sideSineWaveFreq: 2.8,
        sideSineWaveFreqRandom: 1.5,
        sideSineWaveMag: 0.45,
        sideSineWaveMagRandom: 0.25,
        forceField: 'None',
        nearCameraFadeOutDistance: 40,
    };
}

/**
 * Creates an ethereal, ultra-organic floating particle field (`OrganicFloat`) powered by 2D Simplex Noise.
 * Particles drift softly through air currents (not embers!), breathe gently in glow/size, and dissolve seamlessly.
 */
export function createOrganicFloatParticlesElement(opts?: {
    id?: string;
    name?: string;
    colorMode?: 'single' | 'dual' | 'palette' | 'rainbow';
    palette?: string[];
    countLimit?: number;
    particleScale?: number;
    texture?: string;
    organicDriftStrength?: number;
    organicBreathAmount?: number;
    lifetime?: number;
}): PulseParticlesElement {
    const mode = opts?.colorMode ?? 'palette';
    const palette =
        opts?.palette && opts.palette.length > 0
            ? opts.palette
            : ['#a5f3fc', '#6ee7b7', '#c4b5fd', '#f8fafc'];
    const c0 = hexToRgba(palette[0] || '#a5f3fc', 0.85);
    const c1 = hexToRgba(palette[1] || palette[0] || '#6ee7b7', 0.78);

    return {
        objType: 'Particles',
        id: opts?.id || `orb-organic-float-${Date.now().toString(36)}`,
        name: opts?.name || 'Partículas Flutuantes Orgânicas (Névoa Viva)',
        visible: true,
        blendMode: 'Screen',
        position: [0.5, 0.5],
        anchorX: 'unset',
        anchorY: 'unset',
        alignmentPosition: [0.5, 0.5],
        scaleIsUniform: false,
        scale: [1.0, 1.0],
        rotation: 0,
        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
        measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
        materialColorMode: mode,
        materialPalette: [...palette],
        materialGlow: 1.05,
        materialOpacity: 0.78,
        materialHueSpeed: mode === 'rainbow' ? 0.04 : 0,
        customImage: opts?.texture || 'internalres:particle_blur01_more',
        color: { r: 1, g: 1, b: 1, a: 0.82 },
        countLimit: opts?.countLimit ?? 130,
        particleScale: opts?.particleScale ?? 3.6,
        spawnTime: 0.055,
        mirrorX: false,
        mirrorY: false,
        perspectiveDepth: 0,
        perspectiveFov: 90,
        spawnAreaType: 'OrganicFloat',
        organicDriftStrength: opts?.organicDriftStrength ?? 0.9,
        organicBreathAmount: opts?.organicBreathAmount ?? 0.65,
        vectorRelativeToCenter: false,
        useRandomVectorInstead: true,
        verticalOrientation: false,
        vectorAngle: 0,
        vectorAngleZ: 0,
        measureOverallSpeed: [{ what: 'Nothing', a: 0, b: 0 }],
        speed: 38,
        speedRandom: 28,
        trailLength: 0,
        colorFrom: c0,
        colorTo: c1,
        lifetime: opts?.lifetime ?? 7.8,
        fadeInAndOutTime: 1.4,
        gravity: [0, 0],
        velocityAngle: false,
        sizeAspectRatio: 1.0,
        startSize: 0.45,
        fadeInSize: 1.55,
        endSize: 0.75,
        endSizeRandom: 1.45,
        sideSineWaveFreq: 1.1,
        sideSineWaveFreqRandom: 0.8,
        sideSineWaveMag: 0,
        sideSineWaveMagRandom: 0,
        forceField: 'None',
        nearCameraFadeOutDistance: 40,
    };
}

/**
 * Creates genuine GLSL metaball / gelatin / amoeba / living synapse plasma layers:
 * - `MetaballsGoo`: Lava-lamp viscous jelly blobs merging with the center orb (`smin`)
 * - `AmoebaBlob`: Thick living spring-jiggle membrane breathing with bass/mid/treble
 * - `GooeyOrbiters`: Free chunky viscous droplets orbiting & sticking together on beats
 * - `SynapseGoo`: Floating SimplexNoise nodes linked by elastic plasma tendrils
 */
export function createGooParticlesElement(
    kind: 'MetaballsGoo' | 'AmoebaBlob' | 'GooeyOrbiters' | 'SynapseGoo',
    opts?: {
        id?: string;
        name?: string;
        colorMode?: 'single' | 'dual' | 'palette' | 'rainbow';
        palette?: string[];
        gooBlobCount?: number;
        gooViscosity?: number;
        gooRimGlow?: number;
        gooConnectDist?: number;
        orbitRadius?: number;
        orbitBandWidth?: number;
        orbitAngularSpeed?: number;
        orbitSwirlJitter?: number;
        particleScale?: number;
        countLimit?: number;
        blendMode?: 'PreMulAlpha' | 'Add' | 'Screen';
        opacity?: number;
    }
): PulseParticlesElement {
    const isMeta = kind === 'MetaballsGoo';
    const isAmoeba = kind === 'AmoebaBlob';
    const isOrbitGoo = kind === 'GooeyOrbiters';
    const palette =
        opts?.palette && opts.palette.length > 0
            ? opts.palette
            : isAmoeba
            ? ['#34d399', '#22d3ee', '#a3e635']
            : isOrbitGoo
            ? ['#fbbf24', '#fb7185', '#f97316']
            : kind === 'SynapseGoo'
            ? ['#38bdf8', '#c084fc', '#34d399']
            : ['#00f2fe', '#a855f7', '#ff2a85'];
    const c0 = hexToRgba(palette[0], opts?.opacity ?? 0.94);
    const c1 = hexToRgba(palette[1] || palette[0], opts?.opacity ?? 0.9);

    return {
        objType: 'Particles',
        id: opts?.id || `pulse-goo-${kind.toLowerCase()}-${Date.now().toString(36)}`,
        name:
            opts?.name ||
            (isMeta
                ? 'Metaballs de Gelatina (Lava Lamp)'
                : isAmoeba
                ? 'Anel Ameba Elástico (Gelatina 360°)'
                : isOrbitGoo
                ? 'Gotas Viscosas em Órbita (Gooey)'
                : 'Sinapses Vivas (Teia de Plasma)'),
        visible: true,
        blendMode: opts?.blendMode ?? (kind === 'SynapseGoo' ? 'Add' : 'PreMulAlpha'),
        position: [0.5, 0.5],
        anchorX: 'unset',
        anchorY: 'unset',
        alignmentPosition: [0.5, 0.5],
        scaleIsUniform: false,
        scale: [1.0, 1.0],
        rotation: 0,
        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
        measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
        materialColorMode: opts?.colorMode ?? 'palette',
        materialPalette: [...palette],
        materialGlow: 1.15,
        materialOpacity: opts?.opacity ?? 0.92,
        materialHueSpeed: opts?.colorMode === 'rainbow' ? 0.05 : 0,
        customImage: 'internalres:particle_blur01',
        color: { r: 1, g: 1, b: 1, a: opts?.opacity ?? 0.94 },
        countLimit: opts?.countLimit ?? (kind === 'SynapseGoo' ? 38 : 30),
        particleScale: opts?.particleScale ?? (isMeta ? 1.95 : isAmoeba ? 1.55 : isOrbitGoo ? 2.1 : 1.45),
        spawnTime: 0.08,
        mirrorX: false,
        mirrorY: false,
        perspectiveDepth: 0,
        perspectiveFov: 90,
        spawnAreaType: kind,
        orbitRadius: opts?.orbitRadius ?? (isAmoeba ? 0.42 : isOrbitGoo ? 0.56 : 0.46),
        orbitBandWidth: opts?.orbitBandWidth ?? (isOrbitGoo ? 0.22 : 0.16),
        orbitAngularSpeed: opts?.orbitAngularSpeed ?? (isOrbitGoo ? 0.95 : isAmoeba ? 0.55 : 0.85),
        orbitSwirlJitter: opts?.orbitSwirlJitter ?? 0.72,
        organicDriftStrength: 0.95,
        gooBlobCount: opts?.gooBlobCount ?? (isMeta ? 12 : isAmoeba ? 6 : 14),
        gooViscosity: opts?.gooViscosity ?? (isMeta ? 0.68 : isAmoeba ? 0.82 : 0.72),
        gooRimGlow: opts?.gooRimGlow ?? 1.12,
        gooConnectDist: opts?.gooConnectDist ?? 175,
        vectorRelativeToCenter: false,
        useRandomVectorInstead: false,
        verticalOrientation: false,
        vectorAngle: 0,
        vectorAngleZ: 0,
        measureOverallSpeed: [{ what: 'Nothing', a: 0, b: 0 }],
        speed: 45,
        speedRandom: 20,
        trailLength: 0,
        colorFrom: c0,
        colorTo: c1,
        lifetime: 6,
        fadeInAndOutTime: 0.5,
        gravity: [0, 0],
        velocityAngle: false,
        sizeAspectRatio: 1,
        startSize: 1,
        fadeInSize: 1,
        endSize: 1,
        endSizeRandom: 0,
        sideSineWaveFreq: 1,
        sideSineWaveFreqRandom: 0,
        sideSineWaveMag: 0,
        sideSineWaveMagRandom: 0,
        forceField: 'None',
        nearCameraFadeOutDistance: 40,
    };
}

/**
 * Creates high-impact creative particle & audio-reaction models:
 * `FireworksBurst`, `DnaHelix`, `MatrixRain`, `AuroraRibbons`.
 */
export function createAdvancedParticleElement(
    kind: 'FireworksBurst' | 'DnaHelix' | 'MatrixRain' | 'AuroraRibbons',
    opts?: {
        id?: string;
        name?: string;
        colorMode?: 'single' | 'dual' | 'palette' | 'rainbow';
        palette?: string[];
        audioBand?: 'All' | 'Beat' | 'Bass' | 'Mid' | 'Treble';
        countLimit?: number;
        fxDensity?: number;
        fxReach?: number;
        fxThreshold?: number;
        orbitAngularSpeed?: number;
        particleScale?: number;
        opacity?: number;
    }
): PulseParticlesElement {
    const defaults: Record<typeof kind, { name: string; palette: string[]; count: number; density: number; reach: number; speed: number; scale: number; band: 'All' | 'Beat' | 'Bass' | 'Mid' | 'Treble'; op: number }> = {
        FireworksBurst: { name: 'Fogos / Explosão no Beat', palette: ['#fef08a', '#fb923c', '#ff2a85', '#38bdf8'], count: 160, density: 34, reach: 1.05, speed: 1.0, scale: 1.8, band: 'Beat', op: 0.95 },
        DnaHelix: { name: 'Hélice DNA Dupla 3D', palette: ['#34d399', '#22d3ee', '#c084fc'], count: 32, density: 30, reach: 1.0, speed: 1.15, scale: 1.9, band: 'Mid', op: 0.9 },
        MatrixRain: { name: 'Chuva Digital (Data Stream)', palette: ['#34d399', '#22d3ee', '#a3e635'], count: 38, density: 38, reach: 1.0, speed: 0.55, scale: 1.75, band: 'Beat', op: 0.78 },
        AuroraRibbons: { name: 'Fitas Aurora (Seda Cósmica)', palette: ['#34d399', '#22d3ee', '#a855f7', '#ff2a85'], count: 18, density: 4, reach: 1.05, speed: 0.85, scale: 1.6, band: 'Bass', op: 0.85 },
    };
    const d = defaults[kind];
    const palette = opts?.palette && opts.palette.length > 0 ? opts.palette : d.palette;
    const c0 = hexToRgba(palette[0], opts?.opacity ?? d.op);
    const c1 = hexToRgba(palette[1] || palette[0], opts?.opacity ?? d.op);

    return {
        objType: 'Particles',
        id: opts?.id || `pulse-fx-${kind.toLowerCase()}-${Date.now().toString(36)}`,
        name: opts?.name || d.name,
        visible: true,
        blendMode: 'Add',
        position: [0.5, 0.5],
        anchorX: 'unset',
        anchorY: 'unset',
        alignmentPosition: [0.5, 0.5],
        scaleIsUniform: false,
        scale: [1, 1],
        rotation: 0,
        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
        measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
        measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
        materialColorMode: opts?.colorMode ?? 'palette',
        materialPalette: [...palette],
        materialGlow: 1.2,
        materialOpacity: opts?.opacity ?? d.op,
        materialHueSpeed: opts?.colorMode === 'rainbow' ? 0.05 : 0,
        audioBand: opts?.audioBand ?? d.band,
        customImage: 'internalres:particle_blur01',
        color: { r: 1, g: 1, b: 1, a: opts?.opacity ?? d.op },
        countLimit: opts?.countLimit ?? d.count,
        particleScale: opts?.particleScale ?? d.scale,
        spawnTime: 0.05,
        mirrorX: false,
        mirrorY: false,
        perspectiveDepth: 0,
        perspectiveFov: 90,
        spawnAreaType: kind,
        orbitAngularSpeed: opts?.orbitAngularSpeed ?? d.speed,
        fxDensity: opts?.fxDensity ?? d.density,
        fxReach: opts?.fxReach ?? d.reach,
        fxThreshold: opts?.fxThreshold ?? 0.34,
        vectorRelativeToCenter: false,
        useRandomVectorInstead: false,
        verticalOrientation: false,
        vectorAngle: 0,
        vectorAngleZ: 0,
        measureOverallSpeed: [{ what: 'Nothing', a: 0, b: 0 }],
        speed: 45,
        speedRandom: 20,
        trailLength: 0,
        colorFrom: c0,
        colorTo: c1,
        lifetime: 6,
        fadeInAndOutTime: 0.5,
        gravity: [0, 0],
        velocityAngle: false,
        sizeAspectRatio: 1,
        startSize: 1,
        fadeInSize: 1,
        endSize: 1,
        endSizeRandom: 0,
        sideSineWaveFreq: 1,
        sideSineWaveFreqRandom: 0,
        sideSineWaveMag: 0,
        sideSineWaveMagRandom: 0,
        forceField: 'None',
        nearCameraFadeOutDistance: 40,
    };
}

function makeCustomBarsLayer(opts: {
    id: string;
    name: string;
    shapeType: 'Circle' | 'HorizontalLine' | 'SidedPolygon';
    sides?: number;
    segType: 'Line' | 'Bars' | 'RoundBars' | 'SharpBars' | 'CapsuleBars' | 'PeakBars' | 'DualMirrorBars' | 'Oscilloscope';
    colorFrom: string;
    colorTo: string;
    palette?: string[];
    scale: [number, number];
    position?: [number, number];
    scaleIsUniform?: boolean;
    rotDeg?: number;
    rotSpeed?: number;
    heightScale: number;
    minHeightScale: number;
    maxHeightScale?: number;
    softness: number;
    barWidth?: number;
    blendMode?: 'Alpha' | 'Add' | 'Screen';
    delay?: number;
    accumDelay?: number;
    mirror?: boolean;
    beatScale?: number;
    alpha?: number;
    hueSpeed?: number;
    flipInput?: boolean;
}): PulseBarsElement {
    const a = opts.alpha ?? 0.96;
    const cFrom = hexToRgba(opts.colorFrom, a);
    const cTo = hexToRgba(opts.colorTo, a);
    return {
        objType: 'Bars',
        id: opts.id,
        name: opts.name,
        visible: true,
        blendMode: opts.blendMode ?? 'Add',
        position: opts.position ?? [0.5, 0.5],
        anchorX: 'unset',
        anchorY: 'unset',
        alignmentPosition: [0.5, 0.5],
        scaleIsUniform: opts.scaleIsUniform ?? true,
        scale: opts.scale,
        rotation: (opts.rotDeg ?? 0) / 360,
        measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
        measureScale: [{ what: 'Beat', a: opts.beatScale ?? 0.08, b: opts.beatScale ?? 0.08 }],
        measureRot:
            opts.rotSpeed && opts.rotSpeed !== 0
                ? [{ what: 'TotalTime', a: opts.rotSpeed, b: opts.rotSpeed }]
                : [{ what: 'Nothing', a: 0, b: 0 }],
        materialColorMode: opts.palette && opts.palette.length > 2 ? 'palette' : 'dual',
        materialPalette: opts.palette ?? [opts.colorFrom, opts.colorTo],
        materialGlow: 1.15,
        materialOpacity: a,
        materialHueSpeed: opts.hueSpeed ?? 0,
        audioBand: 'All',
        flipInput: opts.flipInput ?? false,
        heightScale: opts.heightScale,
        minHeightScale: opts.minHeightScale,
        maxHeightScale: opts.maxHeightScale ?? 1.0,
        shapePath: { type: opts.shapeType, radius: 1, gap: 0, sides: opts.sides ?? 6 },
        colorBlendOffset: [{ what: 'TotalTime', a: 0.04, b: 0 }],
        softness: opts.softness,
        reactionDelay: opts.delay ?? 0,
        reactionAccumulatedDelay: opts.accumDelay ?? 1,
        audioProviderIndex: 1,
        segment1: {
            type: opts.segType,
            colorFrom: cFrom,
            colorTo: cTo,
            colorFromHex: rgbaToHex(cFrom),
            colorToHex: rgbaToHex(cTo),
            fixedHeight: 0,
            barHeightMultiplier: 1,
            barWidth: opts.barWidth ?? 0.62,
            barWidthAffectedByShape: opts.shapeType === 'Circle',
            mirror: opts.mirror ?? false,
            flipEveryOther: false,
        },
        segment2: {
            type: 'None',
            colorFrom: cFrom,
            colorTo: cTo,
            colorFromHex: '#ffffff',
            colorToHex: '#ffffff',
            fixedHeight: 0,
            barHeightMultiplier: 1,
            barWidth: 1,
            barWidthAffectedByShape: false,
            mirror: false,
            flipEveryOther: false,
        },
    };
}

function createAdvancedStudioScene(opts: {
    id: string;
    name: string;
    haloColor: string;
    haloColor2: string;
    sampleOutCount?: number;
    smartOrb?: boolean;
    smartOrbIntensity?: number;
    barsLayers: PulseBarsElement[];
    goo?: PulseParticlesElement[];
    boiling?: Parameters<typeof createBoilingParticlesElement>[0];
    organic?: Parameters<typeof createOrganicFloatParticlesElement>[0];
    orbital?: Parameters<typeof createOrbitalParticlesElement>[0];
    rootExtraBars?: PulseBarsElement[];
    rgbSplit?: boolean;
    motionBlur?: boolean;
    lensFlareColor?: string;
    bgMood?: {
        dim?: number;
        blur?: number;
        shake?: number;
        tintHex?: string;
        tintStrength?: number;
        saturation?: number;
        zoom?: number;
        introFadeSec?: number;
        outroFadeSec?: number;
    };
    cinemaFx?: {
        cameraShake?: number;
        bassZoom?: number;
        godRays?: number;
        godRaysColor?: string;
        shockwave?: number;
        shockwaveColor?: string;
        glitch?: number;
        scanlines?: number;
        filmGrain?: number;
        vignette?: number;
    };
}): PulseScene {
    const base = createBasePulseScene(opts.name, opts.id);
    const ap = base.audioProviders[0];
    ap.sampleOutCount = opts.sampleOutCount ?? 96;
    ap.lowerHz = 28;
    ap.higherHz = 2600;
    ap.hzLinearFactor = 0.2;
    ap.mirrorSamples = false;
    ap.repeatSamples = 1;
    ap.smooth = 0.9;
    ap.filterRadius = 10;
    ap.filterStrength = 1.1;
    ap.lowerFreqMagnitude = 0.0;
    ap.outputMultiplier = 0.96;
    ap.beatSmooth = 0.45;
    ap.beatRangeBarFirst = 0;
    ap.beatRangeBarLast = 0.26;
    ap.beatRangeValueLower = 0.3;
    ap.beatRangeValueHigher = 22;

    base.compositions[1].elements = opts.barsLayers;

    const comp0 = base.compositions[0];
    for (const el of comp0.elements) {
        if (el.objType === 'BlurEffect') {
            el.blurRadius = 1.5;
            el.blurMultiplier = 2.4;
            el.blendMode = 'Add';
            el.blendModeContent = 'PreMulAlpha';
            el.showUnblurredContentUnder = true;
            el.showUnblurredContent = false;
            el.layer1Scale = [1.0, 1.0];
            el.layer1Color = hexToRgba(opts.haloColor, 0.56);
            el.layer2Scale = [1.045, 1.045];
            el.layer2Color = hexToRgba(opts.haloColor2, 0.26);
            el.layer3Scale = [0, 0];
        } else if (el.objType === 'Image' && el.role === 'center') {
            el.scale = [0.386, 0.386];
            el.measureScale = [{ what: 'Beat', a: opts.smartOrb ? 0.07 : 0.085, b: opts.smartOrb ? 0.07 : 0.085 }];
        } else if (el.objType === 'Image' && el.role === 'background') {
            el.color = { r: 0.92, g: 0.92, b: 0.92, a: 1 };
            el.colorTo = { r: 1, g: 1, b: 1, a: 1 };
            el.saturation = [{ what: 'Constant', a: 1.0, b: 1.0 }];
        }
    }

    const centerIdx = comp0.elements.findIndex((e) => e.objType === 'Image' && e.role === 'center');
    const insertBeforeCenter = (el: any) => {
        if (centerIdx >= 0) comp0.elements.splice(centerIdx, 0, el);
        else comp0.elements.push(el);
    };
    if (opts.goo) {
        for (const gEl of opts.goo) {
            insertBeforeCenter(gEl);
        }
    }
    if (opts.organic) {
        insertBeforeCenter(createOrganicFloatParticlesElement(opts.organic));
    }
    if (opts.boiling) {
        insertBeforeCenter(createBoilingParticlesElement(opts.boiling));
    }
    if (opts.orbital) {
        insertBeforeCenter(createOrbitalParticlesElement(opts.orbital));
    }
    if (opts.lensFlareColor) {
        insertBeforeCenter({
            objType: 'Image',
            id: `${opts.id}-lens-flare`,
            name: 'Brilho Óptico no Grave (Flare)',
            role: 'overlay',
            visible: true,
            blendMode: 'Add',
            position: [0.5, 0.5],
            anchorX: 'unset',
            anchorY: 'unset',
            alignmentPosition: [0.5, 0.5],
            scaleIsUniform: true,
            scale: [0.95, 0.95],
            rotation: 0,
            measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
            measureScale: [{ what: 'Beat', a: 0.35, b: 0.35 }],
            measureRot: [{ what: 'TotalTime', a: 0.015, b: 0.015 }],
            customImage: 'internalres:particle_blur01_more',
            color: hexToRgba(opts.lensFlareColor, 0.34),
            colorTo: hexToRgba('#ffffff', 0.45),
            measureColorBlend: [{ what: 'Beat', a: 0.7, b: 0.7 }],
            saturation: [{ what: 'Constant', a: 1, b: 1 }],
            keepAspectRatio: true,
            keepAspectRatioAndCropToFit: false,
            blurredBorder: false,
            blurEnabled: false,
            blurDivider: 4,
            blurRadius: 4,
            shape: { type: 'None', radius: 1, gap: 0, sides: 3 },
            maskImage: '',
            maskMode: 'Transparency',
            generatedAlbumArtHintForceGen: false,
            generatedAlbumArtColor: { r: 0, g: 0, b: 0, a: 1 },
        });
    }
    if (opts.motionBlur) {
        insertBeforeCenter({
            objType: 'MotionBlurEffect',
            id: `${opts.id}-mblur`,
            name: 'Motion Blur Radial no Beat',
            visible: true,
            blendMode: 'Add',
            blendModeContent: 'Add',
            position: [0.5, 0.5],
            anchorX: 'unset',
            anchorY: 'unset',
            alignmentPosition: [0.5, 0.5],
            scaleIsUniform: false,
            scale: [1, 1],
            rotation: 0,
            measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
            measureScale: [{ what: 'Beat', a: 0.08, b: 0.08 }],
            measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
            color: { r: 1, g: 1, b: 1, a: 0.42 },
            targetImage: 'composition:1',
            showUnblurredContent: false,
            showUnblurredContentUnder: false,
            blurAmountMultiplier: [{ what: 'Constant', a: 0.85, b: 0.85 }],
            motionSource: 'Manual',
            posBlurAmount: [{ what: 'Constant', a: 0.5, b: 0.5 }],
            scaleBlurAmount: [{ what: 'Constant', a: 0.42, b: 0.42 }],
            relativeMotionMode: true,
        });
    }
    if (opts.rgbSplit) {
        insertBeforeCenter({
            objType: 'RgbSplitEffect',
            id: `${opts.id}-rgbsplit`,
            name: 'Aberração RGB Sutil no Grave',
            visible: true,
            blendMode: 'Add',
            blendModeContent: 'Add',
            position: [0.5, 0.5],
            anchorX: 'unset',
            anchorY: 'unset',
            alignmentPosition: [0.5, 0.5],
            scaleIsUniform: false,
            scale: [1, 1],
            rotation: 0,
            measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
            measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
            measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
            color: { r: 1, g: 1, b: 1, a: 0.34 },
            targetImage: 'composition:1',
            showUnblurredContent: false,
            showUnblurredContentUnder: false,
            splitMultiplier: [{ what: 'Constant', a: 0.45, b: 0.45 }],
            splitAmount: [{ what: 'BeatRandomShake', a: 0.35, b: 0.35 }],
            splitColor0: hexToRgba('#ff006e', 1),
            splitColor1: hexToRgba('#00ff99', 1),
            splitColor2: hexToRgba('#00f2fe', 1),
        });
    }
    if (opts.rootExtraBars) {
        for (const bar of opts.rootExtraBars) {
            comp0.elements.push(bar);
        }
    }

    base.overrides = {
        ...DEFAULT_SCENE_OVERRIDES,
        smartOrbMode: Boolean(opts.smartOrb),
        smartOrbIntensity: opts.smartOrbIntensity ?? 1.0,
        bgDimOpacity: opts.bgMood?.dim ?? 0.85,
        bgBlurAmount: opts.bgMood?.blur ?? 2.5,
        bgBeatShakeMultiplier: opts.bgMood?.shake ?? 1.0,
        bgTintHex: opts.bgMood?.tintHex ?? '#000000',
        bgTintStrength: opts.bgMood?.tintStrength ?? 0,
        bgSaturation: opts.bgMood?.saturation ?? 1.0,
        bgZoom: opts.bgMood?.zoom ?? 1.0,
        introFadeSec: opts.bgMood?.introFadeSec ?? 0,
        outroFadeSec: opts.bgMood?.outroFadeSec ?? 0,
        cinemaCameraShake: opts.cinemaFx?.cameraShake ?? 0,
        cinemaBassZoom: opts.cinemaFx?.bassZoom ?? 0,
        cinemaGodRays: opts.cinemaFx?.godRays ?? 0,
        cinemaGodRaysColor: opts.cinemaFx?.godRaysColor ?? '#34d399',
        cinemaShockwave: opts.cinemaFx?.shockwave ?? 0,
        cinemaShockwaveColor: opts.cinemaFx?.shockwaveColor ?? '#00f2fe',
        cinemaGlitch: opts.cinemaFx?.glitch ?? 0,
        cinemaScanlines: opts.cinemaFx?.scanlines ?? 0,
        cinemaFilmGrain: opts.cinemaFx?.filmGrain ?? 0,
        cinemaVignette: opts.cinemaFx?.vignette ?? 0,
    };
    return base;
}

function createMorphingLiquidOrbScene(opts: {
    id: string;
    name: string;
    wave1: [string, string];
    wave2: [string, string];
    wave3: [string, string];
    haloColor: string;
    withParticles?: boolean;
    orbitalParticles?: {
        colorMode: 'single' | 'dual' | 'palette' | 'rainbow';
        palette: string[];
        orbitAngularSpeed?: number;
        trailLength?: number;
        countLimit?: number;
    };
}): PulseScene {
    const base = createBasePulseScene(opts.name, opts.id);

    // Tune AudioProvider for punchy, high-contrast 360° bass & beat reactivity!
    const ap = base.audioProviders[0];
    ap.sampleOutCount = 180;
    ap.lowerHz = 28;
    ap.higherHz = 950;
    ap.hzLinearFactor = 0.16;
    ap.mirrorSamples = false;
    ap.repeatSamples = 1;
    ap.starAndEndGap = 0;
    ap.smooth = 0.92;
    ap.filterRadius = 14;
    ap.filterStrength = 1.15;
    ap.lowerFreqMagnitude = 0.0;
    ap.outputMultiplier = 0.92;
    ap.beatSmooth = 0.45;
    ap.beatRangeBarFirst = 0;
    ap.beatRangeBarLast = 0.28;
    ap.beatRangeValueLower = 0.3;
    ap.beatRangeValueHigher = 22;

    const makeWave = (
        id: string,
        label: string,
        cFromHex: string,
        cToHex: string,
        heightScale: number,
        minHeightScale: number,
        maxHeightScale: number,
        softness: number,
        delay: number,
        accumDelay: number,
        rotDeg: number,
        rotSpeed: number,
        blendMode: 'Alpha' | 'Add' | 'Screen',
        alpha = 1.0,
        flipInput = false
    ): PulseBarsElement => {
        const cFrom = hexToRgba(cFromHex, alpha);
        const cTo = hexToRgba(cToHex, alpha);
        return {
            objType: 'Bars',
            id,
            name: label,
            visible: true,
            blendMode,
            position: [0.5, 0.5],
            anchorX: 'unset',
            anchorY: 'unset',
            alignmentPosition: [0.5, 0.5],
            scaleIsUniform: true,
            scale: [0.372, 0.372],
            rotation: rotDeg / 360,
            measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
            measureScale: [{ what: 'Beat', a: 0.085, b: 0.085 }],
            measureRot:
                rotSpeed !== 0
                    ? [{ what: 'TotalTime', a: rotSpeed, b: rotSpeed }]
                    : [{ what: 'Nothing', a: 0, b: 0 }],
            flipInput,
            heightScale,
            minHeightScale,
            maxHeightScale,
            shapePath: { type: 'Circle', radius: 1, gap: 0, sides: 3 },
            colorBlendOffset: [{ what: 'TotalTime', a: 0.04, b: 0 }],
            softness,
            reactionDelay: delay,
            reactionAccumulatedDelay: accumDelay,
            audioProviderIndex: 1,
            segment1: {
                type: 'Line',
                colorFrom: cFrom,
                colorTo: cTo,
                colorFromHex: rgbaToHex(cFrom),
                colorToHex: rgbaToHex(cTo),
                fixedHeight: 0,
                barHeightMultiplier: 1,
                barWidth: 1,
                barWidthAffectedByShape: false,
                mirror: false,
                flipEveryOther: false,
            },
            segment2: {
                type: 'None',
                colorFrom: cFrom,
                colorTo: cTo,
                colorFromHex: '#ffffff',
                colorToHex: '#ffffff',
                fixedHeight: 0,
                barHeightMultiplier: 1,
                barWidth: 1,
                barWidthAffectedByShape: false,
                mirror: false,
                flipEveryOther: false,
            },
        };
    };

    // Comp[1]: True Additive Multi-Wave Morphing Liquid Plasma with ZERO artificial ceiling (`maxHeightScale = 1.0`)!
    // Rests visibly around the circular rim (`minHeightScale = 0.019` -> sleek ~7px golden-green ring), then explodes fluidly outward on every kick & bass note!
    base.compositions[1].elements = [
        makeWave('orb-w1', 'Onda Morph 1 (Base Líquida)', opts.wave1[0], opts.wave1[1], 5.4, 0.017, 1.0, 15, 1, 2, 235, 0.028, 'Alpha', 1.0, false),
        makeWave('orb-w2', 'Onda Morph 2 (Fusão Aditiva)', opts.wave2[0], opts.wave2[1], 5.05, 0.015, 1.0, 13, 0, 1, 195, -0.024, 'Add', 0.98, true),
        makeWave('orb-w3', 'Onda Interna (Chama Base)', opts.wave2[0], opts.wave3[0], 3.1, 0.012, 1.0, 14, 0, 1, 210, 0.020, 'Alpha', 0.74, false),
        makeWave('orb-rim-shadow', 'Sombra 3D Interna do Orbe', '#000000', '#000000', 0.85, 0.007, 0.022, 15, 0, 0, 235, 0.028, 'Alpha', 0.56, false),
    ];

    // Comp[0]: Background + Optional Floating Particles + Tight Refined BlurEffect Aura + Center Circular Logo (`0.386` > `0.372`!)
    const comp0 = base.compositions[0];
    for (const el of comp0.elements) {
        if (el.objType === 'BlurEffect') {
            el.blurRadius = 1.45;
            el.blurMultiplier = 2.2;
            el.blendMode = 'Add';
            el.blendModeContent = 'PreMulAlpha';
            el.showUnblurredContentUnder = true;
            el.showUnblurredContent = false;
            el.layer1Scale = [1.0, 1.0];
            el.layer1Color = hexToRgba(opts.haloColor, 0.52);
            el.layer2Scale = [1.035, 1.035];
            el.layer2Color = hexToRgba(opts.wave1[0], 0.24);
            el.layer3Scale = [0, 0];
        } else if (el.objType === 'Image' && el.role === 'center') {
            el.scale = [0.386, 0.386];
            el.measureScale = [{ what: 'Beat', a: 0.085, b: 0.085 }];
        } else if (el.objType === 'Image' && el.role === 'background') {
            // Keep natural full color on user's background image by default!
            el.color = { r: 0.92, g: 0.92, b: 0.92, a: 1 };
            el.colorTo = { r: 1, g: 1, b: 1, a: 1 };
            el.saturation = [{ what: 'Constant', a: 1.0, b: 1.0 }];
        }
    }

    if (opts.withParticles) {
        // Insert subtle glowing floating embers behind the BlurEffect
        const blurIdx = comp0.elements.findIndex((e) => e.objType === 'BlurEffect');
        if (blurIdx >= 0) {
            comp0.elements.splice(blurIdx, 0, {
                objType: 'Particles',
                id: 'orb-ambient-particles',
                name: 'Partículas de Luz 3D',
                visible: true,
                blendMode: 'Add',
                position: [0.5, 0.5],
                anchorX: 'unset',
                anchorY: 'unset',
                alignmentPosition: [0.5, 0.5],
                scaleIsUniform: false,
                scale: [0.65, 0.65],
                rotation: 0,
                measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
                measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
                customImage: 'internalres:particle_circle_blur4',
                color: { r: 1, g: 1, b: 1, a: 0.85 },
                countLimit: 240,
                particleScale: 2.2,
                spawnTime: 0.025,
                mirrorX: false,
                mirrorY: false,
                perspectiveDepth: 900,
                perspectiveFov: 120,
                spawnAreaType: 'Rectangle',
                vectorRelativeToCenter: false,
                useRandomVectorInstead: false,
                verticalOrientation: false,
                vectorAngle: 270,
                vectorAngleZ: 1,
                measureOverallSpeed: [{ what: 'Beat', a: 1.4, b: 1.4 }],
                speed: 85,
                speedRandom: 45,
                trailLength: 0,
                colorFrom: hexToRgba(opts.wave1[0], 0.9),
                colorTo: hexToRgba(opts.wave2[0], 0.35),
                lifetime: 5.5,
                fadeInAndOutTime: 0.35,
                gravity: [0, 0],
                velocityAngle: true,
                sizeAspectRatio: 1,
                startSize: 0.5,
                fadeInSize: 1.6,
                endSize: 0.8,
                endSizeRandom: 1.5,
                sideSineWaveFreq: 1.6,
                sideSineWaveFreqRandom: 1.2,
                sideSineWaveMag: 0.5,
                sideSineWaveMagRandom: 0.3,
                forceField: 'Vortex',
                nearCameraFadeOutDistance: 45,
            });
        }
    }

    if (opts.orbitalParticles) {
        const centerIdx = comp0.elements.findIndex((e) => e.objType === 'Image' && e.role === 'center');
        const orbitalEl = createOrbitalParticlesElement({
            id: 'orb-center-orbital-particles',
            name:
                opts.orbitalParticles.colorMode === 'single'
                    ? 'Partículas Orbe (Cor Única)'
                    : 'Partículas Orbe (Multi-Cores)',
            colorMode: opts.orbitalParticles.colorMode,
            palette: opts.orbitalParticles.palette,
            orbitAngularSpeed: opts.orbitalParticles.orbitAngularSpeed ?? 1.38,
            trailLength: opts.orbitalParticles.trailLength ?? 0.38,
            countLimit: opts.orbitalParticles.countLimit ?? 340,
        });
        if (centerIdx >= 0) {
            comp0.elements.splice(centerIdx, 0, orbitalEl);
        } else {
            comp0.elements.push(orbitalEl);
        }
    }

    base.overrides = { ...DEFAULT_SCENE_OVERRIDES };
    return base;
}

export const PULSE_GALLERY_REVISION = 'v12.0-pulse-original-clean';

export const PULSE_PRESET_GALLERY: PulsePresetEntry[] = [
    // 0. MÚSICA CRISTÃ — ADORAÇÃO & LOUVOR CINEMATOGRÁFICO
    {
        id: 'orb-worship-gloria',
        name: 'Adoração Celestial — Luz & Ouro Sagrado',
        subtitle: 'Raios de luz dourados + 3 ondas de seda em eco suave + poeira de luz celestial + fade de cinema',
        category: 'orb',
        accent: '#fbbf24',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-worship-gloria',
                name: 'Adoração Celestial — Luz & Ouro Sagrado',
                haloColor: '#fbbf24',
                haloColor2: '#fffbeb',
                sampleOutCount: 168,
                smartOrb: true,
                smartOrbIntensity: 0.65,
                lensFlareColor: '#fde68a',
                bgMood: {
                    dim: 0.66,
                    blur: 3.8,
                    shake: 0.22,
                    tintHex: '#451a03',
                    tintStrength: 0.36,
                    saturation: 0.92,
                    zoom: 1.06,
                    introFadeSec: 1.8,
                    outroFadeSec: 2.2,
                },
                cinemaFx: {
                    godRays: 1.25,
                    godRaysColor: '#fbbf24',
                    bassZoom: 0.16,
                    vignette: 0.52,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'wsh-gloria-w1',
                        name: 'Onda Seda Dourada (Todas)',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#fffbeb',
                        colorTo: '#f59e0b',
                        palette: ['#fffbeb', '#fde68a', '#fbbf24', '#d97706'],
                        scale: [0.378, 0.378],
                        rotSpeed: 0.008,
                        heightScale: 3.9,
                        minHeightScale: 0.013,
                        softness: 18,
                        delay: 0,
                        accumDelay: 2,
                        blendMode: 'Add',
                        alpha: 0.88,
                    }),
                    makeCustomBarsLayer({
                        id: 'wsh-gloria-w2',
                        name: 'Eco Celestial Pérola (Todas)',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#fef3c7',
                        colorTo: '#fbbf24',
                        scale: [0.378, 0.378],
                        rotSpeed: -0.006,
                        heightScale: 3.4,
                        minHeightScale: 0.011,
                        softness: 22,
                        delay: 1,
                        accumDelay: 3,
                        blendMode: 'Screen',
                        alpha: 0.62,
                        flipInput: true,
                    }),
                    makeCustomBarsLayer({
                        id: 'wsh-gloria-w3',
                        name: 'Aura Âmbar Suave (Todas)',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#d97706',
                        colorTo: '#fef08a',
                        scale: [0.382, 0.382],
                        rotSpeed: 0.004,
                        heightScale: 4.3,
                        minHeightScale: 0.009,
                        softness: 24,
                        delay: 2,
                        accumDelay: 4,
                        blendMode: 'Add',
                        alpha: 0.42,
                    }),
                ],
                organic: {
                    id: 'wsh-gloria-dust',
                    name: 'Poeira de Luz Celestial',
                    colorMode: 'palette',
                    palette: ['#fffbeb', '#fef08a', '#fde68a', '#f59e0b'],
                    countLimit: 115,
                    particleScale: 3.4,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.46,
                    organicBreathAmount: 0.86,
                    lifetime: 9.6,
                },
            }),
    },
    {
        id: 'orb-louvor-amanhecer',
        name: 'Louvor & Graça — Amanhecer Azul e Ouro',
        subtitle: 'Céu azul-meia-noite + aurora de graça + raios dourados + anel completo suave',
        category: 'orb',
        accent: '#60a5fa',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-louvor-amanhecer',
                name: 'Louvor & Graça — Amanhecer Azul e Ouro',
                haloColor: '#60a5fa',
                haloColor2: '#fde68a',
                sampleOutCount: 120,
                smartOrb: true,
                smartOrbIntensity: 0.78,
                lensFlareColor: '#fef3c7',
                bgMood: {
                    dim: 0.68,
                    blur: 3.6,
                    shake: 0.3,
                    tintHex: '#172554',
                    tintStrength: 0.38,
                    saturation: 1.05,
                    zoom: 1.05,
                    introFadeSec: 1.5,
                    outroFadeSec: 2.0,
                },
                cinemaFx: {
                    godRays: 0.92,
                    godRaysColor: '#fde68a',
                    bassZoom: 0.22,
                    vignette: 0.46,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'wsh-dawn-wave',
                        name: 'Seda Celestial (Todas)',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#fffbeb',
                        colorTo: '#60a5fa',
                        palette: ['#fffbeb', '#fde68a', '#93c5fd', '#3b82f6'],
                        scale: [0.376, 0.376],
                        rotSpeed: 0.01,
                        heightScale: 3.6,
                        minHeightScale: 0.012,
                        softness: 18,
                        delay: 1,
                        accumDelay: 2,
                        blendMode: 'Screen',
                        alpha: 0.85,
                    }),
                    makeCustomBarsLayer({
                        id: 'wsh-dawn-bars',
                        name: 'Coroa de Louvor (Todas)',
                        shapeType: 'Circle',
                        segType: 'RoundBars',
                        colorFrom: '#fef3c7',
                        colorTo: '#60a5fa',
                        scale: [0.402, 0.402],
                        rotSpeed: -0.008,
                        heightScale: 3.1,
                        minHeightScale: 0.007,
                        softness: 3,
                        barWidth: 0.46,
                        blendMode: 'Add',
                        alpha: 0.72,
                    }),
                ],
                goo: [
                    createAdvancedParticleElement('AuroraRibbons', {
                        id: 'wsh-dawn-aurora',
                        name: 'Aurora do Amanhecer',
                        palette: ['#fde68a', '#93c5fd', '#e0f2fe', '#fbbf24'],
                        fxDensity: 3,
                        fxReach: 1.05,
                        orbitAngularSpeed: 0.42,
                        opacity: 0.56,
                        audioBand: 'All',
                    }),
                ],
                organic: {
                    id: 'wsh-dawn-mist',
                    name: 'Partículas de Paz Orgânicas',
                    colorMode: 'palette',
                    palette: ['#fffbeb', '#fef3c7', '#bfdbfe'],
                    countLimit: 105,
                    particleScale: 3.2,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.42,
                    organicBreathAmount: 0.82,
                    lifetime: 9.2,
                },
            }),
    },
    // 0. NEW v11.1 PARTICLE & AUDIO-REACTION SHOWCASE PRESETS!
    {
        id: 'orb-fireworks-drop',
        name: 'Fogos de Artifício — Explosão no Drop',
        subtitle: 'Explosões radiais com gravidade e rastro cometa disparadas automaticamente no Beat',
        category: 'orb',
        accent: '#fb923c',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-fireworks-drop',
                name: 'Fogos de Artifício — Explosão no Drop',
                haloColor: '#fb923c',
                haloColor2: '#ff2a85',
                sampleOutCount: 84,
                smartOrb: true,
                smartOrbIntensity: 1.15,
                bgMood: { dim: 0.62, blur: 3.4, shake: 0.7, tintHex: '#450a0a', tintStrength: 0.3, saturation: 1.2, zoom: 1.05 },
                cinemaFx: { bassZoom: 0.48, vignette: 0.45 },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'fw-caps',
                        name: 'Coroa Festiva Cápsula',
                        shapeType: 'Circle',
                        segType: 'CapsuleBars',
                        colorFrom: '#fef08a',
                        colorTo: '#ff2a85',
                        palette: ['#fef08a', '#fb923c', '#ff2a85', '#38bdf8'],
                        scale: [0.398, 0.398],
                        rotSpeed: 0.02,
                        heightScale: 4.1,
                        minHeightScale: 0.01,
                        softness: 1,
                        barWidth: 0.56,
                        blendMode: 'Add',
                    }),
                ],
                goo: [
                    createAdvancedParticleElement('FireworksBurst', {
                        id: 'fw-burst',
                        palette: ['#fef08a', '#fb923c', '#ff2a85', '#38bdf8'],
                        fxDensity: 38,
                        fxReach: 1.15,
                        fxThreshold: 0.28,
                        audioBand: 'Beat',
                    }),
                ],
            }),
    },
    {
        id: 'orb-dna-helix',
        name: 'Hélice DNA 3D — Bio-Ritmo Neon',
        subtitle: 'Dupla fita helicoidal girando em perspectiva 3D + pontes luminosas no ritmo da voz',
        category: 'orb',
        accent: '#34d399',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-dna-helix',
                name: 'Hélice DNA 3D — Bio-Ritmo Neon',
                haloColor: '#34d399',
                haloColor2: '#c084fc',
                sampleOutCount: 96,
                smartOrb: true,
                smartOrbIntensity: 1.0,
                bgMood: { dim: 0.72, blur: 3.4, shake: 0.5, tintHex: '#064e3b', tintStrength: 0.32, saturation: 1.18, zoom: 1.04 },
                cinemaFx: { vignette: 0.42 },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'dna-mirror',
                        name: 'Anel Espelhado Bio',
                        shapeType: 'Circle',
                        segType: 'DualMirrorBars',
                        colorFrom: '#34d399',
                        colorTo: '#c084fc',
                        scale: [0.415, 0.415],
                        rotSpeed: -0.02,
                        heightScale: 2.3,
                        minHeightScale: 0.008,
                        softness: 1,
                        barWidth: 0.46,
                        blendMode: 'Add',
                    }),
                ],
                goo: [
                    createAdvancedParticleElement('DnaHelix', {
                        id: 'dna-strands',
                        palette: ['#34d399', '#22d3ee', '#c084fc'],
                        fxDensity: 34,
                        fxReach: 1.05,
                        orbitAngularSpeed: 1.1,
                        audioBand: 'Mid',
                    }),
                ],
            }),
    },
    {
        id: 'orb-matrix-cyber',
        name: 'Chuva Digital — Fluxo Cyber',
        subtitle: 'Colunas de dados descendo em cascata + osciloscópio circular real + scanlines',
        category: 'orb',
        accent: '#10b981',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-matrix-cyber',
                name: 'Chuva Digital — Fluxo Cyber',
                haloColor: '#10b981',
                haloColor2: '#22d3ee',
                sampleOutCount: 112,
                smartOrb: true,
                smartOrbIntensity: 1.05,
                bgMood: { dim: 0.72, blur: 3.0, shake: 0.45, tintHex: '#022c22', tintStrength: 0.38, saturation: 1.15, zoom: 1.05 },
                cinemaFx: { scanlines: 0.45, vignette: 0.5 },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'mtx-full-bars',
                        name: 'Barras Espectro Completo (Todas)',
                        shapeType: 'Circle',
                        segType: 'RoundBars',
                        colorFrom: '#10b981',
                        colorTo: '#22d3ee',
                        scale: [0.395, 0.395],
                        rotSpeed: -0.018,
                        heightScale: 3.4,
                        minHeightScale: 0.008,
                        softness: 2,
                        barWidth: 0.48,
                        blendMode: 'Add',
                        alpha: 0.62,
                    }),
                    makeCustomBarsLayer({
                        id: 'mtx-osc',
                        name: 'Osciloscópio Cyber 360°',
                        shapeType: 'Circle',
                        segType: 'Oscilloscope',
                        colorFrom: '#34d399',
                        colorTo: '#22d3ee',
                        scale: [0.45, 0.45],
                        rotSpeed: 0.016,
                        heightScale: 3.4,
                        minHeightScale: 0.01,
                        softness: 1,
                        barWidth: 0.62,
                        blendMode: 'Add',
                    }),
                ],
                goo: [
                    createAdvancedParticleElement('MatrixRain', {
                        id: 'mtx-rain',
                        palette: ['#34d399', '#22d3ee', '#a3e635'],
                        fxDensity: 40,
                        orbitAngularSpeed: 0.58,
                        opacity: 0.78,
                    }),
                ],
            }),
    },
    {
        id: 'orb-aurora-ribbons',
        name: 'Fitas Aurora — Seda Cósmica',
        subtitle: 'Cortinas fluidas de seda luminosa atravessando o fundo com ondas graves e agudas',
        category: 'orb',
        accent: '#22d3ee',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-aurora-ribbons',
                name: 'Fitas Aurora — Seda Cósmica',
                haloColor: '#22d3ee',
                haloColor2: '#a855f7',
                sampleOutCount: 150,
                smartOrb: true,
                smartOrbIntensity: 1.0,
                bgMood: { dim: 0.68, blur: 3.6, shake: 0.4, tintHex: '#0f172a', tintStrength: 0.32, saturation: 1.2, zoom: 1.04 },
                cinemaFx: { godRays: 0.35, godRaysColor: '#22d3ee', vignette: 0.42 },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'aur-line',
                        name: 'Aura Seda Central',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#34d399',
                        colorTo: '#ff2a85',
                        palette: ['#34d399', '#22d3ee', '#a855f7', '#ff2a85'],
                        scale: [0.376, 0.376],
                        rotSpeed: 0.015,
                        heightScale: 3.9,
                        minHeightScale: 0.012,
                        softness: 16,
                        blendMode: 'Add',
                    }),
                ],
                goo: [
                    createAdvancedParticleElement('AuroraRibbons', {
                        id: 'aur-ribbons',
                        palette: ['#34d399', '#22d3ee', '#a855f7', '#ff2a85'],
                        fxDensity: 4,
                        fxReach: 1.15,
                        orbitAngularSpeed: 0.85,
                        opacity: 0.88,
                    }),
                ],
                organic: {
                    id: 'aur-mist',
                    name: 'Névoa Suave Fundo',
                    colorMode: 'palette',
                    palette: ['#a5f3fc', '#e9d5ff', '#fef08a'],
                    countLimit: 90,
                    particleScale: 3.1,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.68,
                    organicBreathAmount: 0.72,
                    lifetime: 8.4,
                },
            }),
    },
    // 0. PRO SUITE SHOWCASE — Shockwave, God Rays, Real PCM Oscilloscope & Retro VHS/Glitch!
    {
        id: 'orb-shockwave-trap',
        name: 'Shockwave Trap — Impacto no Grave',
        subtitle: 'Ondas de choque expansivas + Bass Zoom + Camera Shake + barras cápsula neon',
        category: 'orb',
        accent: '#00f2fe',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-shockwave-trap',
                name: 'Shockwave Trap — Impacto no Grave',
                haloColor: '#00f2fe',
                haloColor2: '#ff2a85',
                sampleOutCount: 84,
                smartOrb: true,
                smartOrbIntensity: 1.25,
                bgMood: {
                    dim: 0.72,
                    blur: 3.0,
                    shake: 1.1,
                    tintHex: '#0c4a6e',
                    tintStrength: 0.34,
                    saturation: 1.22,
                    zoom: 1.06,
                },
                cinemaFx: {
                    cameraShake: 0.55,
                    bassZoom: 0.85,
                    shockwave: 1.15,
                    shockwaveColor: '#00f2fe',
                    vignette: 0.45,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'sw-trap-caps',
                        name: 'Coroa Cápsula Trap',
                        shapeType: 'Circle',
                        segType: 'CapsuleBars',
                        colorFrom: '#00f2fe',
                        colorTo: '#ff2a85',
                        palette: ['#00f2fe', '#38bdf8', '#a855f7', '#ff2a85'],
                        scale: [0.398, 0.398],
                        rotSpeed: 0.024,
                        heightScale: 4.5,
                        minHeightScale: 0.01,
                        softness: 1,
                        barWidth: 0.58,
                        blendMode: 'Add',
                    }),
                    makeCustomBarsLayer({
                        id: 'sw-trap-inner',
                        name: 'Onda Sub-Grave Interna',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#38bdf8',
                        colorTo: '#c084fc',
                        scale: [0.372, 0.372],
                        rotSpeed: -0.02,
                        heightScale: 2.8,
                        minHeightScale: 0.01,
                        softness: 14,
                        blendMode: 'Add',
                        alpha: 0.55,
                    }),
                ],
                boiling: {
                    id: 'sw-trap-sparks',
                    name: 'Faíscas do Impacto',
                    colorMode: 'palette',
                    palette: ['#00f2fe', '#ffffff', '#ff2a85'],
                    countLimit: 180,
                    orbitRadius: 0.46,
                    orbitBandWidth: 0.24,
                    orbitAngularSpeed: 1.45,
                    orbitRiseSpeed: 0.48,
                    orbitRiseHeight: 1.75,
                    orbitSwirlJitter: 0.78,
                    particleScale: 2.1,
                    texture: 'internalres:particle_blur01',
                },
            }),
    },
    {
        id: 'orb-godrays-aurora',
        name: 'God Rays — Aurora Volumétrica',
        subtitle: 'Raios de luz girando atrás da logo + onda líquida suave + névoa orgânica viva',
        category: 'orb',
        accent: '#34d399',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-godrays-aurora',
                name: 'God Rays — Aurora Volumétrica',
                haloColor: '#34d399',
                haloColor2: '#a855f7',
                sampleOutCount: 150,
                smartOrb: true,
                smartOrbIntensity: 1.05,
                bgMood: {
                    dim: 0.65,
                    blur: 3.4,
                    shake: 0.45,
                    tintHex: '#065f46',
                    tintStrength: 0.32,
                    saturation: 1.15,
                    zoom: 1.05,
                },
                cinemaFx: {
                    godRays: 1.15,
                    godRaysColor: '#34d399',
                    bassZoom: 0.35,
                    vignette: 0.38,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'gr-aurora-w1',
                        name: 'Aura Aurora Esmeralda',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#34d399',
                        colorTo: '#22d3ee',
                        palette: ['#34d399', '#22d3ee', '#c084fc', '#fde047'],
                        scale: [0.376, 0.376],
                        rotSpeed: 0.016,
                        heightScale: 4.3,
                        minHeightScale: 0.014,
                        softness: 16,
                        blendMode: 'Alpha',
                    }),
                    makeCustomBarsLayer({
                        id: 'gr-aurora-w2',
                        name: 'Reflexo Violeta Suave',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#c084fc',
                        colorTo: '#34d399',
                        scale: [0.376, 0.376],
                        rotSpeed: -0.014,
                        heightScale: 3.5,
                        minHeightScale: 0.01,
                        softness: 18,
                        blendMode: 'Add',
                        alpha: 0.6,
                        flipInput: true,
                    }),
                ],
                organic: {
                    id: 'gr-aurora-mist',
                    name: 'Névoa Aurora Orgânica',
                    colorMode: 'palette',
                    palette: ['#6ee7b7', '#a5f3fc', '#e9d5ff'],
                    countLimit: 120,
                    particleScale: 3.5,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.72,
                    organicBreathAmount: 0.75,
                    lifetime: 8.5,
                },
            }),
    },
    {
        id: 'orb-oscilloscope-neon',
        name: 'Osciloscópio Neon — Sinal Real PCM',
        subtitle: 'Corda luminosa verdadeira da música em círculo 360° + osciloscópio linear na base',
        category: 'orb',
        accent: '#22d3ee',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-oscilloscope-neon',
                name: 'Osciloscópio Neon — Sinal Real PCM',
                haloColor: '#22d3ee',
                haloColor2: '#a855f7',
                sampleOutCount: 120,
                smartOrb: true,
                smartOrbIntensity: 0.95,
                bgMood: {
                    dim: 0.68,
                    blur: 3.2,
                    shake: 0.5,
                    tintHex: '#1e1b4b',
                    tintStrength: 0.38,
                    saturation: 1.18,
                    zoom: 1.05,
                },
                cinemaFx: {
                    godRays: 0.55,
                    godRaysColor: '#38bdf8',
                    shockwave: 0.6,
                    shockwaveColor: '#a855f7',
                    vignette: 0.48,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'osc-neon-circle',
                        name: 'Osciloscópio Circular 360° (PCM)',
                        shapeType: 'Circle',
                        segType: 'Oscilloscope',
                        colorFrom: '#00f2fe',
                        colorTo: '#c084fc',
                        palette: ['#00f2fe', '#34d399', '#c084fc', '#ff2a85'],
                        scale: [0.455, 0.455],
                        rotSpeed: 0.02,
                        heightScale: 3.8,
                        minHeightScale: 0.01,
                        softness: 1,
                        barWidth: 0.65,
                        blendMode: 'Add',
                    }),
                ],
                rootExtraBars: [
                    makeCustomBarsLayer({
                        id: 'osc-neon-bottom',
                        name: 'Osciloscópio Linear Base (PCM)',
                        shapeType: 'HorizontalLine',
                        segType: 'Oscilloscope',
                        position: [0.5, 0.88],
                        scaleIsUniform: false,
                        scale: [0.86, 0.14],
                        beatScale: 0,
                        heightScale: 4.5,
                        minHeightScale: 0.01,
                        softness: 1,
                        barWidth: 0.6,
                        colorFrom: '#34d399',
                        colorTo: '#22d3ee',
                        palette: ['#34d399', '#22d3ee', '#c084fc'],
                        blendMode: 'Add',
                    }),
                ],
            }),
    },
    {
        id: 'orb-vhs-glitch-cyber',
        name: 'Retro VHS & Glitch — Drop Cyber',
        subtitle: 'Glitch digital em fatias, scanlines CRT, grão de filme, vinheta e barras espelhadas',
        category: 'orb',
        accent: '#f43f5e',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-vhs-glitch-cyber',
                name: 'Retro VHS & Glitch — Drop Cyber',
                haloColor: '#f43f5e',
                haloColor2: '#00f2fe',
                sampleOutCount: 92,
                smartOrb: true,
                smartOrbIntensity: 1.25,
                bgMood: {
                    dim: 0.64,
                    blur: 2.2,
                    shake: 1.35,
                    tintHex: '#4c0519',
                    tintStrength: 0.34,
                    saturation: 1.28,
                    zoom: 1.08,
                },
                cinemaFx: {
                    cameraShake: 0.65,
                    bassZoom: 0.72,
                    glitch: 0.95,
                    scanlines: 0.72,
                    filmGrain: 0.68,
                    vignette: 0.62,
                    shockwave: 0.85,
                    shockwaveColor: '#f43f5e',
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'vhs-mirror-ring',
                        name: 'Barras Espelhadas Cyber',
                        shapeType: 'Circle',
                        segType: 'DualMirrorBars',
                        colorFrom: '#f43f5e',
                        colorTo: '#00f2fe',
                        palette: ['#f43f5e', '#fbbf24', '#00f2fe', '#c084fc'],
                        scale: [0.43, 0.43],
                        rotSpeed: 0.028,
                        heightScale: 2.9,
                        minHeightScale: 0.008,
                        softness: 1,
                        barWidth: 0.52,
                        blendMode: 'Add',
                    }),
                ],
                boiling: {
                    id: 'vhs-cyber-sparks',
                    name: 'Centelhas VHS',
                    colorMode: 'palette',
                    palette: ['#f43f5e', '#00f2fe', '#fde047'],
                    countLimit: 200,
                    orbitRadius: 0.44,
                    orbitBandWidth: 0.22,
                    orbitAngularSpeed: -1.5,
                    orbitRiseSpeed: 0.5,
                    orbitRiseHeight: 1.8,
                    orbitSwirlJitter: 0.92,
                    particleScale: 2.2,
                    texture: 'internalres:particle_blur01',
                },
            }),
    },
    // 0. NEW GLSL Gelatin / Lava Lamp Metaballs / Amoeba / Living Synapses Presets!
    {
        id: 'orb-gelatin-lava',
        name: 'Lava Lamp — Gelatina Translúcida',
        subtitle: 'Metaballs GLSL (smin) com bolhas de gelatina fundindo e se soltando do Orbe central',
        category: 'orb',
        accent: '#c084fc',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-gelatin-lava',
                name: 'Lava Lamp — Gelatina Translúcida',
                haloColor: '#a855f7',
                haloColor2: '#00f2fe',
                sampleOutCount: 120,
                smartOrb: true,
                smartOrbIntensity: 1.0,
                bgMood: {
                    dim: 0.72,
                    blur: 3.5,
                    shake: 0.55,
                    tintHex: '#581c87',
                    tintStrength: 0.34,
                    saturation: 1.15,
                    zoom: 1.05,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'lava-inner-glow',
                        name: 'Aura Líquida Interna',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#00f2fe',
                        colorTo: '#ff2a85',
                        scale: [0.372, 0.372],
                        rotSpeed: 0.02,
                        heightScale: 2.2,
                        minHeightScale: 0.012,
                        softness: 18,
                        blendMode: 'Add',
                        alpha: 0.42,
                    }),
                ],
                goo: [
                    createGooParticlesElement('MetaballsGoo', {
                        id: 'lava-metaballs',
                        name: 'Gelatina Metaballs (Lava Lamp)',
                        palette: ['#00f2fe', '#a855f7', '#ff2a85'],
                        gooBlobCount: 13,
                        gooViscosity: 0.72,
                        gooRimGlow: 1.18,
                        particleScale: 2.05,
                        orbitRadius: 0.46,
                        orbitAngularSpeed: 0.82,
                        opacity: 0.94,
                    }),
                ],
            }),
    },
    {
        id: 'orb-amoeba-jelly',
        name: 'Ameba Viva — Pulso Gelatinoso 360°',
        subtitle: 'Membrana elástica espessa de gelatina esmeralda/ciano reagindo a graves, médios e agudos',
        category: 'orb',
        accent: '#34d399',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-amoeba-jelly',
                name: 'Ameba Viva — Pulso Gelatinoso 360°',
                haloColor: '#34d399',
                haloColor2: '#22d3ee',
                sampleOutCount: 140,
                smartOrb: true,
                smartOrbIntensity: 1.15,
                bgMood: {
                    dim: 0.76,
                    blur: 3.0,
                    shake: 0.6,
                    tintHex: '#065f46',
                    tintStrength: 0.32,
                    saturation: 1.2,
                    zoom: 1.06,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'amoeba-inner-core',
                        name: 'Brilho Orgânico de Apoio',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#34d399',
                        colorTo: '#a3e635',
                        scale: [0.374, 0.374],
                        rotSpeed: -0.015,
                        heightScale: 2.0,
                        minHeightScale: 0.01,
                        softness: 16,
                        blendMode: 'Add',
                        alpha: 0.35,
                    }),
                ],
                goo: [
                    createGooParticlesElement('AmoebaBlob', {
                        id: 'amoeba-membrane',
                        name: 'Membrana Ameba Gelatinosa',
                        palette: ['#34d399', '#22d3ee', '#a3e635'],
                        gooBlobCount: 8,
                        gooViscosity: 0.85,
                        gooRimGlow: 1.22,
                        particleScale: 1.55,
                        orbitRadius: 0.43,
                        orbitAngularSpeed: 0.55,
                        opacity: 0.95,
                    }),
                ],
                organic: {
                    id: 'amoeba-mist',
                    name: 'Esporos Flutuantes Orgânicos',
                    colorMode: 'palette',
                    palette: ['#6ee7b7', '#22d3ee', '#fef08a'],
                    countLimit: 90,
                    particleScale: 3.1,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.75,
                    organicBreathAmount: 0.7,
                    lifetime: 8.2,
                },
            }),
    },
    {
        id: 'orb-gooey-orbiters',
        name: 'Gotas Viscosas — Órbita Elástica',
        subtitle: 'Gotas densas douradas/corais girando e colando umas nas outras no ritmo da música',
        category: 'orb',
        accent: '#fb923c',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-gooey-orbiters',
                name: 'Gotas Viscosas — Órbita Elástica',
                haloColor: '#fb923c',
                haloColor2: '#f43f5e',
                sampleOutCount: 120,
                smartOrb: true,
                smartOrbIntensity: 1.0,
                bgMood: {
                    dim: 0.68,
                    blur: 3.2,
                    shake: 0.65,
                    tintHex: '#9a3412',
                    tintStrength: 0.32,
                    saturation: 1.15,
                    zoom: 1.06,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'gooey-base-wave',
                        name: 'Onda Âmbar Base',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#fbbf24',
                        colorTo: '#f43f5e',
                        scale: [0.372, 0.372],
                        rotSpeed: 0.022,
                        heightScale: 4.1,
                        minHeightScale: 0.015,
                        softness: 15,
                        blendMode: 'Alpha',
                    }),
                ],
                goo: [
                    createGooParticlesElement('GooeyOrbiters', {
                        id: 'gooey-droplets',
                        name: 'Gotas Viscosas em Órbita',
                        palette: ['#fef08a', '#fb923c', '#f43f5e'],
                        gooBlobCount: 14,
                        gooViscosity: 0.78,
                        gooRimGlow: 1.16,
                        particleScale: 2.1,
                        orbitRadius: 0.56,
                        orbitBandWidth: 0.24,
                        orbitAngularSpeed: 0.92,
                        opacity: 0.93,
                    }),
                ],
            }),
    },
    {
        id: 'orb-synapse-plasma',
        name: 'Sinapses Vivas — Teia de Plasma',
        subtitle: 'Partículas orgânicas conectadas por fios elásticos de energia que esticam e arrebentam',
        category: 'orb',
        accent: '#38bdf8',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-synapse-plasma',
                name: 'Sinapses Vivas — Teia de Plasma',
                haloColor: '#38bdf8',
                haloColor2: '#a855f7',
                sampleOutCount: 84,
                smartOrb: true,
                smartOrbIntensity: 1.05,
                bgMood: {
                    dim: 0.65,
                    blur: 3.5,
                    shake: 0.5,
                    tintHex: '#0c4a6e',
                    tintStrength: 0.34,
                    saturation: 1.12,
                    zoom: 1.04,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'syn-caps',
                        name: 'Coroa Sináptica Cápsula',
                        shapeType: 'Circle',
                        segType: 'CapsuleBars',
                        colorFrom: '#38bdf8',
                        colorTo: '#c084fc',
                        palette: ['#38bdf8', '#818cf8', '#c084fc', '#34d399'],
                        scale: [0.398, 0.398],
                        rotSpeed: 0.018,
                        heightScale: 3.9,
                        minHeightScale: 0.01,
                        softness: 2,
                        barWidth: 0.55,
                        blendMode: 'Add',
                    }),
                ],
                goo: [
                    createGooParticlesElement('SynapseGoo', {
                        id: 'synapse-web',
                        name: 'Teia de Sinapses Vivas',
                        palette: ['#38bdf8', '#c084fc', '#34d399'],
                        countLimit: 40,
                        gooConnectDist: 185,
                        particleScale: 1.5,
                        blendMode: 'Add',
                        opacity: 0.88,
                    }),
                ],
            }),
    },
    {
        id: 'orb-bio-jelly-combo',
        name: 'Bio-Fluido IA — Gelatina + Ameba + Sinapses',
        subtitle: 'Showcase completo: membrana ameba, metaballs fundindo e teia sináptica ao vivo',
        category: 'orb',
        accent: '#10b981',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-bio-jelly-combo',
                name: 'Bio-Fluido IA — Gelatina + Ameba + Sinapses',
                haloColor: '#10b981',
                haloColor2: '#22d3ee',
                sampleOutCount: 128,
                smartOrb: true,
                smartOrbIntensity: 1.15,
                bgMood: {
                    dim: 0.72,
                    blur: 3.5,
                    shake: 0.65,
                    tintHex: '#047857',
                    tintStrength: 0.28,
                    saturation: 1.18,
                    zoom: 1.06,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'bio-inner-wave',
                        name: 'Pulso Vital Interno',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#34d399',
                        colorTo: '#00f2fe',
                        scale: [0.372, 0.372],
                        rotSpeed: 0.02,
                        heightScale: 2.6,
                        minHeightScale: 0.012,
                        softness: 16,
                        blendMode: 'Add',
                        alpha: 0.4,
                    }),
                ],
                goo: [
                    createGooParticlesElement('SynapseGoo', {
                        id: 'bio-synapses',
                        name: 'Sinapses de Fundo',
                        palette: ['#34d399', '#22d3ee', '#a855f7'],
                        countLimit: 32,
                        gooConnectDist: 175,
                        particleScale: 1.35,
                        blendMode: 'Add',
                        opacity: 0.62,
                    }),
                    createGooParticlesElement('MetaballsGoo', {
                        id: 'bio-lava',
                        name: 'Gelatina Metaballs IA',
                        palette: ['#34d399', '#00f2fe', '#a3e635'],
                        gooBlobCount: 12,
                        gooViscosity: 0.74,
                        gooRimGlow: 1.2,
                        particleScale: 1.9,
                        orbitRadius: 0.48,
                        orbitAngularSpeed: 0.88,
                        opacity: 0.9,
                    }),
                ],
            }),
    },
    // 0. NEW Signature Full-Scene Presets (Organic Mist, Classic Cinema & Background Moods!)
    {
        id: 'classic-gold-cinema',
        name: 'Clássico Dourado — Cinema & Bokeh',
        subtitle: 'Transforma o fundo em tom ouro quente + ondas duplas clássicas + poeira dourada + flare no grave',
        category: 'orb',
        accent: '#f59e0b',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'classic-gold-cinema',
                name: 'Clássico Dourado — Cinema & Bokeh',
                haloColor: '#f59e0b',
                haloColor2: '#fef08a',
                sampleOutCount: 128,
                smartOrb: true,
                smartOrbIntensity: 0.85,
                lensFlareColor: '#fbbf24',
                bgMood: {
                    dim: 0.68,
                    blur: 3.0,
                    shake: 0.5,
                    tintHex: '#b45309',
                    tintStrength: 0.34,
                    saturation: 1.05,
                    zoom: 1.08,
                    introFadeSec: 1.5,
                    outroFadeSec: 2.0,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'gold-ring-base',
                        name: 'Halo Dourado Clássico',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#fbbf24',
                        colorTo: '#fef08a',
                        palette: ['#fef08a', '#fbbf24', '#d97706', '#fde68a'],
                        scale: [0.372, 0.372],
                        rotSpeed: 0.015,
                        heightScale: 4.4,
                        minHeightScale: 0.014,
                        softness: 14,
                        blendMode: 'Alpha',
                    }),
                    makeCustomBarsLayer({
                        id: 'gold-round-bars',
                        name: 'Coroa Dourada Arredondada',
                        shapeType: 'Circle',
                        segType: 'RoundBars',
                        colorFrom: '#fef3c7',
                        colorTo: '#f59e0b',
                        scale: [0.402, 0.402],
                        rotSpeed: -0.012,
                        heightScale: 3.6,
                        minHeightScale: 0.008,
                        softness: 2,
                        barWidth: 0.52,
                        blendMode: 'Add',
                    }),
                ],
                organic: {
                    id: 'gold-bokeh-dust',
                    name: 'Poeira Dourada Orgânica',
                    colorMode: 'palette',
                    palette: ['#fef08a', '#fbbf24', '#fed7aa', '#ffffff'],
                    countLimit: 125,
                    particleScale: 3.5,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.65,
                    organicBreathAmount: 0.8,
                    lifetime: 8.5,
                },
            }),
    },
    {
        id: 'classic-bass-storm',
        name: 'Tempestade de Grave — Choque Completo',
        subtitle: 'Fundo dramático com tremor forte, RGB Split, Motion Blur radial, SharpBars, Peak-Hold e faíscas elétricas',
        category: 'orb',
        accent: '#e11d48',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'classic-bass-storm',
                name: 'Tempestade de Grave — Choque Completo',
                haloColor: '#e11d48',
                haloColor2: '#a855f7',
                sampleOutCount: 96,
                smartOrb: true,
                smartOrbIntensity: 1.35,
                rgbSplit: true,
                motionBlur: true,
                lensFlareColor: '#fb7185',
                bgMood: {
                    dim: 0.62,
                    blur: 2.0,
                    shake: 1.65,
                    tintHex: '#881337',
                    tintStrength: 0.36,
                    saturation: 1.25,
                    zoom: 1.12,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'storm-sharp',
                        name: 'Espinhos de Grave (Sharp)',
                        shapeType: 'Circle',
                        segType: 'SharpBars',
                        colorFrom: '#fff1f2',
                        colorTo: '#e11d48',
                        palette: ['#fff1f2', '#fb7185', '#e11d48', '#a855f7'],
                        scale: [0.395, 0.395],
                        rotSpeed: 0.032,
                        heightScale: 5.4,
                        minHeightScale: 0.01,
                        softness: 1,
                        barWidth: 0.62,
                        blendMode: 'Add',
                    }),
                    makeCustomBarsLayer({
                        id: 'storm-peak',
                        name: 'Picos Flutuantes (Peak-Hold)',
                        shapeType: 'Circle',
                        segType: 'PeakBars',
                        colorFrom: '#f43f5e',
                        colorTo: '#c084fc',
                        scale: [0.435, 0.435],
                        rotSpeed: -0.025,
                        heightScale: 3.4,
                        minHeightScale: 0.006,
                        softness: 1,
                        barWidth: 0.48,
                        blendMode: 'Add',
                        alpha: 0.78,
                        flipInput: true,
                    }),
                ],
                boiling: {
                    id: 'storm-boil-sparks',
                    name: 'Faíscas Elétricas Fervendo',
                    colorMode: 'palette',
                    palette: ['#fff1f2', '#fb7185', '#e11d48', '#a855f7'],
                    countLimit: 240,
                    orbitRadius: 0.45,
                    orbitBandWidth: 0.22,
                    orbitAngularSpeed: 1.55,
                    orbitRiseSpeed: 0.46,
                    orbitRiseHeight: 1.65,
                    orbitSwirlJitter: 0.85,
                    particleScale: 2.15,
                    texture: 'internalres:particle_blur01',
                },
            }),
    },
    {
        id: 'classic-emerald-pulse',
        name: 'IAmedeiros Signature — Pulso Esmeralda',
        subtitle: 'Identidade oficial: fundo verde-obsidiana + ondas espelhadas + névoa menta orgânica',
        category: 'orb',
        accent: '#10b981',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'classic-emerald-pulse',
                name: 'IAmedeiros Signature — Pulso Esmeralda',
                haloColor: '#10b981',
                haloColor2: '#22d3ee',
                sampleOutCount: 92,
                smartOrb: true,
                smartOrbIntensity: 1.1,
                lensFlareColor: '#34d399',
                bgMood: {
                    dim: 0.76,
                    blur: 3.0,
                    shake: 0.65,
                    tintHex: '#047857',
                    tintStrength: 0.3,
                    saturation: 1.18,
                    zoom: 1.05,
                    introFadeSec: 0.8,
                },
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'iam-mirror',
                        name: 'Anel Espelhado Esmeralda',
                        shapeType: 'Circle',
                        segType: 'DualMirrorBars',
                        colorFrom: '#10b981',
                        colorTo: '#22d3ee',
                        palette: ['#34d399', '#10b981', '#22d3ee', '#a3e635'],
                        scale: [0.43, 0.43],
                        rotSpeed: 0.02,
                        heightScale: 2.5,
                        minHeightScale: 0.008,
                        softness: 1,
                        barWidth: 0.5,
                        blendMode: 'Add',
                    }),
                    makeCustomBarsLayer({
                        id: 'iam-core-wave',
                        name: 'Onda Líquida Interna',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#34d399',
                        colorTo: '#00f2fe',
                        scale: [0.372, 0.372],
                        rotSpeed: -0.024,
                        heightScale: 4.1,
                        minHeightScale: 0.014,
                        softness: 15,
                        blendMode: 'Alpha',
                    }),
                ],
                organic: {
                    id: 'iam-mint-mist',
                    name: 'Névoa Esmeralda Orgânica',
                    colorMode: 'palette',
                    palette: ['#6ee7b7', '#22d3ee', '#fef08a'],
                    countLimit: 115,
                    particleScale: 3.4,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.78,
                    organicBreathAmount: 0.72,
                    lifetime: 8.0,
                },
            }),
    },
    {
        id: 'orb-organic-mist',
        name: 'Névoa Orgânica — IAmedeiros Zen',
        subtitle: 'Partículas suaves (Simplex Noise) flutuando livremente e sumindo de forma orgânica + Orbe Inteligente',
        category: 'orb',
        accent: '#6ee7b7',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-organic-mist',
                name: 'Névoa Orgânica — IAmedeiros Zen',
                haloColor: '#34d399',
                haloColor2: '#22d3ee',
                sampleOutCount: 160,
                smartOrb: true,
                smartOrbIntensity: 0.95,
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'org-mist-w1',
                        name: 'Onda Orgânica Esmeralda',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#34d399',
                        colorTo: '#22d3ee',
                        palette: ['#34d399', '#6ee7b7', '#22d3ee', '#818cf8'],
                        scale: [0.372, 0.372],
                        rotSpeed: 0.018,
                        heightScale: 4.4,
                        minHeightScale: 0.014,
                        softness: 16,
                        blendMode: 'Alpha',
                        delay: 1,
                        accumDelay: 2,
                    }),
                    makeCustomBarsLayer({
                        id: 'org-mist-w2',
                        name: 'Aura Translúcida',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#22d3ee',
                        colorTo: '#c4b5fd',
                        scale: [0.372, 0.372],
                        rotSpeed: -0.014,
                        heightScale: 3.8,
                        minHeightScale: 0.01,
                        softness: 18,
                        blendMode: 'Add',
                        alpha: 0.72,
                        flipInput: true,
                    }),
                ],
                organic: {
                    id: 'org-mist-particles',
                    name: 'Partículas Flutuantes Orgânicas',
                    colorMode: 'palette',
                    palette: ['#a5f3fc', '#6ee7b7', '#d8b4fe', '#f8fafc'],
                    countLimit: 135,
                    particleScale: 3.8,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.85,
                    organicBreathAmount: 0.7,
                    lifetime: 8.2,
                },
            }),
    },
    {
        id: 'orb-boiling-embers',
        name: 'Orbe Fervendo — Brasas & Vapor Orbital',
        subtitle: 'Partículas quentes girando, subindo e sumindo ao redor do Orbe + ondas líquidas de magma',
        category: 'orb',
        accent: '#fb923c',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-boiling-embers',
                name: 'Orbe Fervendo — Brasas & Vapor Orbital',
                haloColor: '#ff7b00',
                haloColor2: '#ff0055',
                sampleOutCount: 160,
                smartOrb: true,
                smartOrbIntensity: 1.0,
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'boil-ember-w1',
                        name: 'Chama Líquida Principal',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#ffbe0b',
                        colorTo: '#ff0055',
                        palette: ['#fff3b0', '#ffbe0b', '#fb5607', '#ff0055'],
                        scale: [0.372, 0.372],
                        rotDeg: 235,
                        rotSpeed: 0.03,
                        heightScale: 5.2,
                        minHeightScale: 0.018,
                        softness: 14,
                        blendMode: 'Alpha',
                        delay: 1,
                        accumDelay: 2,
                    }),
                    makeCustomBarsLayer({
                        id: 'boil-ember-w2',
                        name: 'Onda Solar Aditiva',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#ff5400',
                        colorTo: '#ffea00',
                        scale: [0.372, 0.372],
                        rotDeg: 195,
                        rotSpeed: -0.025,
                        heightScale: 4.5,
                        minHeightScale: 0.014,
                        softness: 12,
                        blendMode: 'Add',
                        alpha: 0.92,
                        flipInput: true,
                    }),
                ],
                boiling: {
                    id: 'boil-ember-particles',
                    name: 'Brasas Fervendo em Órbita',
                    colorMode: 'palette',
                    palette: ['#fff3b0', '#ffbe0b', '#fb5607', '#ff006e'],
                    countLimit: 320,
                    orbitRadius: 0.44,
                    orbitBandWidth: 0.22,
                    orbitAngularSpeed: 1.32,
                    orbitRiseSpeed: 0.4,
                    orbitRiseHeight: 1.65,
                    orbitSwirlJitter: 0.78,
                    orbitBeatPush: 0.14,
                    particleScale: 2.35,
                    texture: 'internalres:particle_blur01',
                    lifetime: 3.6,
                },
            }),
    },
    {
        id: 'orb-boiling-cyan-bubbles',
        name: 'Orbe Efervescente — Bolhas Neon Ciano',
        subtitle: 'Bolhas luminosas subindo em espiral + Coroa de barras cápsula 360° + Orbe Inteligente',
        category: 'orb',
        accent: '#00f2fe',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-boiling-cyan-bubbles',
                name: 'Orbe Efervescente — Bolhas Neon Ciano',
                haloColor: '#00f2fe',
                haloColor2: '#a855f7',
                sampleOutCount: 84,
                smartOrb: true,
                smartOrbIntensity: 1.05,
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'bubble-aura',
                        name: 'Aura Líquida de Base',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#0ea5e9',
                        colorTo: '#a855f7',
                        scale: [0.372, 0.372],
                        rotSpeed: 0.02,
                        heightScale: 3.2,
                        minHeightScale: 0.012,
                        softness: 14,
                        blendMode: 'Add',
                        alpha: 0.5,
                    }),
                    makeCustomBarsLayer({
                        id: 'bubble-capsule-ring',
                        name: 'Coroa de Cápsulas Neon',
                        shapeType: 'Circle',
                        segType: 'CapsuleBars',
                        colorFrom: '#00f2fe',
                        colorTo: '#c084fc',
                        palette: ['#00f2fe', '#38bdf8', '#818cf8', '#e879f9'],
                        scale: [0.398, 0.398],
                        rotSpeed: -0.028,
                        heightScale: 4.4,
                        minHeightScale: 0.01,
                        softness: 2,
                        barWidth: 0.58,
                        blendMode: 'Add',
                        hueSpeed: 0.04,
                    }),
                ],
                boiling: {
                    id: 'bubble-particles',
                    name: 'Bolhas Efervescentes Orbitais',
                    colorMode: 'palette',
                    palette: ['#67e8f9', '#38bdf8', '#a855f7', '#34d399'],
                    countLimit: 300,
                    orbitRadius: 0.45,
                    orbitBandWidth: 0.24,
                    orbitAngularSpeed: -1.15,
                    orbitRiseSpeed: 0.36,
                    orbitRiseHeight: 1.7,
                    orbitSwirlJitter: 0.85,
                    orbitBeatPush: 0.13,
                    particleScale: 2.4,
                    texture: 'internalres:particle_blur01',
                    lifetime: 3.9,
                },
            }),
    },
    {
        id: 'orb-intelligent-core',
        name: 'Orbe Inteligente — Núcleo Adaptativo',
        subtitle: 'Respira e inclina com graves, médios e agudos + Peak-Hold + partículas fervendo suaves',
        category: 'orb',
        accent: '#34d399',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'orb-intelligent-core',
                name: 'Orbe Inteligente — Núcleo Adaptativo',
                haloColor: '#34d399',
                haloColor2: '#00f2fe',
                sampleOutCount: 72,
                smartOrb: true,
                smartOrbIntensity: 1.25,
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'smart-peak-outer',
                        name: 'Espectro Peak-Hold Inteligente',
                        shapeType: 'Circle',
                        segType: 'PeakBars',
                        colorFrom: '#34d399',
                        colorTo: '#00f2fe',
                        palette: ['#34d399', '#22d3ee', '#facc15', '#c084fc'],
                        scale: [0.405, 0.405],
                        rotSpeed: 0.022,
                        heightScale: 4.5,
                        minHeightScale: 0.008,
                        softness: 1,
                        barWidth: 0.56,
                        blendMode: 'Add',
                        hueSpeed: 0.03,
                    }),
                    makeCustomBarsLayer({
                        id: 'smart-inner-wave',
                        name: 'Onda Harmônica Interna',
                        shapeType: 'Circle',
                        segType: 'Line',
                        colorFrom: '#a3ff00',
                        colorTo: '#00f2fe',
                        scale: [0.376, 0.376],
                        rotSpeed: -0.03,
                        heightScale: 3.6,
                        minHeightScale: 0.012,
                        softness: 12,
                        blendMode: 'Add',
                        alpha: 0.78,
                        flipInput: true,
                    }),
                ],
                boiling: {
                    id: 'smart-boil-sparks',
                    name: 'Energia Flutuante Adaptativa',
                    colorMode: 'palette',
                    palette: ['#34d399', '#00f2fe', '#facc15'],
                    countLimit: 260,
                    orbitRadius: 0.46,
                    orbitBandWidth: 0.2,
                    orbitAngularSpeed: 1.05,
                    orbitRiseSpeed: 0.34,
                    orbitRiseHeight: 1.6,
                    orbitSwirlJitter: 0.62,
                    particleScale: 2.2,
                    texture: 'internalres:particle_blur01',
                },
            }),
    },
    {
        id: 'bars-capsule-crown',
        name: 'Coroa de Cápsulas Neon — 360°',
        subtitle: 'Barras em cápsula dupla arredondada + órbita cintilante + Orbe Inteligente',
        category: 'orb',
        accent: '#e879f9',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'bars-capsule-crown',
                name: 'Coroa de Cápsulas Neon — 360°',
                haloColor: '#e879f9',
                haloColor2: '#22d3ee',
                sampleOutCount: 76,
                smartOrb: true,
                smartOrbIntensity: 0.9,
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'cap-crown-main',
                        name: 'Barras Cápsula 360°',
                        shapeType: 'Circle',
                        segType: 'CapsuleBars',
                        colorFrom: '#22d3ee',
                        colorTo: '#f472b6',
                        palette: ['#00f2fe', '#a855f7', '#ff2a85', '#ffbe0b'],
                        scale: [0.402, 0.402],
                        rotSpeed: 0.018,
                        heightScale: 4.9,
                        minHeightScale: 0.012,
                        softness: 1,
                        barWidth: 0.62,
                        blendMode: 'Add',
                    }),
                    makeCustomBarsLayer({
                        id: 'cap-crown-mirror',
                        name: 'Eco Espelhado Cápsula',
                        shapeType: 'Circle',
                        segType: 'DualMirrorBars',
                        colorFrom: '#f472b6',
                        colorTo: '#22d3ee',
                        scale: [0.56, 0.56],
                        rotSpeed: -0.016,
                        heightScale: 1.85,
                        minHeightScale: 0.006,
                        softness: 2,
                        barWidth: 0.34,
                        blendMode: 'Add',
                        alpha: 0.62,
                        flipInput: true,
                    }),
                ],
                orbital: {
                    id: 'cap-crown-orbit',
                    name: 'Partículas Orbitais Arco-Íris',
                    colorMode: 'rainbow',
                    palette: ['#00f2fe', '#e879f9', '#facc15'],
                    countLimit: 180,
                    orbitRadius: 0.52,
                    orbitBandWidth: 0.16,
                    orbitAngularSpeed: 1.2,
                    trailLength: 0.22,
                    particleScale: 1.75,
                },
            }),
    },
    {
        id: 'bars-peak-cyber-reactor',
        name: 'Reator Cyber — Peak-Hold & Hexágono',
        subtitle: 'Hexágono rotativo DualMirror + barras Peak-Hold com pontas flutuantes + faíscas fervendo',
        category: 'orb',
        accent: '#f43f5e',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'bars-peak-cyber-reactor',
                name: 'Reator Cyber — Peak-Hold & Hexágono',
                haloColor: '#f43f5e',
                haloColor2: '#00f2fe',
                sampleOutCount: 78,
                smartOrb: true,
                smartOrbIntensity: 1.15,
                rgbSplit: true,
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'reactor-hex',
                        name: 'Hexágono Reativo DualMirror',
                        shapeType: 'SidedPolygon',
                        sides: 6,
                        segType: 'DualMirrorBars',
                        colorFrom: '#f43f5e',
                        colorTo: '#00f2fe',
                        scale: [0.54, 0.54],
                        rotSpeed: -0.032,
                        heightScale: 2.3,
                        minHeightScale: 0.006,
                        softness: 1,
                        barWidth: 0.48,
                        blendMode: 'Add',
                        alpha: 0.82,
                    }),
                    makeCustomBarsLayer({
                        id: 'reactor-peak-ring',
                        name: 'Anel Peak-Hold Cyber',
                        shapeType: 'Circle',
                        segType: 'PeakBars',
                        colorFrom: '#ff006e',
                        colorTo: '#00f2fe',
                        palette: ['#ff006e', '#fb5607', '#ffbe0b', '#00f2fe'],
                        scale: [0.398, 0.398],
                        rotSpeed: 0.025,
                        heightScale: 4.3,
                        minHeightScale: 0.008,
                        softness: 1,
                        barWidth: 0.58,
                        blendMode: 'Add',
                    }),
                ],
                boiling: {
                    id: 'reactor-boil-sparks',
                    name: 'Faíscas Elétricas Fervendo',
                    colorMode: 'dual',
                    palette: ['#ff006e', '#00f2fe'],
                    countLimit: 280,
                    orbitRadius: 0.46,
                    orbitBandWidth: 0.22,
                    orbitAngularSpeed: 1.65,
                    orbitRiseSpeed: 0.44,
                    orbitRiseHeight: 1.6,
                    orbitSwirlJitter: 0.82,
                    particleScale: 2.25,
                    texture: 'internalres:particle_blur01',
                },
            }),
    },
    {
        id: 'bars-prism-horizon',
        name: 'Horizonte Prisma — Barras Espelhadas',
        subtitle: 'Equalizador horizontal DualMirror + Peak-Hold no rodapé + Orbe Inteligente central',
        category: 'orb',
        accent: '#38bdf8',
        buildScene: () =>
            createAdvancedStudioScene({
                id: 'bars-prism-horizon',
                name: 'Horizonte Prisma — Barras Espelhadas',
                haloColor: '#38bdf8',
                haloColor2: '#10b981',
                sampleOutCount: 72,
                smartOrb: true,
                smartOrbIntensity: 1.0,
                barsLayers: [
                    makeCustomBarsLayer({
                        id: 'prism-orb-ring',
                        name: 'Aura Circular Minimal',
                        shapeType: 'Circle',
                        segType: 'CapsuleBars',
                        colorFrom: '#38bdf8',
                        colorTo: '#34d399',
                        scale: [0.392, 0.392],
                        rotSpeed: 0.02,
                        heightScale: 2.8,
                        minHeightScale: 0.008,
                        softness: 2,
                        barWidth: 0.44,
                        blendMode: 'Add',
                        alpha: 0.88,
                    }),
                ],
                rootExtraBars: [
                    makeCustomBarsLayer({
                        id: 'prism-bottom-mirror',
                        name: 'Horizonte Espelhado Prisma',
                        shapeType: 'HorizontalLine',
                        segType: 'DualMirrorBars',
                        position: [0.5, 0.86],
                        scaleIsUniform: false,
                        scale: [0.88, 0.14],
                        beatScale: 0.01,
                        heightScale: 2.6,
                        minHeightScale: 0.004,
                        maxHeightScale: 0.14,
                        softness: 1,
                        barWidth: 0.56,
                        colorFrom: '#38bdf8',
                        colorTo: '#34d399',
                        palette: ['#38bdf8', '#818cf8', '#e879f9', '#34d399'],
                        blendMode: 'Add',
                        alpha: 0.94,
                    }),
                ],
                boiling: {
                    id: 'prism-boil-dust',
                    name: 'Poeira Prismática Flutuante',
                    colorMode: 'palette',
                    palette: ['#38bdf8', '#34d399', '#e879f9'],
                    countLimit: 260,
                    orbitRadius: 0.44,
                    orbitBandWidth: 0.22,
                    orbitAngularSpeed: -0.95,
                    orbitRiseSpeed: 0.35,
                    orbitRiseHeight: 1.65,
                    orbitSwirlJitter: 0.65,
                    particleScale: 2.25,
                    texture: 'internalres:particle_blur01',
                },
            }),
    },

    // 1. Signature Morphing Multi-Wave Liquid Orbs + Swirling Center Orbital Particle Orbs
    {
        id: 'orb-morph-tropical-gold',
        name: 'Orbe Morph Líquido — Ouro, Verde & Rubi',
        subtitle: 'Ondas líquidas aditivas em morph contínuo 360°',
        category: 'orb',
        accent: '#a3e635',
        buildScene: () =>
            createMorphingLiquidOrbScene({
                id: 'orb-morph-tropical-gold',
                name: 'Orbe Morph Líquido — Ouro, Verde & Rubi',
                wave1: ['#22ff14', '#a3ff00'], // Lime-Green
                wave2: ['#ff2a00', '#ff8800'], // Ruby-Orange (Green + Red = Pure Golden Yellow overlap!)
                wave3: ['#ffee00', '#88ff00'], // Bright Gold highlight
                haloColor: '#84cc16',
                withParticles: false,
            }),
    },
    {
        id: 'orb-vortex-particles-multi',
        name: 'Orbe Vórtice de Partículas — Multi-Cores',
        subtitle: 'Partículas luminosas multi-cores girando 360° em órbita central + Ondas Morph líquidas',
        category: 'orb',
        accent: '#facc15',
        buildScene: () =>
            createMorphingLiquidOrbScene({
                id: 'orb-vortex-particles-multi',
                name: 'Orbe Vórtice de Partículas — Multi-Cores',
                wave1: ['#22ff14', '#a3ff00'],
                wave2: ['#ff2a00', '#ff8800'],
                wave3: ['#ffee00', '#00f2fe'],
                haloColor: '#a3e635',
                withParticles: false,
                orbitalParticles: {
                    colorMode: 'palette',
                    palette: ['#22ff14', '#ffee00', '#ff2a5f', '#00f2fe', '#c084fc'],
                    orbitAngularSpeed: 1.45,
                    trailLength: 0.18,
                    countLimit: 200,
                },
            }),
    },
    {
        id: 'orb-vortex-particles-single',
        name: 'Orbe Vórtice Estelar — Cor Única Dourada',
        subtitle: 'Anel de partículas monocromáticas em ouro puro girando ao redor do centro circular',
        category: 'orb',
        accent: '#fbbf24',
        buildScene: () =>
            createMorphingLiquidOrbScene({
                id: 'orb-vortex-particles-single',
                name: 'Orbe Vórtice Estelar — Cor Única Dourada',
                wave1: ['#ffb703', '#ffd166'],
                wave2: ['#fb8500', '#ffea00'],
                wave3: ['#fff3b0', '#ffb703'],
                haloColor: '#fbbf24',
                withParticles: false,
                orbitalParticles: {
                    colorMode: 'single',
                    palette: ['#ffd60a'],
                    orbitAngularSpeed: -1.28,
                    trailLength: 0.2,
                    countLimit: 185,
                },
            }),
    },
    {
        id: 'orb-morph-neon-pulse',
        name: 'Orbe Morph Líquido — Neon Cyan & Magenta',
        subtitle: 'Ondas líquidas orgânicas multicamadas + partículas 3D em vórtice',
        category: 'orb',
        accent: '#00f2fe',
        buildScene: () =>
            createMorphingLiquidOrbScene({
                id: 'orb-morph-neon-pulse',
                name: 'Orbe Morph Líquido — Neon Cyan & Magenta',
                wave1: ['#00f2fe', '#00ff88'],
                wave2: ['#ff0080', '#7928ca'],
                wave3: ['#38bdf8', '#c084fc'],
                haloColor: '#22d3ee',
                withParticles: true,
            }),
    },
    {
        id: 'orb-morph-solar-fire',
        name: 'Orbe Morph Líquido — Solar Fire',
        subtitle: 'Plasma líquido incandescente Âmbar, Rubi & Violeta',
        category: 'orb',
        accent: '#f97316',
        buildScene: () =>
            createMorphingLiquidOrbScene({
                id: 'orb-morph-solar-fire',
                name: 'Orbe Morph Líquido — Solar Fire',
                wave1: ['#ff1e00', '#ff7b00'],
                wave2: ['#ff006e', '#ffbe0b'],
                wave3: ['#fde047', '#fb923c'],
                haloColor: '#fb923c',
                withParticles: true,
            }),
    },

];
