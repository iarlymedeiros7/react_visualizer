/**
 * Native IAmedeiros Pulse `.viz` Scene Graph Schema & Parser.
 * Executes official `preset.json`..`preset.json` and community `.viz` files losslessly.
 */

export type PulseBlendMode = 'Alpha' | 'PreMulAlpha' | 'Screen' | 'Add' | 'AddAlpha';

export type PulseMaterialColorMode = 'single' | 'dual' | 'palette' | 'rainbow';

export type PulseAudioBand = 'All' | 'Beat' | 'Bass' | 'Mid' | 'Treble';

export interface RGBA {
    r: number; // 0..1
    g: number; // 0..1
    b: number; // 0..1
    a: number; // 0..1
}

export interface PulseMeasureTerm {
    what: string;
    a: number;
    b: number;
}

export type PulseMeasureExpr = PulseMeasureTerm[];

export interface PulseElementTransform {
    visible: boolean;
    blendMode: PulseBlendMode;
    position: [number, number];
    anchorX: 'unset' | 'start' | 'center' | 'end';
    anchorY: 'unset' | 'start' | 'center' | 'end';
    alignmentPosition: [number, number];
    scaleIsUniform: boolean;
    scale: [number, number];
    rotation: number; // revolutions (0..1) or degrees (normalized in parser)
    measurePos: PulseMeasureExpr;
    measureScale: PulseMeasureExpr;
    measureRot: PulseMeasureExpr;
    // Universal Material Color & Emission Overrides (works on every component type!)
    materialColorMode?: PulseMaterialColorMode;
    materialPalette?: string[];
    materialGlow?: number;
    materialOpacity?: number;
    materialHueSpeed?: number;
    // Per-Layer Frequency Band Reactivity ('Beat' | 'Bass' | 'Mid' | 'Treble')
    audioBand?: PulseAudioBand;
}

export interface PulseAudioProviderElement {
    objType: 'AudioProvider';
    id: string;
    name: string;
    sampleProvider: 'Spectrum' | 'Spectrum2' | 'Waveform';
    sampleOutCount: number;
    lowerHz: number;
    higherHz: number;
    hzLinearFactor: number;
    freqShift: number;
    mirrorSamples: boolean;
    repeatSamples: number;
    starAndEndGap: number;
    smooth: number;
    filterRadius: number;
    filterStrength: number;
    beatSmooth: number;
    beatRangeBarFirst: number;
    beatRangeBarLast: number;
    beatRangeValueLower: number;
    beatRangeValueHigher: number;
    lowerFreqMagnitude: number; // A-weight strength
    outputMultiplier: number;
}

export interface PulseShapePath {
    type: 'Circle' | 'HorizontalLine' | 'SidedPolygon' | 'Letter' | 'Year' | 'None';
    radius: number;
    gap: number;
    sides: number;
}

export interface PulseSegmentConfig {
    type: 'None' | 'Line' | 'Bars' | 'RoundBars' | 'SharpBars' | 'CapsuleBars' | 'PeakBars' | 'DualMirrorBars' | 'Oscilloscope';
    colorFrom: RGBA;
    colorTo: RGBA;
    colorFromHex: string;
    colorToHex: string;
    fixedHeight: number;
    barHeightMultiplier: number;
    barWidth: number;
    barWidthAffectedByShape: boolean;
    mirror: boolean;
    flipEveryOther: boolean;
}

export interface PulseBarsElement extends PulseElementTransform {
    objType: 'Bars';
    id: string;
    name: string;
    flipInput: boolean;
    heightScale: number;
    minHeightScale: number;
    maxHeightScale: number;
    shapePath: PulseShapePath;
    colorBlendOffset: PulseMeasureExpr;
    softness: number;
    reactionDelay: number;
    reactionAccumulatedDelay: number;
    audioProviderIndex: number;
    segment1: PulseSegmentConfig;
    segment2: PulseSegmentConfig;
}

export interface PulseImageElement extends PulseElementTransform {
    objType: 'Image';
    id: string;
    name: string;
    role: 'background' | 'center' | 'composition' | 'internal' | 'overlay';
    customImage: string; // '', 'internalres:*', 'composition:N', or dataURL
    keepAspectRatio: boolean;
    keepAspectRatioAndCropToFit: boolean;
    blurredBorder: boolean;
    color: RGBA;
    colorTo: RGBA;
    measureColorBlend: PulseMeasureExpr;
    saturation: PulseMeasureExpr;
    blurEnabled: boolean;
    blurDivider: number;
    blurRadius: number;
    shape: PulseShapePath;
    maskImage: string;
    maskMode: string;
    generatedAlbumArtHintForceGen: boolean;
    generatedAlbumArtColor: RGBA;
}

export interface PulseBlurEffectElement extends PulseElementTransform {
    objType: 'BlurEffect';
    id: string;
    name: string;
    blendModeContent: PulseBlendMode;
    color: RGBA;
    sourceCompositionIndex: number;
    maskImage: string;
    blurRadius: number;
    blurMultiplier: number;
    showUnblurredContent: boolean;
    showUnblurredContentUnder: boolean;
    layer1Scale: [number, number];
    layer2Scale: [number, number];
    layer3Scale: [number, number];
    layer1Color: RGBA;
    layer2Color: RGBA;
    layer3Color: RGBA;
}

