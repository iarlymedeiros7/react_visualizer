import {
    DEFAULT_AUDIO_DSP,
    DEFAULT_POST_FX,
    type AudioDspConfig,
    type BackgroundConfig,
    type BlendMode,
    type CircularBarLayerConfig,
    type LayerConfig,
    type LinearBarLayerConfig,
    type LogoConfig,
    type ParticleLayerConfig,
    type PostFxConfig,
} from '../renderer/types';

export interface StudioPresetBundle {
    id: string;
    name: string;
    subtitle?: string;
    accent?: string;
    layers: LayerConfig[];
    bgConfig: BackgroundConfig;
    logoConfig: LogoConfig;
    postFx: PostFxConfig;
    audioDsp: AudioDspConfig;
}

function unwrapVal<T = any>(node: any, fallback: T): T {
    if (node === null || node === undefined) return fallback;
    if (typeof node === 'object' && 'v' in node) {
        return (node.v ?? fallback) as T;
    }
    return node as T;
}

/**
 * Converts Android 32-bit signed ARGB integer (0xAARRGGBB) or hex string to '#rrggbb'.
 */
export function pulseColorToHex(raw: any, fallback = '#00f2fe'): string {
    const val: any = unwrapVal<any>(raw, null);
    if (typeof val === 'string') {
        if (val.startsWith('#') && (val.length === 4 || val.length === 7 || val.length === 9)) {
            return val.slice(0, 7);
        }
        const parsed = Number(val);
        if (!Number.isFinite(parsed)) return fallback;
        return intArgbToHex(parsed, fallback);
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
        return intArgbToHex(val, fallback);
    }
    return fallback;
}