export interface PulseParticlesElement extends PulseElementTransform {
    objType: 'Particles';
    id: string;
    name: string;
    customImage: string;
    color: RGBA;
    countLimit: number;
    particleScale: number;
    spawnTime: number;
    mirrorX: boolean;
    mirrorY: boolean;
    perspectiveDepth: number;
    perspectiveFov: number;
    spawnAreaType:
        | 'Rectangle'
        | 'HorizontalLine'
        | 'Circle'
        | 'CircleOrbit'
        | 'BoilingOrbit'
        | 'OrganicFloat'
        | 'MetaballsGoo'
        | 'AmoebaBlob'
        | 'GooeyOrbiters'
        | 'SynapseGoo'
        | 'FireworksBurst'
        | 'DnaHelix'
        | 'MatrixRain'
        | 'AuroraRibbons';
    orbitRadius?: number;
    orbitBandWidth?: number;
    orbitAngularSpeed?: number;
    orbitRadialDrift?: number;
    orbitBeatPush?: number;
    orbitRiseSpeed?: number;
    orbitRiseHeight?: number;
    orbitSwirlJitter?: number;
    organicDriftStrength?: number;
    organicBreathAmount?: number;
    gooViscosity?: number;
    gooBlobCount?: number;
    gooRimGlow?: number;
    gooConnectDist?: number;
    fxDensity?: number; // Arms / bolts / columns / ribbons / rungs count
    fxReach?: number;   // Spread / radius multiplier (0.5 .. 2.0)
    fxThreshold?: number; // Audio peak trigger sensitivity (0.1 .. 1.0)
    vectorRelativeToCenter: boolean;
    useRandomVectorInstead: boolean;
    verticalOrientation: boolean;
    vectorAngle: number;
    vectorAngleZ: number;
    measureOverallSpeed: PulseMeasureExpr;
    speed: number;
    speedRandom: number;
    trailLength: number;
    colorFrom: RGBA;
    colorTo: RGBA;
    lifetime: number;
    fadeInAndOutTime: number;
    gravity: [number, number];
    velocityAngle: boolean;
    sizeAspectRatio: number;
    startSize: number;
    fadeInSize: number;
    endSize: number;
    endSizeRandom: number;
    sideSineWaveFreq: number;
    sideSineWaveFreqRandom: number;
    sideSineWaveMag: number;
    sideSineWaveMagRandom: number;
    forceField: 'None' | 'Vortex';
    nearCameraFadeOutDistance: number;
}

export interface PulseMotionBlurEffectElement extends PulseElementTransform {
    objType: 'MotionBlurEffect';
    id: string;
    name: string;
    blendModeContent: PulseBlendMode;
    color: RGBA;
    targetImage: string;
    showUnblurredContent: boolean;
    showUnblurredContentUnder: boolean;
    blurAmountMultiplier: PulseMeasureExpr;
    motionSource: 'EffectTransform' | 'Manual';
    posBlurAmount: PulseMeasureExpr;
    scaleBlurAmount: PulseMeasureExpr;
    relativeMotionMode: boolean;
}

export interface PulseRgbSplitEffectElement extends PulseElementTransform {
    objType: 'RgbSplitEffect';
    id: string;
    name: string;
    blendModeContent: PulseBlendMode;
    color: RGBA;
    targetImage: string;
    showUnblurredContent: boolean;
    showUnblurredContentUnder: boolean;
    splitMultiplier: PulseMeasureExpr;
    splitAmount: PulseMeasureExpr;
    splitColor0: RGBA;
    splitColor1: RGBA;
    splitColor2: RGBA;
}

export interface PulseMirrorEffectElement extends PulseElementTransform {
    objType: 'MirrorEffect';
    id: string;
    name: string;
    targetImage: string;
    mirrorMode: 'Horizontal' | 'Vertical' | 'HorizontalAndVertical';
    flipMirror: boolean;
    color: RGBA;
}

export interface PulseTextElement extends PulseElementTransform {
    objType: 'Text';
    id: string;
    name: string;
    text: string;
    color: RGBA;
    fontSize: number;
}

export type PulseSceneElement =
    | PulseAudioProviderElement
    | PulseBarsElement
    | PulseImageElement
    | PulseBlurEffectElement
    | PulseParticlesElement
    | PulseMotionBlurEffectElement
    | PulseRgbSplitEffectElement
    | PulseMirrorEffectElement
    | PulseTextElement;

export interface PulseComposition {
    index: number;
    elements: PulseSceneElement[];
}

export interface PulseScene {
    id: string;
    name: string;
    templateNumber?: number;
    compositions: PulseComposition[];
    audioProviders: PulseAudioProviderElement[];
    // Global user-friendly Studio overrides (applied cleanly on top of the native .viz graph!)
    overrides: {
        orbScaleMultiplier: number;
        orbBeatBounceMultiplier: number;
        waveHeightMultiplier: number;
        waveSoftnessOffset: number;
        glowIntensityMultiplier: number;
        bgDimOpacity: number;
        bgBlurAmount: number;
        bgBeatShakeMultiplier: number;
        bgTintHex?: string;
        bgTintStrength?: number;
        bgSaturation?: number;
        bgZoom: number;
        bgOffsetX: number;
        bgOffsetY: number;
        bgRotationDeg: number;
        bgFitMode: 'cover' | 'contain' | 'stretch';
        bgBlurredBorder?: boolean;
        bgChromaKeyHex?: string; // '' = off, '#00ff00' green, '#0000ff' blue, '#000000' black
        bgVideoSpeed?: number;
        bgVideoLoop?: boolean;
        introFadeSec?: number;
        outroFadeSec?: number;
        // Global Cinema, Camera & Atmospheric FX
        cinemaCameraShake?: number;
        cinemaBassZoom?: number;
        cinemaGodRays?: number;
        cinemaGodRaysColor?: string;
        cinemaShockwave?: number;
        cinemaShockwaveColor?: string;
        cinemaGlitch?: number;
        cinemaScanlines?: number;
        cinemaFilmGrain?: number;
        cinemaVignette?: number;
        centerCircularMask: boolean;
        centerImgZoom: number;
        centerImgOffsetX: number;
        centerImgOffsetY: number;
        centerImgRotationDeg: number;
        showCenterBorder: boolean;
        centerBorderWidth: number;
        centerBorderColor: string;
        smartOrbMode?: boolean;
        smartOrbIntensity?: number;
        customTitle: string;
        customArtist: string;
        showTextElements: boolean;
    };
}

export const DEFAULT_SCENE_OVERRIDES: PulseScene['overrides'] = {
    orbScaleMultiplier: 1.0,
    orbBeatBounceMultiplier: 1.0,
    waveHeightMultiplier: 1.0,
    waveSoftnessOffset: 0,
    glowIntensityMultiplier: 1.0,
    bgDimOpacity: 1.0,
    bgBlurAmount: 0,
    bgBeatShakeMultiplier: 1.0,
    bgTintHex: '#000000',
    bgTintStrength: 0,
    bgSaturation: 1.0,
    bgZoom: 1.0,
    bgOffsetX: 0.0,
    bgOffsetY: 0.0,
    bgRotationDeg: 0,
    bgFitMode: 'cover',
    bgBlurredBorder: true,
    bgChromaKeyHex: '',
    bgVideoSpeed: 1.0,
    bgVideoLoop: true,
    introFadeSec: 0,
    outroFadeSec: 0,
    cinemaCameraShake: 0,
    cinemaBassZoom: 0,
    cinemaGodRays: 0,
    cinemaGodRaysColor: '#34d399',
    cinemaShockwave: 0,
    cinemaShockwaveColor: '#00f2fe',
    cinemaGlitch: 0,
    cinemaScanlines: 0,
    cinemaFilmGrain: 0,
    cinemaVignette: 0,
    centerCircularMask: true,
    centerImgZoom: 1.0,
    centerImgOffsetX: 0.0,
    centerImgOffsetY: 0.0,
    centerImgRotationDeg: 0,
    showCenterBorder: false,
    centerBorderWidth: 2.5,
    centerBorderColor: '#ffffff',
    smartOrbMode: false,
    smartOrbIntensity: 1.0,
    customTitle: '',
    customArtist: '',
    showTextElements: true,
};

// ---------------- UNWRAPPING & COLOR UTILITIES ----------------

function unwrapNode(raw: any): any {
    if (raw === null || raw === undefined) return raw;
    if (Array.isArray(raw)) return raw.map(unwrapNode);
    if (typeof raw === 'object') {
        if ('v' in raw && ('t' in raw || 'o' in raw || 'hint' in raw)) {
            const children: Record<string, any> = {};
            let hasChild = false;
            for (const [k, val] of Object.entries(raw)) {
                if (k === 'v' || k === 't' || k === 'o' || k === 'tag' || k === 'hint') continue;
                children[k] = unwrapNode(val);
                hasChild = true;
            }
            if (hasChild) {
                children._val = raw.v;
                return children;
            }
            return raw.v;
        }
        const out: Record<string, any> = {};
        for (const [k, val] of Object.entries(raw)) {
            if (k === 't' || k === 'o' || k === 'tag') continue;
            out[k] = unwrapNode(val);
        }
        return out;
    }
    return raw;
}

function asVal(x: any, fallback: any = undefined): any {
    if (x === null || x === undefined) return fallback;
    if (typeof x === 'object' && '_val' in x) return x._val ?? fallback;
    return x;
}

export function intArgbToRgba(intVal: number): RGBA {
    const u = intVal >>> 0;
    const a = ((u >>> 24) & 0xff) / 255;
    const r = ((u >>> 16) & 0xff) / 255;
    const g = ((u >>> 8) & 0xff) / 255;
    const b = (u & 0xff) / 255;
    return { r, g, b, a };
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
    const hh = ((h % 1) + 1) % 1;
    const ss = Math.max(0, Math.min(1, s));
    const ll = Math.max(0, Math.min(1, l));
    if (ss === 0) return [ll, ll, ll];
    const hue2rgb = (p: number, q: number, t: number) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
    };
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
    const p = 2 * ll - q;
    return [hue2rgb(p, q, hh + 1 / 3), hue2rgb(p, q, hh), hue2rgb(p, q, hh - 1 / 3)];
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r:
                h = (g - b) / d + (g < b ? 6 : 0);
                break;
            case g:
                h = (b - r) / d + 2;
                break;
            case b:
                h = (r - g) / d + 4;
                break;
        }
        h /= 6;
    }
    return [h, s, l];
}

export function rgbaToHex(c: RGBA): string {
    const toHex = (v: number) =>
        Math.round(Math.max(0, Math.min(1, v)) * 255)
            .toString(16)
            .padStart(2, '0');
    return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

export function hexToRgba(hex: string, alpha = 1): RGBA {
    const clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
        const r = parseInt(clean[0] + clean[0], 16) / 255;
        const g = parseInt(clean[1] + clean[1], 16) / 255;
        const b = parseInt(clean[2] + clean[2], 16) / 255;
        return { r, g, b, a: alpha };
    }
    const r = parseInt(clean.slice(0, 2) || 'ff', 16) / 255;
    const g = parseInt(clean.slice(2, 4) || 'ff', 16) / 255;
    const b = parseInt(clean.slice(4, 6) || 'ff', 16) / 255;
    const a = clean.length >= 8 ? parseInt(clean.slice(6, 8), 16) / 255 : alpha;
    return { r, g, b, a };
}

/**
 * Parses Pulse color representations:
 * - 32-bit signed ARGB integer (e.g. -1, -65490, -184549376)
 * - 4-float HSLA string used by Image/Particles (e.g. "0.253595 1.000000 0.500000 1.000000" or "0.0 0.0 1.0 1.0")
 * - '#rrggbb' hex string
 */
export function parsePulseColor(raw: any, fallback: RGBA = { r: 1, g: 1, b: 1, a: 1 }): RGBA {
    const v = asVal(raw, null);
    if (v === null || v === undefined || v === '') return { ...fallback };
    if (typeof v === 'number' && Number.isFinite(v)) {
        return intArgbToRgba(v);
    }
    if (typeof v === 'string') {
        const s = v.trim();
        if (s.startsWith('#')) {
            return hexToRgba(s, fallback.a);
        }
        const parts = s.split(/\s+/).map(Number);
        if (parts.length >= 4 && parts.every((n) => Number.isFinite(n))) {
            // Pulse 4-float colors are HSLA in [0..1]
            const [r, g, b] = hslToRgb(parts[0], parts[1], parts[2]);
            return { r, g, b, a: Math.max(0, Math.min(1, parts[3])) };
        }
        const asInt = Number(s);
        if (Number.isFinite(asInt)) {
            return intArgbToRgba(asInt);
        }
    }
    return { ...fallback };
}

function parseVec2(raw: any, defX = 0.5, defY = 0.5): [number, number] {
    const v = asVal(raw, null);
    if (typeof v === 'string') {
        const parts = v.trim().split(/\s+/).map(Number);
        if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
            return [parts[0], parts[1]];
        }
    }
    return [defX, defY];
}

function parseBlendMode(raw: any, fallback: PulseBlendMode = 'Alpha'): PulseBlendMode {
    const v = String(asVal(raw, fallback));
    if (v === 'Alpha' || v === 'PreMulAlpha' || v === 'Screen' || v === 'Add' || v === 'AddAlpha') {
        return v;
    }
    return fallback;
}

/**
 * Parses either object-form Measure (`{ measureWhat: "Beat", A: 0.25, B: 0.25 }`)
 * or semicolon-separated string-form Measure (`"Beat 2.0 1.0;Constant 0.5 0.0"`).
 */