function intArgbToHex(intVal: number, fallback: string): string {
    const u = intVal >>> 0;
    const r = (u >>> 16) & 0xff;
    const g = (u >>> 8) & 0xff;
    const b = u & 0xff;
    if (r === 0 && g === 0 && b === 0 && intVal === -16777216) {
        return fallback;
    }
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseVec2(raw: any, defX = 1, defY = 1): [number, number] {
    const str = String(unwrapVal(raw, `${defX} ${defY}`)).trim();
    const parts = str.split(/\s+/).map(Number);
    const x = Number.isFinite(parts[0]) ? parts[0] : defX;
    const y = Number.isFinite(parts[1]) ? parts[1] : defY;
    return [x, y];
}

function mapPulseBlend(raw: any): BlendMode {
    const v = String(unwrapVal(raw, 'Alpha'));
    if (v === 'Add' || v === 'AddAlpha') return 'add';
    if (v === 'Screen') return 'screen';
    return 'normal';
}

function mapSegmentStyle(segType: string, softness: number): 'bars' | 'line' | 'sharp-bars' | 'round-bars' | 'liquid' {
    if (segType === 'Line') return softness >= 4 ? 'liquid' : 'line';
    if (segType === 'SharpBars') return 'sharp-bars';
    if (segType === 'RoundBars') return 'round-bars';
    return 'bars';
}

/**
 * Parses either a native Studio Preset JSON or an IAmedeiros Pulse `.viz` / `visualizer_*.json` template
 * into a ready-to-render StudioPresetBundle.
 */
export function parsePresetOrPulseViz(jsonText: string, filename = 'Imported Preset'): StudioPresetBundle {
    // Strip potential binary header/footer around JSON in exported .viz files
    const firstBrace = jsonText.indexOf('{');
    const lastBrace = jsonText.lastIndexOf('}');
    if (firstBrace < 0 || lastBrace <= firstBrace) {
        throw new Error('Arquivo inválido: estrutura JSON não encontrada no template.');
    }
    const cleanJson = jsonText.slice(firstBrace, lastBrace + 1);
    const data = JSON.parse(cleanJson);

    // 1. Native Studio Project JSON
    if (Array.isArray(data.layers) && data.bgConfig) {
        return {
            id: `custom-${Date.now()}`,
            name: data.name || filename.replace(/\.(json|viz)$/i, ''),
            subtitle: 'Studio Project JSON',
            layers: data.layers,
            bgConfig: data.bgConfig,
            logoConfig: data.logoConfig || {
                id: 'logo-layer',
                type: 'logo',
                name: 'Logo',
                visible: true,
                opacity: 1,
                blendMode: 'normal',
                size: 0.65,
                pulse: 0.25,
                objectFit: 'cover',
                circularMask: true,
                borderColor: '#00f2fe',
                borderWidth: 3,
                glow: 1.2,
                pulseEnabled: true,
                reactiveRotationEnabled: true,
                reactiveRotationBand: 'mid',
                reactiveRotationMaxDeg: 10,
                reactiveRotationSpeed: 2,
            },
            postFx: { ...DEFAULT_POST_FX, ...(data.postFx || {}) },
            audioDsp: { ...DEFAULT_AUDIO_DSP, ...(data.audioDsp || {}) },
        };
    }

    // 2. IAmedeiros Pulse `.viz` / `visualizer_*.json` Schema
    if (!Array.isArray(data.compositions)) {
        throw new Error('Formato desconhecido: esperado arquivo .viz (compositions) ou projeto Studio (layers).');
    }

    const audioDsp: AudioDspConfig = { ...DEFAULT_AUDIO_DSP };
    const postFx: PostFxConfig = {
        ...DEFAULT_POST_FX,
        bloomEnabled: false,
        motionBlurEnabled: false,
        rgbSplitEnabled: false,
        mirrorMode: 'none',
    };

    const bgConfig: BackgroundConfig = {
        id: 'bg-layer',
        type: 'image',
        name: 'Background',
        visible: true,
        opacity: 0.85,
        blendMode: 'normal',
        blur: 0,
        vignette: 0.35,
        scale: 1.06,
        pulseAmount: 0.45,
        shakeAmount: 0.3,
        animationMode: 'zoom',
        amplitude: 0.35,
        speed: 0.15,
        direction: 'right',
    };

    const logoConfig: LogoConfig = {
        id: 'logo-layer',
        type: 'logo',
        name: 'Center Logo',
        visible: true,
        opacity: 1,
        blendMode: 'normal',
        size: 0.65,
        pulse: 0.28,
        objectFit: 'cover',
        circularMask: true,
        borderColor: '#00f2fe',
        borderWidth: 3,
        glow: 1.2,
        pulseEnabled: true,
        reactiveRotationEnabled: true,
        reactiveRotationBand: 'mid',
        reactiveRotationMaxDeg: 10,
        reactiveRotationSpeed: 2,
    };

    const layers: LayerConfig[] = [];
    let sampleOutCount = 128;
    let mirrorSamples = true;

    for (let ci = 0; ci < data.compositions.length; ci++) {
        const comp = data.compositions[ci];
        const elements = Array.isArray(comp?.elements) ? comp.elements : [];

        for (let ei = 0; ei < elements.length; ei++) {
            const el = elements[ei];
            if (!el || typeof el !== 'object') continue;
            const objType = String(el.objType || unwrapVal(el, ''));
            const visible = Number(unwrapVal(el.visible, 1)) !== 0;

            if (objType === 'AudioProvider') {
                sampleOutCount = Math.max(32, Math.min(256, Number(unwrapVal(el.sampleOutCount, 128)) || 128));
                mirrorSamples = Number(unwrapVal(el.mirrorSamples, 1)) !== 0;
                audioDsp.lowerHz = Math.max(15, Number(unwrapVal(el.lowerHz, 20)) || 20);
                audioDsp.higherHz = Math.min(18000, Math.max(1000, Number(unwrapVal(el.higherHz, 16000)) || 16000));
                audioDsp.hzLinearFactor = Math.max(0, Math.min(1, Number(unwrapVal(el.hzLinearFactor, 0.15)) || 0.15));
                audioDsp.filterRadius = Math.max(0, Math.min(10, Math.round(Number(unwrapVal(el.filterRadius, 3)) * 0.5)));
                audioDsp.filterStrength = Math.max(0, Math.min(2, Number(unwrapVal(el.filterStrength, 0.9)) || 0.9));
                audioDsp.temporalSmooth = Math.max(0.2, Math.min(1.6, Number(unwrapVal(el.smooth, 0.85)) || 0.85));
                audioDsp.beatSmooth = Math.max(0.1, Math.min(0.9, Number(unwrapVal(el.beatSmooth, 0.35)) || 0.35));
                audioDsp.aWeight = Math.max(0, Math.min(1, Number(unwrapVal(el.lowerFreqMagnitude, 0.2)) || 0.2));
                audioDsp.outputMultiplier = Math.max(0.3, Math.min(2.5, Number(unwrapVal(el.outputMultiplier, 1.0)) || 1.0));
                continue;
            }

            if (objType === 'BlurEffect' && visible) {
                postFx.bloomEnabled = true;
                const blurMul = Number(unwrapVal(el.blurMultiplier, 3.5)) || 3.5;
                const blurRad = Number(unwrapVal(el.blurRadius, 2.0)) || 2.0;
                postFx.bloomRadius = Math.max(2, Math.min(16, Math.round(blurRad * blurMul)));
                postFx.bloomIntensity = 1.25;
                postFx.bloomBlendMode = mapPulseBlend(el.blendMode) === 'screen' ? 'screen' : 'add';

                const [s1x] = parseVec2(el['1layerScale'], 1, 1);
                const [s2x] = parseVec2(el['2layerScale'], 0, 0);
                const [s3x] = parseVec2(el['3layerScale'], 0, 0);
                postFx.halo1Scale = s1x > 0 ? s1x : 1.0;
                postFx.halo2Scale = s2x > 0 ? s2x : 1.08;
                postFx.halo3Scale = s3x > 0 ? s3x : 1.18;
                postFx.halo1Color = pulseColorToHex(el['1layerColor'], '#00f2fe');
                postFx.halo2Color = pulseColorToHex(el['2layerColor'], '#3b82f6');
                postFx.halo3Color = pulseColorToHex(el['3layerColor'], '#a855f7');
                continue;
            }

            if (objType === 'MotionBlurEffect' && visible) {
                postFx.motionBlurEnabled = true;
                postFx.motionBlurAmount = Math.min(1.2, Math.max(0.15, (Number(unwrapVal(el.blurAmountMultiplier, 1)) || 1) * 0.35));
                continue;
            }

            if (objType === 'RgbSplitEffect' && visible) {
                postFx.rgbSplitEnabled = true;
                postFx.rgbSplitAmount = Math.min(1.2, Math.max(0.2, (Number(unwrapVal(el.splitMultiplier, 1)) || 1) * 0.32));
                continue;
            }

            if (objType === 'MirrorEffect' && visible) {
                const mm = String(unwrapVal(el.mirrorMode, 'Horizontal')).toLowerCase();
                if (mm.includes('vert')) postFx.mirrorMode = 'vertical';
                else if (mm.includes('quad') || mm.includes('both')) postFx.mirrorMode = 'quad';
                else postFx.mirrorMode = 'horizontal';
                postFx.mirrorFlip = Number(unwrapVal(el.flipMirror, 0)) !== 0;
                continue;
            }

            if (objType === 'Particles' && visible) {
                const pDepth = Number(unwrapVal(el.perspectiveDepth, 0)) || 0;
                const count = Math.max(30, Math.min(450, Number(unwrapVal(el.CountLimit, 140)) || 140));
                const cFrom = pulseColorToHex(el.ColorFrom ?? el.color, '#ffffff');
                const cTo = pulseColorToHex(el.ColorTo ?? el.color, '#00f2fe');

                const pLayer: ParticleLayerConfig = {
                    id: `viz-particles-${ci}-${ei}`,
                    type: 'particles',
                    name: String(el._name || 'Pulse Particles'),
                    visible: true,
                    opacity: 0.85,
                    blendMode: mapPulseBlend(el.blendMode) === 'normal' ? 'screen' : mapPulseBlend(el.blendMode),
                    count,
                    speed: Math.max(0.4, Math.min(3.5, Number(unwrapVal(el.particleScale, 1.2)) || 1.2)),
                    size: Math.max(1.5, Math.min(6, (Number(unwrapVal(el.startSize, 0.015)) || 0.015) * 140)),
                    reactToBeat: true,
                    drift: 0.6,
                    color: cFrom,
                    colorSecondary: cTo,
                    blur: 1.5,
                    mode: pDepth > 0 ? 'tunnel-3d' : 'free',
                    perspectiveDepth: pDepth > 0 ? Math.max(400, pDepth) : 900,
                    perspectiveFov: Number(unwrapVal(el.perspectiveFov, 75)) || 75,
                    sideSineWaveFreq: Number(unwrapVal(el.sideSineWaveFreq, 1.8)) || 1.8,
                    sideSineWaveMag: Math.max(4, (Number(unwrapVal(el.sideSineWaveMag, 0.05)) || 0.05) * 180),
                    radialOutward: pDepth <= 0,
                };
                layers.push(pLayer);
                continue;
            }

            if (objType === 'Bars' && visible) {
                const shapeType = String(unwrapVal(el.ShapePath, 'Circle'));
                const softness = Number(unwrapVal(el.softness, 2)) || 2;
                const delayFrames = Number(unwrapVal(el.reactionDelay, 0)) || 0;
                const [sx] = parseVec2(el.scale, 0.65, 0.65);
                const heightScale = Math.abs(Number(unwrapVal(el.heightScale, 2.5)) || 2.5);

                const segs = [el.Segment1, el.Segment2].filter(Boolean);
                segs.forEach((seg: any, si: number) => {
                    const segType = String(unwrapVal(seg, 'None'));
                    if (segType === 'None') return;

                    const c1 = pulseColorToHex(seg.colorFrom, '#00f2fe');
                    const c2 = pulseColorToHex(seg.colorTo, c1);
                    const style = mapSegmentStyle(segType, softness);
                    const barW = Math.max(1.5, (Number(unwrapVal(seg.barWidth, 0.8)) || 0.8) * 4.2);

                    if (shapeType === 'HorizontalLine') {
                        const [px, py] = parseVec2(el.position, 0.5, 0.78);
                        void px;
                        const linLayer: LinearBarLayerConfig = {
                            id: `viz-lin-${ci}-${ei}-${si}`,
                            type: 'linear-bars',
                            name: `${el._name || 'Pulse Spectrum'} ${si + 1}`,
                            visible: true,
                            opacity: 0.92,
                            blendMode: mapPulseBlend(el.blendMode),
                            audioDelayMs: delayFrames * 16,
                            variant: Number(unwrapVal(seg.mirror, 0)) !== 0 ? 'both' : 'up',
                            barStyle: style,
                            barCount: Math.min(180, sampleOutCount),
                            barWidth: barW,
                            gap: 2,
                            minHeight: 3,
                            maxHeight: Math.round(90 + heightScale * 38),
                            smoothing: Math.min(0.88, 0.35 + softness * 0.04),
                            frequencyStart: 0,
                            frequencyEnd: 0.9,
                            color: c1,
                            colorSecondary: c2,
                            useGradient: c1 !== c2,
                            gradientColors: c1 !== c2 ? [c1, c2] : undefined,
                            glow: 1.2,
                            offsetY: Math.round((py - 0.5) * 520),
                            alignment: 'center',
                            autoFit: true,
                        };
                        layers.push(linLayer);
                    } else {
                        const circLayer: CircularBarLayerConfig = {
                            id: `viz-circ-${ci}-${ei}-${si}`,
                            type: 'circular-bars',
                            name: `${el._name || 'Pulse Ring'} ${si + 1}`,
                            visible: true,
                            opacity: 0.95,
                            blendMode: mapPulseBlend(el.blendMode),
                            audioDelayMs: delayFrames * 16,
                            barStyle: style,
                            barCount: Math.min(200, sampleOutCount),
                            pointCount: 192,
                            barWidth: barW,
                            minHeight: 3,
                            maxHeight: Math.round(75 + heightScale * 32),
                            smoothing: Math.min(0.88, 0.35 + softness * 0.04),
                            frequencyStart: 0,
                            frequencyEnd: 0.9,
                            color: c1,
                            colorSecondary: c2,
                            useGradient: c1 !== c2,
                            gradientColors: c1 !== c2 ? [c1, c2, c1] : undefined,
                            glow: 1.4,
                            filled: style === 'liquid',
                            strokeWidth: style === 'line' ? 3 : 2.5,
                            radius: Math.round(Math.max(105, Math.min(260, sx * 240))),
                            rotationSpeed: 0.14,
                            mirror: mirrorSamples || Number(unwrapVal(seg.mirror, 0)) !== 0,
                            lockAroundLogo: true,
                            tension: 0.48,
                            friction: 0.92,
                            elasticity: 0.12,
                            sensitivity: 1.05,
                            margin: 4,
                        };
                        layers.push(circLayer);
                    }
                });
            }
        }
    }

    if (layers.length === 0) {
        layers.push({
            id: `viz-fallback-${Date.now()}`,
            type: 'circular-bars',
            name: 'Pulse Liquid Ring',
            visible: true,
            opacity: 1,
            blendMode: 'normal',
            barStyle: 'liquid',
            barCount: 128,
            pointCount: 192,
            barWidth: 3,
            minHeight: 4,
            maxHeight: 135,
            smoothing: 0.55,
            frequencyStart: 0,
            frequencyEnd: 0.9,
            color: '#00f2fe',
            useGradient: true,
            gradientColors: ['#00f2fe', '#4facfe', '#a855f7', '#00f2fe'],
            glow: 1.5,
            filled: true,
            strokeWidth: 2.5,
            radius: 155,
            rotationSpeed: 0.18,
            mirror: true,
            lockAroundLogo: true,
        });
    }

    if (!postFx.bloomEnabled) {
        postFx.bloomEnabled = true;
        postFx.bloomIntensity = 0.95;
    }

    const tplNum = data.template !== undefined ? ` #${data.template}` : '';
    return {
        id: `pulse-import-${Date.now()}`,
        name: `${filename.replace(/\.(json|viz)$/i, '')}${tplNum}`,
        subtitle: 'Template .viz Importado',
        layers,
        bgConfig,
        logoConfig,
        postFx,
        audioDsp,
    };
}

export function serializeStudioProject(bundle: Omit<StudioPresetBundle, 'id'>): string {
    return JSON.stringify(
        {
            schema: 'antigravity-visualizer-studio-v3',
            exportedAt: new Date().toISOString(),
            ...bundle,
        },
        null,
        2
    );
}