export function parsePulseMeasure(raw: any, defWhat = 'Nothing', defA = 0, defB = 0): PulseMeasureExpr {
    if (raw === null || raw === undefined) {
        return [{ what: defWhat, a: defA, b: defB }];
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return [{ what: 'Constant', a: raw, b: raw }];
    }
    if (typeof raw === 'string') {
        const s = raw.trim();
        if (!s) return [{ what: defWhat, a: defA, b: defB }];
        const terms: PulseMeasureTerm[] = [];
        for (const chunk of s.split(';')) {
            const toks = chunk.trim().split(/\s+/);
            if (!toks[0]) continue;
            const what = toks[0];
            const a = toks.length >= 2 && Number.isFinite(Number(toks[1])) ? Number(toks[1]) : 0;
            const b = toks.length >= 3 && Number.isFinite(Number(toks[2])) ? Number(toks[2]) : a;
            terms.push({ what, a, b });
        }
        return terms.length > 0 ? terms : [{ what: defWhat, a: defA, b: defB }];
    }
    if (typeof raw === 'object') {
        const what = String(asVal(raw.measureWhat, defWhat));
        const a = Number(asVal(raw.A, defA));
        const b = Number(asVal(raw.B, raw.A !== undefined ? a : defB));
        return [
            {
                what,
                a: Number.isFinite(a) ? a : defA,
                b: Number.isFinite(b) ? b : defB,
            },
        ];
    }
    return [{ what: defWhat, a: defA, b: defB }];
}

function parseTransform(el: any): PulseElementTransform {
    const visibleRaw = asVal(el.visible, 1);
    const visible = visibleRaw !== 0 && visibleRaw !== false && visibleRaw !== '0';
    const rotRaw = Number(asVal(el.rotation, 0)) || 0;
    // In Pulse .viz JSONs, rotation > 1 (e.g. 45, 60, 90, 180, 270) is in degrees -> normalize to revolutions [0..1]
    const rotationRev = Math.abs(rotRaw) > 1.0001 ? rotRaw / 360 : rotRaw;

    const anchorMap = (val: any): 'unset' | 'start' | 'center' | 'end' => {
        const s = String(asVal(val, 'unset')).toLowerCase();
        if (s === 'start' || s === 'center' || s === 'end') return s;
        return 'unset';
    };

    const rawMatMode = asVal(el.materialColorMode, undefined);
    const materialColorMode: PulseMaterialColorMode | undefined =
        rawMatMode === 'single' || rawMatMode === 'dual' || rawMatMode === 'palette' || rawMatMode === 'rainbow'
            ? rawMatMode
            : undefined;
    const rawPalette = el.materialPalette;
    const materialPalette = Array.isArray(rawPalette)
        ? rawPalette.map((c: any) => String(c)).filter((c: string) => c.startsWith('#'))
        : undefined;
    const materialGlow =
        el.materialGlow !== undefined && Number.isFinite(Number(asVal(el.materialGlow, NaN)))
            ? Number(asVal(el.materialGlow, 1))
            : undefined;
    const materialOpacity =
        el.materialOpacity !== undefined && Number.isFinite(Number(asVal(el.materialOpacity, NaN)))
            ? Number(asVal(el.materialOpacity, 1))
            : undefined;
    const materialHueSpeed =
        el.materialHueSpeed !== undefined && Number.isFinite(Number(asVal(el.materialHueSpeed, NaN)))
            ? Number(asVal(el.materialHueSpeed, 0))
            : undefined;

    return {
        visible,
        blendMode: parseBlendMode(el.blendMode, 'Alpha'),
        position: parseVec2(el.position, 0.5, 0.5),
        anchorX: anchorMap(el.anchorX),
        anchorY: anchorMap(el.anchorY),
        alignmentPosition: parseVec2(el.alignmentPosition, 0.5, 0.5),
        scaleIsUniform: Boolean(Number(asVal(el.scaleIsUniform, 0))),
        scale: parseVec2(el.scale, 1.0, 1.0),
        rotation: rotationRev,
        measurePos: parsePulseMeasure(el.MeasurePos ?? el.measurePos, 'Nothing', 0, 0),
        measureScale: parsePulseMeasure(el.measureScale ?? el.MeasureScale, 'Nothing', 0, 0),
        measureRot: parsePulseMeasure(el.measureRot ?? el.MeasureRot, 'Nothing', 0, 0),
        ...(materialColorMode ? { materialColorMode } : {}),
        ...(materialPalette && materialPalette.length > 0 ? { materialPalette } : {}),
        ...(materialGlow !== undefined ? { materialGlow } : {}),
        ...(materialOpacity !== undefined ? { materialOpacity } : {}),
        ...(materialHueSpeed !== undefined ? { materialHueSpeed } : {}),
    };
}

function parseShapePath(raw: any, defaultType: PulseShapePath['type'] = 'None'): PulseShapePath {
    if (!raw) return { type: defaultType, radius: 1, gap: 0, sides: 3 };
    if (typeof raw === 'string') {
        const t = raw as PulseShapePath['type'];
        return { type: t, radius: 1, gap: 0, sides: 3 };
    }
    const type = String(asVal(raw, defaultType)) as PulseShapePath['type'];
    return {
        type,
        radius: Number(asVal(raw.radius, 1)) || 1,
        gap: Number(asVal(raw.gap, 0)) || 0,
        sides: Math.max(3, Math.round(Number(asVal(raw.sides, 3)) || 3)),
    };
}

function parseSegment(raw: any): PulseSegmentConfig {
    if (!raw || raw === 'None') {
        return {
            type: 'None',
            colorFrom: { r: 1, g: 1, b: 1, a: 1 },
            colorTo: { r: 1, g: 1, b: 1, a: 1 },
            colorFromHex: '#ffffff',
            colorToHex: '#ffffff',
            fixedHeight: 0,
            barHeightMultiplier: 1,
            barWidth: 0.5,
            barWidthAffectedByShape: false,
            mirror: false,
            flipEveryOther: false,
        };
    }
    const type = String(asVal(raw, 'Bars')) as PulseSegmentConfig['type'];
    const cFrom = parsePulseColor(raw.colorFrom, { r: 1, g: 1, b: 1, a: 1 });
    const cTo = parsePulseColor(raw.colorTo, cFrom);
    return {
        type,
        colorFrom: cFrom,
        colorTo: cTo,
        colorFromHex: rgbaToHex(cFrom),
        colorToHex: rgbaToHex(cTo),
        fixedHeight: Number(asVal(raw.fixedHeight, 0)) || 0,
        barHeightMultiplier: Number(asVal(raw.barHeightMultiplier, 1)) ?? 1,
        barWidth: Number(asVal(raw.barWidth, 0.6)) ?? 0.6,
        barWidthAffectedByShape: Boolean(Number(asVal(raw.barWidthAffectedByShape, 0))),
        mirror: Boolean(Number(asVal(raw.mirror, 0))),
        flipEveryOther: Boolean(Number(asVal(raw.flipEveryOther, 0))),
    };
}

/**
 * Parses a raw Pulse `.viz` / `visualizer_*.json` JSON object or string into a complete executable `PulseScene`.
 */
export function parsePulseVizScene(input: string | Record<string, any>, name = 'Pulse Visualizer', id = 'pulse-scene'): PulseScene {
    let rawObj: any = input;
    if (typeof input === 'string') {
        const first = input.indexOf('{');
        const last = input.lastIndexOf('}');
        if (first < 0 || last <= first) {
            throw new Error('Arquivo .viz inválido: estrutura JSON não encontrada.');
        }
        rawObj = JSON.parse(input.slice(first, last + 1));
    }

    // If user imported a saved Antigravity PulseScene JSON directly
    if (rawObj?.schema === 'antigravity-pulse-native-v4' && rawObj.scene) {
        return {
            ...rawObj.scene,
            overrides: { ...DEFAULT_SCENE_OVERRIDES, ...(rawObj.scene.overrides || {}) },
        };
    }

    const root = unwrapNode(rawObj);
    if (!Array.isArray(root?.compositions)) {
        throw new Error('Template .viz inválido: array "compositions" ausente.');
    }

    const compositions: PulseComposition[] = [];
    const audioProviders: PulseAudioProviderElement[] = [];

    for (let ci = 0; ci < root.compositions.length; ci++) {
        const compRaw = root.compositions[ci];
        const elsRaw = Array.isArray(compRaw?.elements) ? compRaw.elements : [];
        const parsedElements: PulseSceneElement[] = [];

        for (let ei = 0; ei < elsRaw.length; ei++) {
            const el = elsRaw[ei];
            if (!el || typeof el !== 'object') continue;
            const objType = String(el.objType || asVal(el, ''));
            const elemId = `c${ci}-e${ei}-${el._id ?? ei}`;

            if (objType === 'AppLogo') {
                // Intentionally skip Pulse's watermark logo so user exports are 100% clean
                continue;
            }

            if (objType === 'AudioProvider') {
                const sp = String(asVal(el.sampleProvider, 'Spectrum2')) as PulseAudioProviderElement['sampleProvider'];
                const outPow = Number(asVal(el.sampleOutCountPower, 8)) || 8;
                const sampleOutCount =
                    sp === 'Waveform'
                        ? Math.pow(2, Math.max(4, Math.min(10, outPow)))
                        : Math.max(8, Math.min(512, Number(asVal(el.sampleOutCount, 128)) || 128));

                const ap: PulseAudioProviderElement = {
                    objType: 'AudioProvider',
                    id: elemId,
                    name: String(el._name || 'Audio Provider'),
                    sampleProvider: sp,
                    sampleOutCount,
                    lowerHz: Math.max(0.1, Number(asVal(el.lowerHz, 10)) || 10),
                    higherHz: Math.max(200, Number(asVal(el.higherHz, 16000)) || 16000),
                    hzLinearFactor: Math.max(0, Math.min(1, Number(asVal(el.hzLinearFactor, 0.15)) ?? 0.15)),
                    freqShift: Number(asVal(el.freqShift, 0)) || 0,
                    mirrorSamples: Boolean(Number(asVal(el.mirrorSamples, 0))),
                    repeatSamples: Math.max(1, Math.round(Number(asVal(el.repeatSamples, 1)) || 1)),
                    starAndEndGap: Math.max(0, Math.round(Number(asVal(el.starAndEndGap, 0)) || 0)),
                    smooth: Math.max(0.05, Number(asVal(el.smooth, 0.85)) ?? 0.85),
                    filterRadius: Math.max(0, Math.round(Number(asVal(el.filterRadius, 8)) ?? 8)),
                    filterStrength: Math.max(0, Number(asVal(el.filterStrength, 1.0)) ?? 1.0),
                    beatSmooth: Math.max(0.05, Math.min(0.98, Number(asVal(el.beatSmooth, 0.4)) ?? 0.4)),
                    beatRangeBarFirst: Math.max(0, Math.min(1, Number(asVal(el.beatRangeBarFirst, 0)) ?? 0)),
                    beatRangeBarLast: Math.max(0.02, Math.min(1, Number(asVal(el.beatRangeBarLast, 0.2)) ?? 0.2)),
                    beatRangeValueLower: Number(asVal(el.beatRangeValueLower, 0.5)) ?? 0.5,
                    beatRangeValueHigher: Math.max(1, Number(asVal(el.beatRangeValueHigher, 30)) ?? 30),
                    lowerFreqMagnitude: Math.max(0, Math.min(1, Number(asVal(el.lowerFreqMagnitude, 0.25)) ?? 0.25)),
                    outputMultiplier: Math.max(0.05, Number(asVal(el.outputMultiplier, 1.0)) ?? 1.0),
                };
                audioProviders.push(ap);
                parsedElements.push(ap);
                continue;
            }

            const tf = parseTransform(el);

            if (objType === 'Bars') {
                const barsEl: PulseBarsElement = {
                    ...tf,
                    objType: 'Bars',
                    id: elemId,
                    name: String(el._name || `Wave / Bars ${ei + 1}`),
                    flipInput: Boolean(Number(asVal(el.flipInput, 0))),
                    heightScale: Number(asVal(el.heightScale, 3.0)) ?? 3.0,
                    minHeightScale: Number(asVal(el.minHeightScale, 0.005)) ?? 0.005,
                    maxHeightScale: Number(asVal(el.maxHeightScale, 1.0)) ?? 1.0,
                    shapePath: parseShapePath(el.ShapePath ?? el.shapePath, 'Circle'),
                    colorBlendOffset: parsePulseMeasure(el.colorBlendOffset, 'Constant', 0, 0),
                    softness: Math.max(0, Math.round(Number(asVal(el.softness, 2)) ?? 2)),
                    reactionDelay: Math.max(0, Math.round(Number(asVal(el.reactionDelay, 0)) ?? 0)),
                    reactionAccumulatedDelay: Math.max(0, Math.round(Number(asVal(el.reactionAccumulatedDelay, 0)) ?? 0)),
                    audioProviderIndex: Math.max(1, Math.round(Number(asVal(el.audioProviderIndex, 1)) || 1)),
                    segment1: parseSegment(el.Segment1 ?? el.segment1),
                    segment2: parseSegment(el.Segment2 ?? el.segment2),
                };
                parsedElements.push(barsEl);
                continue;
            }

            if (objType === 'Image') {
                const customImg = String(asVal(el.customImage, '') || '').trim();
                const shape = parseShapePath(el.Shape ?? el.shape, 'None');
                const forceGen = Boolean(Number(asVal(el.generatedAlbumArtHintForceGen, 0)));

                // Automatically classify semantic role so user's Background & Center Logo bind effortlessly!
                let role: PulseImageElement['role'] = 'overlay';
                if (customImg.startsWith('composition:')) {
                    role = 'composition';
                } else if (customImg.startsWith('internalres:')) {
                    role = 'internal';
                } else if (customImg === '') {
                    if (shape.type === 'Circle' || shape.type === 'SidedPolygon' || (tf.scaleIsUniform && tf.scale[0] <= 0.78)) {
                        role = 'center';
                    } else if (tf.scale[0] >= 0.9 && tf.scale[1] >= 0.9) {
                        role = 'background';
                    } else {
                        role = 'center';
                    }
                }

                const imgEl: PulseImageElement = {
                    ...tf,
                    objType: 'Image',
                    id: elemId,
                    name: String(el._name || (role === 'background' ? 'Fundo' : role === 'center' ? 'Centro do Orbe' : 'Imagem')),
                    role,
                    customImage: customImg,
                    keepAspectRatio: Boolean(Number(asVal(el.keepAspectRatio, 1))),
                    keepAspectRatioAndCropToFit: Boolean(Number(asVal(el.keepAspectRatioAndCropToFit, 0))),
                    blurredBorder: Boolean(Number(asVal(el.blurredBorder, 0))),
                    color: parsePulseColor(el.Color ?? el.color, { r: 1, g: 1, b: 1, a: 1 }),
                    colorTo: parsePulseColor(el.ColorTo ?? el.colorTo, { r: 1, g: 1, b: 1, a: 1 }),
                    measureColorBlend: parsePulseMeasure(el.MeasureColorBlend ?? el.measureColorBlend, 'Nothing', 0, 0),
                    saturation: parsePulseMeasure(el.saturation, 'Constant', 1, 1),
                    blurEnabled: Boolean(Number(asVal(el.blurEnabled, 0))),
                    blurDivider: Math.max(1, Number(asVal(el.blurDivider, 5)) || 5),
                    blurRadius: Math.max(0, Number(asVal(el.blurRadius, 7)) || 7),
                    shape,
                    maskImage: String(asVal(el.MaskImage ?? el.maskImage, '') || ''),
                    maskMode: String(asVal(el.maskMode, 'Transparency') || 'Transparency'),
                    generatedAlbumArtHintForceGen: forceGen,
                    generatedAlbumArtColor: parsePulseColor(el.generatedAlbumArtColor, { r: 0.04, g: 0.05, b: 0.08, a: 1 }),
                };
                parsedElements.push(imgEl);
                continue;
            }

            if (objType === 'BlurEffect') {
                const blurEl: PulseBlurEffectElement = {
                    ...tf,
                    objType: 'BlurEffect',
                    id: elemId,
                    name: String(el._name || 'Blur / Glow Stack'),
                    blendModeContent: parseBlendMode(el.blendModeContent, 'PreMulAlpha'),
                    color: parsePulseColor(el.color, { r: 0, g: 0, b: 0, a: 1 }),
                    sourceCompositionIndex: Math.max(0, Math.round(Number(asVal(el.sourceCompositionIndex, 1)) || 1)),
                    maskImage: String(asVal(el.MaskImage ?? el.maskImage, '') || ''),
                    blurRadius: Math.max(0, Number(asVal(el.blurRadius, 2.0)) ?? 2.0),
                    blurMultiplier: Math.max(0.2, Number(asVal(el.blurMultiplier, 3.0)) ?? 3.0),
                    showUnblurredContent: Boolean(Number(asVal(el.showUnblurredContent, 0))),
                    showUnblurredContentUnder: Boolean(Number(asVal(el.showUnblurredContentUnder, 0))),
                    layer1Scale: parseVec2(el['1layerScale'], 1, 1),
                    layer2Scale: parseVec2(el['2layerScale'], 0, 0),
                    layer3Scale: parseVec2(el['3layerScale'], 0, 0),
                    layer1Color: parsePulseColor(el['1layerColor'], { r: 1, g: 1, b: 1, a: 1 }),
                    layer2Color: parsePulseColor(el['2layerColor'], { r: 1, g: 1, b: 1, a: 1 }),
                    layer3Color: parsePulseColor(el['3layerColor'], { r: 1, g: 1, b: 1, a: 1 }),
                };
                parsedElements.push(blurEl);
                continue;
            }

            if (objType === 'Particles') {
                const sa = el.SpawnArea || {};
                const saType = String(asVal(sa, 'Rectangle')) as PulseParticlesElement['spawnAreaType'];
                const partEl: PulseParticlesElement = {
                    ...tf,
                    objType: 'Particles',
                    id: elemId,
                    name: String(el._name || 'Partículas'),
                    customImage: String(asVal(el.customImage, 'internalres:particle_blur01') || 'internalres:particle_blur01'),
                    color: parsePulseColor(el.color, { r: 1, g: 1, b: 1, a: 1 }),
                    countLimit: Math.max(8, Math.min(2200, Math.round(Number(asVal(el.CountLimit, 400)) || 400))),
                    particleScale: Math.max(0.1, Number(asVal(el.particleScale, 2.0)) || 2.0),
                    spawnTime: Math.max(0.004, Number(asVal(el.spawnTime, 0.02)) || 0.02),
                    mirrorX: Boolean(Number(asVal(el.mirrorX, 0))),
                    mirrorY: Boolean(Number(asVal(el.mirrorY, 0))),
                    perspectiveDepth: Math.max(0, Number(asVal(el.perspectiveDepth, 0)) || 0),
                    perspectiveFov: Math.max(25, Math.min(165, Number(asVal(el.perspectiveFov, 90)) || 90)),
                    spawnAreaType: saType,
                    orbitRadius:
                        (sa.orbitRadius ?? el.orbitRadius) !== undefined
                            ? Number(asVal(sa.orbitRadius ?? el.orbitRadius, 0.44))
                            : undefined,
                    orbitBandWidth:
                        (sa.orbitBandWidth ?? el.orbitBandWidth) !== undefined
                            ? Number(asVal(sa.orbitBandWidth ?? el.orbitBandWidth, 0.16))
                            : undefined,
                    orbitAngularSpeed:
                        (sa.orbitAngularSpeed ?? el.orbitAngularSpeed) !== undefined
                            ? Number(asVal(sa.orbitAngularSpeed ?? el.orbitAngularSpeed, 1.35))
                            : undefined,
                    orbitRadialDrift:
                        (sa.orbitRadialDrift ?? el.orbitRadialDrift) !== undefined
                            ? Number(asVal(sa.orbitRadialDrift ?? el.orbitRadialDrift, 0))
                            : undefined,
                    orbitBeatPush:
                        (sa.orbitBeatPush ?? el.orbitBeatPush) !== undefined
                            ? Number(asVal(sa.orbitBeatPush ?? el.orbitBeatPush, 0.09))
                            : undefined,
                    orbitRiseSpeed:
                        (sa.orbitRiseSpeed ?? el.orbitRiseSpeed) !== undefined
                            ? Number(asVal(sa.orbitRiseSpeed ?? el.orbitRiseSpeed, 0.42))
                            : undefined,
                    orbitRiseHeight:
                        (sa.orbitRiseHeight ?? el.orbitRiseHeight) !== undefined
                            ? Number(asVal(sa.orbitRiseHeight ?? el.orbitRiseHeight, 1.85))
                            : undefined,
                    orbitSwirlJitter:
                        (sa.orbitSwirlJitter ?? el.orbitSwirlJitter) !== undefined
                            ? Number(asVal(sa.orbitSwirlJitter ?? el.orbitSwirlJitter, 0.65))
                            : undefined,
                    organicDriftStrength:
                        (sa.organicDriftStrength ?? el.organicDriftStrength) !== undefined
                            ? Number(asVal(sa.organicDriftStrength ?? el.organicDriftStrength, 1.0))
                            : undefined,
                    organicBreathAmount:
                        (sa.organicBreathAmount ?? el.organicBreathAmount) !== undefined
                            ? Number(asVal(sa.organicBreathAmount ?? el.organicBreathAmount, 0.55))
                            : undefined,
                    gooViscosity:
                        (sa.gooViscosity ?? el.gooViscosity) !== undefined
                            ? Number(asVal(sa.gooViscosity ?? el.gooViscosity, 0.55))
                            : undefined,
                    gooBlobCount:
                        (sa.gooBlobCount ?? el.gooBlobCount) !== undefined
                            ? Number(asVal(sa.gooBlobCount ?? el.gooBlobCount, 12))
                            : undefined,
                    gooRimGlow:
                        (sa.gooRimGlow ?? el.gooRimGlow) !== undefined
                            ? Number(asVal(sa.gooRimGlow ?? el.gooRimGlow, 1.0))
                            : undefined,
                    gooConnectDist:
                        (sa.gooConnectDist ?? el.gooConnectDist) !== undefined
                            ? Number(asVal(sa.gooConnectDist ?? el.gooConnectDist, 145))
                            : undefined,
                    vectorRelativeToCenter: Boolean(Number(asVal(sa.vectorRelativeToCenter, 0))),
                    useRandomVectorInstead: Boolean(Number(asVal(sa.useRandomVectorInstead, 0))),
                    verticalOrientation: Boolean(Number(asVal(sa.verticalOrientation, 0))),
                    vectorAngle: Number(asVal(sa.vectorAngle, 270)) ?? 270,
                    vectorAngleZ: Number(asVal(sa.vectorAngleZ, 1)) ?? 1,
                    measureOverallSpeed: parsePulseMeasure(el.MeasureOverallSpeed, 'Beat', 1, 1),
                    speed: Number(asVal(el.Speed, 100)) ?? 100,
                    speedRandom: Number(asVal(el.speedRandom, 30)) ?? 30,
                    trailLength: Math.max(0, Number(asVal(el.trailLength, 0)) || 0),
                    colorFrom: parsePulseColor(el.ColorFrom, { r: 1, g: 1, b: 1, a: 1 }),
                    colorTo: parsePulseColor(el.ColorTo, { r: 1, g: 1, b: 1, a: 0.25 }),
                    lifetime: Math.max(0.15, Number(asVal(el.lifetime, 2.5)) || 2.5),
                    fadeInAndOutTime: Math.max(0.02, Number(asVal(el.fadeInAndOutTime, 0.2)) || 0.2),
                    gravity: parseVec2(el.gravity, 0, 0),
                    velocityAngle: Boolean(Number(asVal(el.velocityAngle, 1))),
                    sizeAspectRatio: Math.max(0.2, Number(asVal(el.sizeAspectRatio, 1)) || 1),
                    startSize: Number(asVal(el.startSize, 1)) ?? 1,
                    fadeInSize: Number(asVal(el.fadeInSize, 1)) ?? 1,
                    endSize: Number(asVal(el.endSize, 1)) ?? 1,
                    endSizeRandom: Number(asVal(el.endSizeRandom, 0)) ?? 0,
                    sideSineWaveFreq: Number(asVal(el.sideSineWaveFreq, 0)) ?? 0,
                    sideSineWaveFreqRandom: Number(asVal(el.sideSineWaveFreqRandom, 0)) ?? 0,
                    sideSineWaveMag: Number(asVal(el.sideSineWaveMag, 0)) ?? 0,
                    sideSineWaveMagRandom: Number(asVal(el.sideSineWaveMagRandom, 0)) ?? 0,
                    forceField: String(asVal(el.ForceField, 'None')) === 'Vortex' ? 'Vortex' : 'None',
                    nearCameraFadeOutDistance: Math.max(1, Number(asVal(el.nearCameraFadeOutDistance, 40)) || 40),
                };
                parsedElements.push(partEl);
                continue;
            }

            if (objType === 'MotionBlurEffect') {
                const ms = el.motionSource;
                const isManual = typeof ms === 'object' && asVal(ms, '') === 'Manual';
                const mbEl: PulseMotionBlurEffectElement = {
                    ...tf,
                    objType: 'MotionBlurEffect',
                    id: elemId,
                    name: String(el._name || 'Motion Blur'),
                    blendModeContent: parseBlendMode(el.blendModeContent, 'Add'),
                    color: parsePulseColor(el.color, { r: 1, g: 1, b: 1, a: 1 }),
                    targetImage: String(asVal(el.TargetImage ?? el.targetImage, 'composition:1') || 'composition:1'),
                    showUnblurredContent: Boolean(Number(asVal(el.showUnblurredContent, 0))),
                    showUnblurredContentUnder: Boolean(Number(asVal(el.showUnblurredContentUnder, 0))),
                    blurAmountMultiplier: parsePulseMeasure(el.blurAmountMultiplier, 'Constant', 0.3, 1.0),
                    motionSource: isManual ? 'Manual' : 'EffectTransform',
                    posBlurAmount: isManual ? parsePulseMeasure(ms.posBlurAmount, 'Constant', 0.5, 0.5) : [{ what: 'Constant', a: 0.5, b: 0.5 }],
                    scaleBlurAmount: isManual ? parsePulseMeasure(ms.scaleBlurAmount, 'Constant', 0.1, 0.1) : [{ what: 'Constant', a: 0, b: 0 }],
                    relativeMotionMode: Boolean(Number(asVal(el.relativeMotionMode, 1))),
                };
                parsedElements.push(mbEl);
                continue;
            }

            if (objType === 'RgbSplitEffect') {
                const rgbEl: PulseRgbSplitEffectElement = {
                    ...tf,
                    objType: 'RgbSplitEffect',
                    id: elemId,
                    name: String(el._name || 'RGB Split'),
                    blendModeContent: parseBlendMode(el.blendModeContent, 'Add'),
                    color: parsePulseColor(el.color, { r: 1, g: 1, b: 1, a: 1 }),
                    targetImage: String(asVal(el.targetImage ?? el.TargetImage, 'composition:1') || 'composition:1'),
                    showUnblurredContent: Boolean(Number(asVal(el.showUnblurredContent, 0))),
                    showUnblurredContentUnder: Boolean(Number(asVal(el.showUnblurredContentUnder, 0))),
                    splitMultiplier: parsePulseMeasure(el.splitMultiplier, 'Constant', 1.0, 1.0),
                    splitAmount: parsePulseMeasure(el.splitAmount, 'BeatRandomShake', 0.5, 0.5),
                    splitColor0: parsePulseColor(el.splitColor0, { r: 1, g: 0, b: 0, a: 1 }),
                    splitColor1: parsePulseColor(el.splitColor1, { r: 0, g: 1, b: 0, a: 1 }),
                    splitColor2: parsePulseColor(el.splitColor2, { r: 0, g: 0, b: 1, a: 1 }),
                };
                parsedElements.push(rgbEl);
                continue;
            }

            if (objType === 'MirrorEffect') {
                const mmRaw = String(asVal(el.mirrorMode, 'Horizontal'));
                const mm: PulseMirrorEffectElement['mirrorMode'] =
                    mmRaw === 'Vertical' || mmRaw === 'HorizontalAndVertical' ? mmRaw : 'Horizontal';
                const mirEl: PulseMirrorEffectElement = {
                    ...tf,
                    objType: 'MirrorEffect',
                    id: elemId,
                    name: String(el._name || 'Mirror Effect'),
                    targetImage: String(asVal(el.TargetImage ?? el.targetImage, 'composition:1') || 'composition:1'),
                    mirrorMode: mm,
                    flipMirror: Boolean(Number(asVal(el.flipMirror, 0))),
                    color: parsePulseColor(el.color, { r: 1, g: 1, b: 1, a: 1 }),
                };
                parsedElements.push(mirEl);
                continue;
            }

            if (objType === 'Text') {
                const txtEl: PulseTextElement = {
                    ...tf,
                    objType: 'Text',
                    id: elemId,
                    name: String(el._name || 'Texto'),
                    text: String(asVal(el.text, '{ArtistOrTitle}') || ''),
                    color: parsePulseColor(el.color, { r: 1, g: 1, b: 1, a: 1 }),
                    fontSize: Math.max(8, Number(asVal(el.fontSize, 32)) || 32),
                };
                parsedElements.push(txtEl);
                continue;
            }
        }

        compositions.push({
            index: ci,
            elements: parsedElements,
        });
    }

    if (audioProviders.length === 0) {
        const defaultAp: PulseAudioProviderElement = {
            objType: 'AudioProvider',
            id: 'default-ap',
            name: 'Audio Provider',
            sampleProvider: 'Spectrum2',
            sampleOutCount: 128,
            lowerHz: 10,
            higherHz: 16000,
            hzLinearFactor: 0.15,
            freqShift: 0,
            mirrorSamples: true,
            repeatSamples: 1,
            starAndEndGap: 0,
            smooth: 1,
            filterRadius: 10,
            filterStrength: 1.0,
            beatSmooth: 0.4,
            beatRangeBarFirst: 0,
            beatRangeBarLast: 0.2,
            beatRangeValueLower: 0.5,
            beatRangeValueHigher: 35,
            lowerFreqMagnitude: 0.25,
            outputMultiplier: 1.0,
        };
        audioProviders.push(defaultAp);
    }

    return {
        id,
        name,
        templateNumber: typeof root.template === 'number' ? root.template : undefined,
        compositions,
        audioProviders,
        overrides: { ...DEFAULT_SCENE_OVERRIDES },
    };
}

export function clonePulseScene(scene: PulseScene): PulseScene {
    return JSON.parse(JSON.stringify(scene));
}

export function serializePulseScene(scene: PulseScene): string {
    return JSON.stringify(
        {
            schema: 'antigravity-pulse-native-v4',
            exportedAt: new Date().toISOString(),
            scene,
        },
        null,
        2
    );
}
