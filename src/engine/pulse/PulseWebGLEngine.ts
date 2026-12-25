import type { AudioEngine, AudioFrame } from '../audio/AudioEngine';
import {
    PulseProviderState,
    evalPulseMeasureScalar,
    evalPulseMeasureVec2,
    getBandEnergy,
    type PulseMeasureContext,
} from './PulseAudioProvider';
import { SimplexNoise } from './SimplexNoise';
import {
    hslToRgb,
    rgbToHsl,
    hexToRgba,
    type PulseBarsElement,
    type PulseBlendMode,
    type PulseBlurEffectElement,
    type PulseElementTransform,
    type PulseImageElement,
    type PulseMirrorEffectElement,
    type PulseMotionBlurEffectElement,
    type PulseParticlesElement,
    type PulseRgbSplitEffectElement,
    type PulseScene,
    type PulseSegmentConfig,
    type PulseShapePath,
    type PulseTextElement,
    type RGBA,
} from './PulseSceneParser';

interface FboTarget {
    fbo: WebGLFramebuffer;
    texture: WebGLTexture;
    width: number;
    height: number;
}

interface PathNode {
    prevIdx: number;
    nextIdx: number;
    height: number;
    x: number;
    y: number;
    nx: number; // unit inward normal (matching Pulse pulseDSP)
    ny: number;
}

interface PulseParticleInstance {
    alive: boolean;
    age: number;
    lifetime: number;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    orbitAngle: number;
    orbitBaseR: number;
    orbitSpeedFactor: number;
    orbitRiseOffset: number;
    orbitBuoyancy: number;
    orbitTurbulencePhase: number;
    colorSeed: number;
    sizeRand: number;
    sineFreq: number;
    sineMag: number;
    sinePhase: number;
    color: RGBA;
}

interface ParticleSystemState {
    spawnAccumulator: number;
    seedCounter: number;
    pool: PulseParticleInstance[];
    warmedUp: boolean;
}

const PROCEDURAL_TEXTURE_KEYS = [
    'internalres:vignette80',
    'internalres:rainbow128',
    'internalres:lens_flare',
    'internalres:lens_flare_2',
    'internalres:particle_blur01',
    'internalres:particle_blur01_inv',
    'internalres:particle_blur01_more',
    'internalres:_particle_blur0',
    'internalres:particle_circle_blur4',
    'internalres:particle_circle_w_a_64',
    'internalres:particle_sharp',
    'internalres:particle_sharp_128',
    'internalres:circle_w_a_64',
] as const;

/**
 * Native IAmedeiros Pulse Multi-Composition WebGL Render Engine.
 * Executes `.viz` Composition graphs (`Comp[1..N]` -> `Comp[0]` -> `FXAA`) directly on GPU
 * using Pulse's exact GLSL shader algorithms (Sigma 3.0 9-tap Gaussian Blur, FX Light/Mask,
 * 9-tap Radial/Positional Motion Blur, 3-Channel Custom RGB Split, Mirror, and FXAA).
 */
export class PulseWebGLEngine {
    private readonly canvas: HTMLCanvasElement;
    private readonly gl: WebGLRenderingContext;

    private audioEngine: AudioEngine | null = null;
    private scene: PulseScene | null = null;
    private providerStates: PulseProviderState[] = [];

    private width = 1280;
    private height = 720;
    private pixelWidth = 1280;
    private pixelHeight = 720;
    private time = 0;
    private trackDuration = 180;
    private isPlaying = true;
    private isRunning = false;
    private isDestroyed = false;
    private rafId = 0;

    // Offscreen Composition FBOs (Comp[0] .. Comp[5]) + Blur Ping-Pong FBOs + Effect Scratch FBO
    private compFbos: FboTarget[] = [];
    private blurHalfA: FboTarget | null = null;
    private blurHalfB: FboTarget | null = null;
    private blurQuarterA: FboTarget | null = null;
    private blurQuarterB: FboTarget | null = null;
    private fxScratchFbo: FboTarget | null = null;

    // Textures: User Media + Procedural Fallbacks + Internal Bundled PNGs + Text Canvases
    private bgMedia: HTMLImageElement | HTMLVideoElement | null = null;
    private logoImage: HTMLImageElement | null = null;
    private bgTexture: WebGLTexture | null = null;
    private logoTexture: WebGLTexture | null = null;
    private whiteTexture: WebGLTexture;
    private blackTexture: WebGLTexture;
    private transparentTexture: WebGLTexture;
    private fallbackCenterTexture: WebGLTexture;
    private fallbackBgTexture: WebGLTexture;
    private internalTextures = new Map<string, { tex: WebGLTexture; ready: boolean; w: number; h: number }>();
    private customUrlTextures = new Map<string, { tex: WebGLTexture; ready: boolean; w: number; h: number }>();
    private textTextures = new Map<string, { tex: WebGLTexture; key: string; w: number; h: number }>();

    // Particle, Peak-Hold & MotionBlur Transform History States
    private readonly simplex = new SimplexNoise('iamedeiros-pulse');
    private particleSystems = new Map<string, ParticleSystemState>();
    private peakHoldMap = new Map<string, Float32Array>();
    private prevTransforms = new Map<string, { cx: number; cy: number; sx: number; sy: number }>();

    // WebGL Shader Programs & Geometry Buffers
    private readonly colorProg: {
        program: WebGLProgram;
        aPos: number;
        aColor: number;
        uRes: WebGLUniformLocation;
    };
    private readonly fxLightProg: {
        program: WebGLProgram;
        aPos: number;
        aUv: number;
        aColor: number;
        uRes: WebGLUniformLocation;
        uTex: WebGLUniformLocation;
        uMaskTex: WebGLUniformLocation;
        uFlipY: WebGLUniformLocation;
        uFlipMaskY: WebGLUniformLocation;
        uHasMask: WebGLUniformLocation;
        uMaskMode: WebGLUniformLocation;
        uSaturation: WebGLUniformLocation;
        uColorize: WebGLUniformLocation;
        uShapeMode: WebGLUniformLocation; // 0=none, 1=circle, 2=polygon
        uShapeSides: WebGLUniformLocation;
        uShapeRadius: WebGLUniformLocation;
        uFitMode: WebGLUniformLocation; // 0=stretch, 1=cover, 2=contain
        uRelAspect: WebGLUniformLocation;
        uPremulMode: WebGLUniformLocation; // 0=straight, 1=premul straight tex by c1.a, 2=premul FBO tex by vColor.a
        uTexTransform: WebGLUniformLocation; // (offsetX, offsetY, zoom, rotRad)
        uSrcAspect: WebGLUniformLocation;
    };
    private readonly blurProg: {
        program: WebGLProgram;
        aClip: number;
        aUv: number;
        uTex: WebGLUniformLocation;
        uDir: WebGLUniformLocation;
    };
    private readonly motionBlurProg: {
        program: WebGLProgram;
        aClip: number;
        aUv: number;
        uTex: WebGLUniformLocation;
        uPosAmount: WebGLUniformLocation;
        uScaleAmount: WebGLUniformLocation;
        uTint: WebGLUniformLocation;
    };
    private readonly rgbSplitProg: {
        program: WebGLProgram;
        aClip: number;
        aUv: number;
        uTex: WebGLUniformLocation;
        uDirAmount: WebGLUniformLocation;
        uSplit0: WebGLUniformLocation;
        uSplit1: WebGLUniformLocation;
        uSplit2: WebGLUniformLocation;
    };
    private readonly fxaaProg: {
        program: WebGLProgram;
        aClip: number;
        aUv: number;
        uTex: WebGLUniformLocation;
        uRes: WebGLUniformLocation;
    };
    private readonly metaballsProg: {
        program: WebGLProgram;
        aClip: number;
        uRes: WebGLUniformLocation;
        uCenter: WebGLUniformLocation;
        uTime: WebGLUniformLocation;
        uBeat: WebGLUniformLocation;
        uBass: WebGLUniformLocation;
        uMid: WebGLUniformLocation;
        uTreble: WebGLUniformLocation;
        uMode: WebGLUniformLocation;
        uCoreRadius: WebGLUniformLocation;
        uViscosity: WebGLUniformLocation;
        uRimGlow: WebGLUniformLocation;
        uOpacity: WebGLUniformLocation;
        uColorA: WebGLUniformLocation;
        uColorB: WebGLUniformLocation;
        uColorC: WebGLUniformLocation;
        uBlobCount: WebGLUniformLocation;
        uBlobs: WebGLUniformLocation;
    };
    private readonly godRaysProg: {
        program: WebGLProgram;
        aClip: number;
        uRes: WebGLUniformLocation;
        uCenter: WebGLUniformLocation;
        uTime: WebGLUniformLocation;
        uIntensity: WebGLUniformLocation;
        uEnergy: WebGLUniformLocation;
        uColor: WebGLUniformLocation;
    };
    private readonly cinemaFxProg: {
        program: WebGLProgram;
        aClip: number;
        aUv: number;
        uTex: WebGLUniformLocation;
        uRes: WebGLUniformLocation;
        uTime: WebGLUniformLocation;
        uShake: WebGLUniformLocation;
        uZoom: WebGLUniformLocation;
        uGlitch: WebGLUniformLocation;
        uScanlines: WebGLUniformLocation;
        uGrain: WebGLUniformLocation;
        uVignette: WebGLUniformLocation;
    };
    // Expanding shockwave rings triggered on bass peaks
    private shockwaves: Array<{ radius: number; alpha: number; speed: number; width: number }> = [];
    private shockwaveCooldown = 0;
    private prevBassForShock = 0;
    // Stateful audio-triggered fireworks burst pools per element ID
    private fireworkStates = new Map<
        string,
        {
            cooldown: number;
            prevEnergy: number;
            sparks: Array<{
                x: number;
                y: number;
                vx: number;
                vy: number;
                age: number;
                life: number;
                size: number;
                col: RGBA;
            }>;
        }
    >();

    private readonly dynColorBuf: WebGLBuffer;
    private readonly dynTexBuf: WebGLBuffer;
    private readonly clipQuadBuf: WebGLBuffer;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        const gl = canvas.getContext('webgl', {
            alpha: false,
            antialias: true,
            premultipliedAlpha: false,
            preserveDrawingBuffer: true,
        });
        if (!gl) throw new Error('WebGL context unavailable');
        this.gl = gl;

        this.colorProg = this.buildColorProgram();
        this.fxLightProg = this.buildFxLightProgram();
        this.blurProg = this.buildBlurProgram();
        this.motionBlurProg = this.buildMotionBlurProgram();
        this.rgbSplitProg = this.buildRgbSplitProgram();
        this.fxaaProg = this.buildFxaaProgram();
        this.metaballsProg = this.buildMetaballsProgram();
        this.godRaysProg = this.buildGodRaysProgram();
        this.cinemaFxProg = this.buildCinemaFxProgram();

        this.dynColorBuf = this.mustCreateBuffer();
        this.dynTexBuf = this.mustCreateBuffer();
        this.clipQuadBuf = this.buildClipQuadBuffer();

        this.whiteTexture = this.createSolidTexture(255, 255, 255, 255);
        this.blackTexture = this.createSolidTexture(0, 0, 0, 255);
        this.transparentTexture = this.createSolidTexture(0, 0, 0, 0);
        this.fallbackCenterTexture = this.createProceduralCenterTexture();
        this.fallbackBgTexture = this.createProceduralBackdropTexture();

        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);

        this.preloadInternalTextures();
        this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    }

    connectAudio(engine: AudioEngine) {
        this.audioEngine = engine;
    }

    setScene(scene: PulseScene) {
        const prevId = this.scene?.id;
        this.scene = scene;
        while (this.providerStates.length < Math.max(1, scene.audioProviders.length)) {
            this.providerStates.push(new PulseProviderState());
        }
        if (prevId !== scene.id) {
            this.particleSystems.clear();
            this.peakHoldMap.clear();
            this.prevTransforms.clear();
        }
    }

    setPlaybackMeta(isPlaying: boolean, duration: number) {
        this.isPlaying = isPlaying;
        if (Number.isFinite(duration) && duration > 0) {
            this.trackDuration = duration;
        }
    }

    setBackgroundMedia(media: HTMLImageElement | HTMLVideoElement | null) {
        this.bgMedia = media;
        if (!media) {
            if (this.bgTexture) this.gl.deleteTexture(this.bgTexture);
            this.bgTexture = null;
            return;
        }
        if (media instanceof HTMLVideoElement && media.readyState < 2) return;
        this.bgTexture = this.uploadHtmlMediaTexture(media, this.bgTexture);
    }

    setLogoImage(img: HTMLImageElement | null) {
        this.logoImage = img;
        if (!img) {
            if (this.logoTexture) this.gl.deleteTexture(this.logoTexture);
            this.logoTexture = null;
            return;
        }
        this.logoTexture = this.uploadHtmlMediaTexture(img, this.logoTexture);
    }

    resetSimulation() {
        this.time = 0;
        for (const p of this.providerStates) p.reset();
        this.particleSystems.clear();
        this.peakHoldMap.clear();
        this.prevTransforms.clear();
    }

    areInternalTexturesReady(): boolean {
        for (const entry of this.internalTextures.values()) {
            if (!entry.ready) return false;
        }
        return true;
    }

    resize(w: number, h: number, exactPixels = false) {
        this.width = Math.max(2, Math.floor(w));
        this.height = Math.max(2, Math.floor(h));
        const dpr = exactPixels ? 1 : Math.min(window.devicePixelRatio || 1, 1.75);
        this.pixelWidth = Math.max(2, Math.floor(this.width * dpr));
        this.pixelHeight = Math.max(2, Math.floor(this.height * dpr));

        if (this.canvas.width !== this.pixelWidth || this.canvas.height !== this.pixelHeight) {
            this.canvas.width = this.pixelWidth;
            this.canvas.height = this.pixelHeight;
        }
        this.ensureFboGraph(this.pixelWidth, this.pixelHeight, Math.max(4, this.scene?.compositions.length || 4));
    }

    start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.loop();
    }

    stop() {
        this.isRunning = false;
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = 0;
        }
    }

    destroy() {
        if (this.isDestroyed) return;
        this.isDestroyed = true;
        this.stop();
        const gl = this.gl;
        for (const f of this.compFbos) this.deleteFbo(f);
        this.compFbos = [];
        this.deleteFbo(this.blurHalfA);
        this.deleteFbo(this.blurHalfB);
        this.deleteFbo(this.blurQuarterA);
        this.deleteFbo(this.blurQuarterB);
        this.deleteFbo(this.fxScratchFbo);
        if (this.bgTexture) gl.deleteTexture(this.bgTexture);
        if (this.logoTexture) gl.deleteTexture(this.logoTexture);
        gl.deleteTexture(this.whiteTexture);
        gl.deleteTexture(this.blackTexture);
        gl.deleteTexture(this.transparentTexture);
        gl.deleteTexture(this.fallbackCenterTexture);
        gl.deleteTexture(this.fallbackBgTexture);
        for (const e of this.internalTextures.values()) gl.deleteTexture(e.tex);
        for (const e of this.customUrlTextures.values()) gl.deleteTexture(e.tex);
        for (const e of this.textTextures.values()) gl.deleteTexture(e.tex);
        gl.deleteBuffer(this.dynColorBuf);
        gl.deleteBuffer(this.dynTexBuf);
        gl.deleteBuffer(this.clipQuadBuf);
        gl.deleteProgram(this.colorProg.program);
        gl.deleteProgram(this.fxLightProg.program);
        gl.deleteProgram(this.blurProg.program);
        gl.deleteProgram(this.motionBlurProg.program);
        gl.deleteProgram(this.rgbSplitProg.program);
        gl.deleteProgram(this.fxaaProg.program);
        gl.deleteProgram(this.metaballsProg.program);
        gl.deleteProgram(this.godRaysProg.program);
        gl.deleteProgram(this.cinemaFxProg.program);
    }

    private loop = () => {
        if (!this.isRunning) return;
        if (this.audioEngine) {
            const frame = this.audioEngine.computeFrame();
            this.renderFrame(frame);
        }
        this.rafId = requestAnimationFrame(this.loop);
    };

    /**
     * Executes one complete Pulse Multi-Composition frame synchronously:
     * 1. Steps all `AudioProvider` DSP instances (`pulseDSP` + `aP` ring buffer)
     * 2. Topologically renders sub-compositions (`Comp[1..N]`) into alpha-premultiplied FBOs
     * 3. Renders `Comp[0]` (Final Composition)
     * 4. Presents `Comp[0]` to screen through `fxaa_frag.frag`
     */
    renderFrame(frame: AudioFrame) {
        if (!this.scene) return;
        const gl = this.gl;
        const dt = frame.deltaTime > 0 ? Math.min(0.1, frame.deltaTime) : 1 / 60;
        this.time = frame.time > 0 ? frame.time : this.time + dt;

        const compCount = Math.max(2, this.scene.compositions.length);
        this.ensureFboGraph(this.pixelWidth, this.pixelHeight, compCount);

        // Live video background refresh
        if (this.bgMedia && this.bgMedia instanceof HTMLVideoElement && this.bgMedia.readyState >= 2) {
            this.bgTexture = this.uploadHtmlMediaTexture(this.bgMedia, this.bgTexture);
        }

        // 1. Step AudioProviders
        const sampleRate = frame.sampleRate || 44100;
        const pcm = frame.waveform && frame.waveform.length > 0 ? frame.waveform : new Float32Array(4096);
        for (let i = 0; i < this.scene.audioProviders.length; i++) {
            if (!this.providerStates[i]) this.providerStates[i] = new PulseProviderState();
            this.providerStates[i].step(pcm, sampleRate, dt, this.scene.audioProviders[i]);
        }

        const primaryAp = this.providerStates[0] || new PulseProviderState();
        const measureCtx: PulseMeasureContext = {
            time: this.time,
            deltaTime: dt,
            isPlaying: this.isPlaying || frame.time > 0,
            trackPosition: this.trackDuration > 0 ? Math.min(1, Math.max(0, this.time / this.trackDuration)) : 0,
            beat: primaryAp.beatSmoothed,
            rawBeat: primaryAp.rawBeat,
            peakBarIndex: primaryAp.peakBarSmoothed,
            rms: primaryAp.rms,
            bassEnergy: primaryAp.bassEnergy,
            midEnergy: primaryAp.midEnergy,
            trebleEnergy: primaryAp.trebleEnergy,
            waveform: pcm,
        };

        // Update expanding bass shockwave ring pool
        const ovPre = this.scene.overrides;
        const shockCfg = Math.max(0, ovPre.cinemaShockwave ?? 0);
        const bassNow = primaryAp.bassEnergy ?? primaryAp.beatSmoothed;
        this.shockwaveCooldown = Math.max(0, this.shockwaveCooldown - dt);
        if (shockCfg > 0.02) {
            const rising = bassNow - this.prevBassForShock;
            if ((rising > 0.055 || bassNow > 0.62) && this.shockwaveCooldown <= 0) {
                this.shockwaves.push({
                    radius: Math.min(this.width, this.height) * 0.16,
                    alpha: Math.min(1.0, (0.58 + bassNow * 0.42) * Math.min(1.35, shockCfg)),
                    speed: Math.min(this.width, this.height) * (0.62 + bassNow * 0.42),
                    width: 6 + shockCfg * 10,
                });
                if (this.shockwaves.length > 4) this.shockwaves.shift();
                this.shockwaveCooldown = 0.28;
            }
            for (const sw of this.shockwaves) {
                sw.radius += sw.speed * dt;
                sw.alpha -= dt * 0.92;
            }
            this.shockwaves = this.shockwaves.filter((sw) => sw.alpha > 0.015);
        } else if (this.shockwaves.length > 0) {
            this.shockwaves = [];
        }
        this.prevBassForShock = bassNow;

        // 2. Topological DFS render of Compositions starting from Comp[0]
        const renderedComps = new Set<number>();
        const visitingComps = new Set<number>();

        const renderComp = (compIdx: number) => {
            if (renderedComps.has(compIdx) || visitingComps.has(compIdx)) return;
            if (compIdx < 0 || compIdx >= this.scene!.compositions.length) return;
            visitingComps.add(compIdx);

            const comp = this.scene!.compositions[compIdx];

            // First recursively render any sub-compositions this composition depends on!
            for (const el of comp.elements) {
                if (el.objType === 'AudioProvider' || !el.visible) continue;
                if (el.objType === 'BlurEffect') {
                    if (el.sourceCompositionIndex > 0) renderComp(el.sourceCompositionIndex);
                    const maskComp = this.parseCompRef(el.maskImage);
                    if (maskComp > 0) renderComp(maskComp);
                } else if (el.objType === 'Image') {
                    const srcComp = this.parseCompRef(el.customImage);
                    if (srcComp > 0) renderComp(srcComp);
                    const maskComp = this.parseCompRef(el.maskImage);
                    if (maskComp > 0) renderComp(maskComp);
                } else if (
                    el.objType === 'MotionBlurEffect' ||
                    el.objType === 'RgbSplitEffect' ||
                    el.objType === 'MirrorEffect'
                ) {
                    const tComp = this.parseCompRef(el.targetImage);
                    if (tComp > 0) renderComp(tComp);
                }
            }

            // Now bind this composition's FBO and render its elements in order
            const targetFbo = this.compFbos[compIdx];
            gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo.fbo);
            gl.viewport(0, 0, targetFbo.width, targetFbo.height);
            const ovNow = this.scene!.overrides;
            const chromaHex = (ovNow.bgChromaKeyHex || '').trim();
            if (compIdx === 0) {
                if (chromaHex) {
                    const ck = hexToRgba(chromaHex, 1.0);
                    gl.clearColor(ck.r, ck.g, ck.b, 1.0);
                } else {
                    gl.clearColor(0.02, 0.025, 0.04, 1.0);
                }
            } else {
                gl.clearColor(0, 0, 0, 0);
            }
            gl.clear(gl.COLOR_BUFFER_BIT);

            let atmosphereDrawn = false;
            const drawAtmosphereIfReady = () => {
                if (compIdx !== 0 || atmosphereDrawn) return;
                atmosphereDrawn = true;
                if ((ovNow.cinemaGodRays ?? 0) > 0.02) {
                    this.renderGodRaysOverlay(measureCtx, ovNow.cinemaGodRays!, ovNow.cinemaGodRaysColor || '#34d399');
                }
                if (this.shockwaves.length > 0 && (ovNow.cinemaShockwave ?? 0) > 0.02) {
                    this.renderShockwavesOverlay(ovNow.cinemaShockwaveColor || '#00f2fe');
                }
            };

            for (const el of comp.elements) {
                if (el.objType === 'AudioProvider' || !el.visible) continue;
                if (compIdx === 0 && chromaHex && el.objType === 'Image' && el.role === 'background') {
                    drawAtmosphereIfReady();
                    continue;
                }
                if (compIdx === 0 && el.objType === 'Image' && el.role === 'center') {
                    drawAtmosphereIfReady();
                }
                switch (el.objType) {
                    case 'Image':
                        this.renderImageElement(el, compIdx, targetFbo, measureCtx);
                        if (compIdx === 0 && el.role === 'background') {
                            drawAtmosphereIfReady();
                        }
                        break;
                    case 'Bars':
                        this.renderBarsElement(el, targetFbo, measureCtx);
                        break;
                    case 'BlurEffect':
                        this.renderBlurEffectElement(el, targetFbo, measureCtx);
                        break;
                    case 'Particles':
                        this.renderParticlesElement(el, targetFbo, measureCtx, dt);
                        break;
                    case 'MotionBlurEffect':
                        this.renderMotionBlurElement(el, targetFbo, measureCtx);
                        break;
                    case 'RgbSplitEffect':
                        this.renderRgbSplitElement(el, targetFbo, measureCtx);
                        break;
                    case 'MirrorEffect':
                        this.renderMirrorElement(el, targetFbo, measureCtx);
                        break;
                    case 'Text':
                        this.renderTextElement(el, targetFbo, measureCtx);
                        break;
                }
            }
            if (compIdx === 0 && !atmosphereDrawn) {
                drawAtmosphereIfReady();
            }

            visitingComps.delete(compIdx);
            renderedComps.add(compIdx);
        };

        renderComp(0);

        // 3. Final Presentation Pass (`Comp[0]` -> Screen via Cinema Camera FX or FXAA)
        const ovCam = this.scene.overrides;
        const cShake = Math.max(0, ovCam.cinemaCameraShake ?? 0);
        const cZoom = Math.max(0, ovCam.cinemaBassZoom ?? 0);
        const cGlitch = Math.max(0, ovCam.cinemaGlitch ?? 0);
        const cScan = Math.max(0, ovCam.cinemaScanlines ?? 0);
        const cGrain = Math.max(0, ovCam.cinemaFilmGrain ?? 0);
        const cVig = Math.max(0, ovCam.cinemaVignette ?? 0);
        const useCinemaFx = cShake > 0.01 || cZoom > 0.01 || cGlitch > 0.01 || cScan > 0.01 || cGrain > 0.01 || cVig > 0.01;

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
        gl.disable(gl.BLEND);

        if (useCinemaFx) {
            const bassE = measureCtx.bassEnergy ?? measureCtx.beat;
            const shakeAmt = cShake * (0.004 + bassE * 0.018);
            const sx = (Math.sin(this.time * 27.3) * 0.6 + Math.cos(this.time * 43.1) * 0.4) * shakeAmt;
            const sy = (Math.cos(this.time * 23.7) * 0.6 + Math.sin(this.time * 39.4) * 0.4) * shakeAmt;
            const zoomVal = 1.0 + cZoom * (bassE * 0.075 + measureCtx.beat * 0.035) + cShake * 0.025;
            const glitchAmt = cGlitch * Math.pow(Math.max(0, bassE - 0.18), 1.35) * 1.45;

            gl.useProgram(this.cinemaFxProg.program);
            this.bindClipQuad(this.cinemaFxProg.aClip, this.cinemaFxProg.aUv);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.compFbos[0].texture);
            gl.uniform1i(this.cinemaFxProg.uTex, 0);
            gl.uniform2f(this.cinemaFxProg.uRes, this.pixelWidth, this.pixelHeight);
            gl.uniform1f(this.cinemaFxProg.uTime, this.time);
            gl.uniform2f(this.cinemaFxProg.uShake, sx, sy);
            gl.uniform1f(this.cinemaFxProg.uZoom, zoomVal);
            gl.uniform1f(this.cinemaFxProg.uGlitch, glitchAmt);
            gl.uniform1f(this.cinemaFxProg.uScanlines, cScan);
            gl.uniform1f(this.cinemaFxProg.uGrain, cGrain);
            gl.uniform1f(this.cinemaFxProg.uVignette, cVig);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
        } else {
            gl.useProgram(this.fxaaProg.program);
            this.bindClipQuad(this.fxaaProg.aClip, this.fxaaProg.aUv);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.compFbos[0].texture);
            gl.uniform1i(this.fxaaProg.uTex, 0);
            gl.uniform2f(this.fxaaProg.uRes, this.pixelWidth, this.pixelHeight);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        gl.enable(gl.BLEND);

        // 4. Pulse Composition Cinema Intro / Outro Fade (`element_composition.html`)
        const ovFade = this.scene.overrides;
        const introDur = Math.max(0, ovFade.introFadeSec ?? 0);
        const outroDur = Math.max(0, ovFade.outroFadeSec ?? 0);
        let fadeAlpha = 0;
        if (introDur > 0.05 && this.time < introDur) {
            fadeAlpha = Math.max(fadeAlpha, 1.0 - Math.max(0, this.time) / introDur);
        }
        if (outroDur > 0.05 && this.trackDuration > outroDur && this.time > this.trackDuration - outroDur) {
            fadeAlpha = Math.max(
                fadeAlpha,
                Math.min(1, (this.time - (this.trackDuration - outroDur)) / outroDur)
            );
        }
        if (fadeAlpha > 0.004) {
            const fadeSmooth = fadeAlpha * fadeAlpha * (3 - 2 * fadeAlpha);
            const fv: number[] = [];
            const fc: RGBA = { r: 0, g: 0, b: 0, a: fadeSmooth };
            this.pushColorVert(fv, 0, 0, fc);
            this.pushColorVert(fv, this.width, 0, fc);
            this.pushColorVert(fv, 0, this.height, fc);
            this.pushColorVert(fv, this.width, 0, fc);
            this.pushColorVert(fv, this.width, this.height, fc);
            this.pushColorVert(fv, 0, this.height, fc);
            this.drawColorTriangles(fv, 'Alpha');
        }
    }

    // =========================================================================
    // ELEMENT RENDERERS (Implementation of pulse ELEMENTS)
    // =========================================================================

    private computeElementBox(
        tf: PulseElementTransform,
        ctx: PulseMeasureContext,
        scaleMul = 1.0,
        beatScaleMul = 1.0,
        shakeMul = 1.0
    ) {
        const W = this.width;
        const H = this.height;
        const minDim = Math.min(W, H);

        const effCtx =
            tf.audioBand && tf.audioBand !== 'Beat'
                ? { ...ctx, beat: getBandEnergy(ctx, tf.audioBand) }
                : ctx;
        const [mPosX, mPosY] = evalPulseMeasureVec2(tf.measurePos, effCtx);
        const [rawScaleX, rawScaleY] = evalPulseMeasureVec2(tf.measureScale, effCtx);
        const mScaleX = rawScaleX * beatScaleMul;
        const mScaleY = rawScaleY * beatScaleMul;
        const mRot = evalPulseMeasureScalar(tf.measureRot, effCtx);

        let baseX = tf.position[0] * W;
        let baseY = tf.position[1] * H;
        if (tf.anchorX === 'start') baseX = 0 + tf.position[0] * minDim;
        else if (tf.anchorX === 'center') baseX = W * 0.5 + tf.position[0] * minDim;
        else if (tf.anchorX === 'end') baseX = W + tf.position[0] * minDim;

        if (tf.anchorY === 'start') baseY = 0 + tf.position[1] * minDim;
        else if (tf.anchorY === 'center') baseY = H * 0.5 + tf.position[1] * minDim;
        else if (tf.anchorY === 'end') baseY = H + tf.position[1] * minDim;

        const posX = baseX + mPosX * minDim * shakeMul;
        const posY = baseY + mPosY * minDim * shakeMul;

        const sx = (tf.scale[0] + mScaleX) * scaleMul;
        const sy = (tf.scale[1] + mScaleY) * scaleMul;

        const boxW = tf.scaleIsUniform ? sx * minDim : sx * W;
        const boxH = tf.scaleIsUniform ? sy * minDim : sy * H;

        const left = posX - tf.alignmentPosition[0] * boxW;
        const top = posY - tf.alignmentPosition[1] * boxH;
        const cx = left + boxW * 0.5;
        const cy = top + boxH * 0.5;
        const rotRad = (tf.rotation + mRot) * Math.PI * 2;

        return { left, top, w: boxW, h: boxH, cx, cy, rotRad, minDim };
    }

    /**
     * `ImageElement` (`element_image.html` + `buffer_fx_light_frag.frag`):
     * Handles Background Images/Videos, Center Orb Circular/Polygon Logos, `composition:K` sub-compositions,
     * `internalres:*` flares/rainbows/vignettes, `MaskImage`, `blurredBorder`, `blurEnabled`, and Beat saturation/tint!
     */
    private renderImageElement(
        el: PulseImageElement,
        currentCompIdx: number,
        targetFbo: FboTarget,
        ctx: PulseMeasureContext
    ) {
        const ov = this.scene!.overrides;
        const isCenter = el.role === 'center';
        const isBg = el.role === 'background';

        const box = this.computeElementBox(
            el,
            ctx,
            isCenter ? ov.orbScaleMultiplier : 1.0,
            isCenter ? ov.orbBeatBounceMultiplier : 1.0,
            isBg ? ov.bgBeatShakeMultiplier : 1.0
        );

        // Smart Orb Mode: organic breathing + bass pulse + vocal tilt + treble luminance spark
        let smartSatBoost = 0;
        let smartGlowBoost = 0;
        if (isCenter && ov.smartOrbMode) {
            const k = Math.max(0, Math.min(2.0, ov.smartOrbIntensity ?? 1.0));
            const bass = ctx.bassEnergy ?? ctx.beat;
            const mid = ctx.midEnergy ?? ctx.rms;
            const treb = ctx.trebleEnergy ?? 0;
            const breathe = Math.sin(ctx.time * 2.15) * 0.018 * k;
            const smartScale = 1.0 + breathe + bass * 0.055 * k;
            box.w *= smartScale;
            box.h *= smartScale;
            box.left = box.cx - box.w * 0.5;
            box.top = box.cy - box.h * 0.5;
            box.rotRad += Math.sin(ctx.time * 1.35) * (0.025 + mid * 0.075) * k;
            smartSatBoost = treb * 0.45 * k;
            smartGlowBoost = bass * 0.14 * k + treb * 0.12 * k;
        }

        const resolved = this.resolveTextureSource(el, currentCompIdx);
        if (!resolved.tex) return;

        // Color & ColorTo interpolation via MeasureColorBlend + Universal Material Color System
        const blendT = Math.max(0, Math.min(1, evalPulseMeasureScalar(el.measureColorBlend, ctx)));
        const rawTint: RGBA = {
            r: Math.min(1.35, el.color.r + (el.colorTo.r - el.color.r) * blendT + smartGlowBoost),
            g: Math.min(1.35, el.color.g + (el.colorTo.g - el.color.g) * blendT + smartGlowBoost),
            b: Math.min(1.35, el.color.b + (el.colorTo.b - el.color.b) * blendT + smartGlowBoost),
            a: (el.color.a + (el.colorTo.a - el.color.a) * blendT) * (isBg ? ov.bgDimOpacity : 1.0),
        };
        const isBgTintActive = isBg && (ov.bgTintStrength ?? 0) > 0.005 && Boolean(ov.bgTintHex);
        const tint = this.applyElementMaterialTint(el, rawTint, el.colorTo, ctx.time, blendT);

        const bgSatMul = isBg ? Math.max(0, Math.min(2.5, ov.bgSaturation ?? 1.0)) : 1.0;
        const sat = Math.max(0, Math.min(3.0, evalPulseMeasureScalar(el.saturation, ctx) * bgSatMul + smartSatBoost));

        // Optional mask texture (`MaskImage`: e.g. `composition:1` in preset layout)
        const maskInfo = this.resolveMaskTexture(el.maskImage, currentCompIdx);

        // Optional Background / Image Blur (`blurEnabled` in preset layout & 13 or user override `bgBlurAmount`)
        let drawTex = resolved.tex;
        let isFboTex = resolved.isFbo;
        const wantBlur = (isBg && ov.bgBlurAmount > 0.2) || (el.blurEnabled && el.blurRadius > 0.5);

        // Determine Shape mask (Circle / SidedPolygon / None)
        let shapeMode = 0;
        let shapeSides = 3;
        let shapeRadius = 1.0;
        const effShape: PulseShapePath =
            isCenter && !ov.centerCircularMask
                ? { type: 'None', radius: 1, gap: 0, sides: 3 }
                : el.shape;

        if (effShape.type === 'Circle') {
            shapeMode = 1;
            shapeRadius = Math.max(0.1, Math.min(1.2, effShape.radius || 1.0));
        } else if (effShape.type === 'SidedPolygon') {
            shapeMode = 2;
            shapeSides = Math.max(3, effShape.sides || 3);
            shapeRadius = Math.max(0.1, Math.min(1.5, effShape.radius || 1.0));
        }

        // Aspect-ratio fit mode:
        let fitMode = 0;
        if (!resolved.isFbo) {
            if (isBg) {
                fitMode = ov.bgFitMode === 'contain' ? 2 : ov.bgFitMode === 'stretch' ? 0 : 1;
            } else if (shapeMode > 0 || el.keepAspectRatioAndCropToFit) {
                fitMode = 1; // Cover
            } else if (el.keepAspectRatio) {
                fitMode = isCenter ? 2 : 1;
            }
        }
        const boxAspect = Math.abs(box.w) / Math.max(1, Math.abs(box.h));
        const srcAspect = resolved.w / Math.max(1, resolved.h);
        const relAspect = srcAspect / Math.max(0.01, boxAspect);

        let texTransform: [number, number, number, number] = [0, 0, 1, 0];
        if (isBg) {
            texTransform = [
                ov.bgOffsetX || 0,
                ov.bgOffsetY || 0,
                Math.max(0.2, ov.bgZoom || 1),
                ((ov.bgRotationDeg || 0) * Math.PI) / 180,
            ];
        } else if (isCenter) {
            texTransform = [
                ov.centerImgOffsetX || 0,
                ov.centerImgOffsetY || 0,
                Math.max(0.2, ov.centerImgZoom || 1),
                ((ov.centerImgRotationDeg || 0) * Math.PI) / 180,
            ];
        }

        // Pulse native `blurredBorder`: when background is `contain` ("Inteira"), fill letterbox bars
        // with a soft blurred cover copy of the same image instead of flat black bars!
        if (
            isBg &&
            (ov.bgBlurredBorder ?? true) &&
            ov.bgFitMode === 'contain' &&
            this.blurHalfA &&
            this.blurHalfB
        ) {
            const coverBlurTex = this.blurTextureToHalfFbo(
                resolved.tex,
                resolved.isFbo,
                Math.max(4.5, (ov.bgBlurAmount || 0) + 4.5),
                targetFbo,
                1,
                relAspect,
                [0, 0, 1.06, ((ov.bgRotationDeg || 0) * Math.PI) / 180],
                srcAspect
            );
            this.drawFxLightQuad(
                box,
                coverBlurTex,
                true,
                'Alpha',
                { r: tint.r * 0.72, g: tint.g * 0.72, b: tint.b * 0.72, a: Math.min(1, tint.a) },
                Math.max(0.75, sat * 0.9),
                0,
                3,
                1,
                0,
                1,
                this.whiteTexture,
                false,
                false,
                0,
                [0, 0, 1, 1],
                [0, 0, 0],
                [0, 0, 1, 0],
                srcAspect
            );
        }

        if (wantBlur && this.blurHalfA && this.blurHalfB) {
            const rad = isBg && ov.bgBlurAmount > 0.2 ? ov.bgBlurAmount : el.blurRadius * 0.45;
            drawTex = this.blurTextureToHalfFbo(
                drawTex,
                isFboTex,
                rad,
                targetFbo,
                fitMode,
                relAspect,
                texTransform,
                srcAspect
            );
            isFboTex = true;
            fitMode = 0;
            texTransform = [0, 0, 1, 0];
        }

        this.drawFxLightQuad(
            box,
            drawTex,
            isFboTex,
            el.blendMode,
            tint,
            sat,
            shapeMode,
            shapeSides,
            shapeRadius,
            fitMode,
            relAspect,
            maskInfo.tex,
            maskInfo.isFbo,
            maskInfo.hasMask,
            el.maskMode === 'TransparencyAndBlacks' ? 1 : 0,
            [0, 0, 1, 1],
            [0, 0, 0],
            texTransform,
            srcAspect
        );

        // Subtle Atmospheric Color Wash on Background (preserves rich dark contrast while shifting mood!)
        if (isBgTintActive && ov.bgTintHex) {
            const mCol = hexToRgba(ov.bgTintHex, Math.max(0, Math.min(0.42, (ov.bgTintStrength ?? 0) * 0.62)));
            const washVerts: number[] = [];
            this.pushColorVert(washVerts, box.left, box.top, mCol);
            this.pushColorVert(washVerts, box.left + box.w, box.top, mCol);
            this.pushColorVert(washVerts, box.left, box.top + box.h, mCol);
            this.pushColorVert(washVerts, box.left + box.w, box.top, mCol);
            this.pushColorVert(washVerts, box.left + box.w, box.top + box.h, mCol);
            this.pushColorVert(washVerts, box.left, box.top + box.h, mCol);
            this.drawColorTriangles(washVerts, 'Alpha');
        }

        // Optional Crisp Center Ring Border if enabled by user in Studio UI
        if (isCenter && ov.showCenterBorder && ov.centerBorderWidth > 0.2 && shapeMode === 1) {
            const bCol = hexToRgba(ov.centerBorderColor || '#ffffff', 0.95);
            const rOuter = Math.min(Math.abs(box.w), Math.abs(box.h)) * 0.5 * shapeRadius;
            this.drawCircleOutlineRing(box.cx, box.cy, rOuter - ov.centerBorderWidth * 0.5, rOuter + ov.centerBorderWidth * 0.5, bCol, 'Alpha');
        }
    }

    /**
     * `BarsElement` (`pulse.engine` + `ShapePath` `pulseDSP/pulseDSP/pulseDSP/pulseDSP` + `SegmentRenderer` `pulseDSP/pulseDSP/pulseDSP/pulseDSP`):
     * GPU shader implementation of Pulse's multi-wave liquid orb & spectrum bar geometry!
     */
    private renderBarsElement(el: PulseBarsElement, _targetFbo: FboTarget, ctx: PulseMeasureContext) {
        if (el.segment1.type === 'None' && el.segment2.type === 'None') return;

        const ov = this.scene!.overrides;
        const apIdx = Math.max(0, Math.min(this.providerStates.length - 1, (el.audioProviderIndex || 1) - 1));
        const apState = this.providerStates[apIdx];
        if (!apState) return;

        const isOrbCircle = el.shapePath.type === 'Circle' || el.shapePath.type === 'SidedPolygon';
        const box = this.computeElementBox(
            el,
            ctx,
            isOrbCircle ? ov.orbScaleMultiplier : 1.0,
            isOrbCircle ? ov.orbBeatBounceMultiplier : 1.0,
            1.0
        );

        if (isOrbCircle && ov.smartOrbMode) {
            const k = Math.max(0, Math.min(2.0, ov.smartOrbIntensity ?? 1.0));
            const bass = ctx.bassEnergy ?? ctx.beat;
            const smartScale = 1.0 + Math.sin(ctx.time * 2.15) * 0.016 * k + bass * 0.042 * k;
            box.w *= smartScale;
            box.h *= smartScale;
            box.left = box.cx - box.w * 0.5;
            box.top = box.cy - box.h * 0.5;
        }

        // Oscilloscope real PCM waveform mode (bypasses FFT bins to draw true live time-domain audio wave!)
        if (el.segment1.type === 'Oscilloscope') {
            this.renderOscilloscopeElement(el, el.segment1, box, ctx);
            return;
        }

        const effSoftness = Math.max(0, el.softness + ov.waveSoftnessOffset);
        const rawValues = apState.getProcessedBars(
            el.reactionDelay,
            el.reactionAccumulatedDelay,
            effSoftness,
            el.flipInput
        );
        const count = rawValues.length;
        if (count < 2) return;

        // Exact `pulseDSP` height scaling:
        // `fE = minHeightScale * minDim`, `fE2 = maxHeightScale * minDim`, `fE3 = heightScale * 0.002 * minDim`
        const minDim = box.minDim;
        const minH = el.minHeightScale * minDim;
        const maxH = Math.max(2, Math.abs(el.maxHeightScale || 1.0) * minDim);
        const hScale = el.heightScale * ov.waveHeightMultiplier * 0.002 * minDim;
        const hSign = Math.sign(hScale) || 1;
        const hAbs = Math.abs(hScale);

        // Compute `ShapePath` points & unit inward normals (`PathNode[]`)
        const { nodes, pathLength } = this.buildShapePathNodes(el.shapePath, count, box, rawValues, minH, maxH, hAbs, hSign);
        if (nodes.length === 0) return;

        const colorOffset = ((evalPulseMeasureScalar(el.colorBlendOffset, ctx) % 1) + 1) % 1;

        if (el.segment1.type !== 'None') {
            this.renderSegmentGeometry(el, el.segment1, el.shapePath, nodes, pathLength, el.blendMode, colorOffset, box, ctx.time, ctx.deltaTime, 1);
        }
        if (el.segment2.type !== 'None') {
            this.renderSegmentGeometry(el, el.segment2, el.shapePath, nodes, pathLength, el.blendMode, colorOffset, box, ctx.time, ctx.deltaTime, 2);
        }
    }

    private buildShapePathNodes(
        shape: PulseShapePath,
        count: number,
        box: { left: number; top: number; w: number; h: number; cx: number; cy: number; rotRad: number },
        values: Float32Array,
        minH: number,
        maxH: number,
        hAbs: number,
        hSign: number
    ): { nodes: PathNode[]; pathLength: number } {
        const nodes: PathNode[] = new Array(count);
        const cosR = Math.cos(box.rotRad);
        const sinR = Math.sin(box.rotRad);

        const rotPt = (px: number, py: number): [number, number] => {
            const dx = px - box.cx;
            const dy = py - box.cy;
            return [box.cx + dx * cosR - dy * sinR, box.cy + dx * sinR + dy * cosR];
        };
        const rotVec = (vx: number, vy: number): [number, number] => [vx * cosR - vy * sinR, vx * sinR + vy * cosR];

        const softLimit = (raw: number) => {
            if (raw <= 0) return 0;
            const knee = maxH * 0.72;
            if (raw <= knee) return raw;
            const span = Math.max(1, maxH - knee);
            return knee + span * Math.tanh((raw - knee) / span);
        };

        let pathLength = 100;

        if (shape.type === 'HorizontalLine') {
            pathLength = Math.abs(box.w);
            const yMid = box.cy;
            // Notice in preset layout & 8 `scale.y = -1.0` flips vertical bar direction!
            const nySign = box.h < 0 ? -1 : 1;
            for (let i = 0; i < count; i++) {
                const t = (i + 0.5) / count;
                const localX = box.left + t * box.w;
                const [x, y] = rotPt(localX, yMid);
                // Inward normal `(0, +1)` means `-normal` points UP (`(0, -1)`), matching Pulse HorizontalLine!
                const [nx, ny] = rotVec(0, nySign);
                const d = softLimit(values[i] * hAbs) * hSign + minH;
                nodes[i] = {
                    prevIdx: i > 0 ? i - 1 : -1,
                    nextIdx: i < count - 1 ? i + 1 : -1,
                    height: d,
                    x,
                    y,
                    nx,
                    ny,
                };
            }
            return { nodes, pathLength };
        }

        if (shape.type === 'SidedPolygon' || shape.type === 'Letter') {
            const sides = shape.type === 'Letter' ? 3 : Math.max(3, shape.sides || 3);
            const r = Math.min(Math.abs(box.w), Math.abs(box.h)) * 0.5 * (shape.radius || 1);
            const verts: Array<[number, number]> = [];
            for (let s = 0; s < sides; s++) {
                const a = (s / sides) * Math.PI * 2 - Math.PI * 0.5;
                verts.push([box.cx + Math.cos(a) * r, box.cy + Math.sin(a) * r]);
            }
            pathLength = sides * 2 * r * Math.sin(Math.PI / sides);

            for (let i = 0; i < count; i++) {
                const tTotal = (i / count) * sides;
                const edgeIdx = Math.floor(tTotal) % sides;
                const edgeFrac = tTotal - Math.floor(tTotal);
                const p0 = verts[edgeIdx];
                const p1 = verts[(edgeIdx + 1) % sides];
                const lx = p0[0] + (p1[0] - p0[0]) * edgeFrac;
                const ly = p0[1] + (p1[1] - p0[1]) * edgeFrac;

                // Edge outward normal -> negate for Pulse inward normal convention
                const ex = p1[0] - p0[0];
                const ey = p1[1] - p0[1];
                const eLen = Math.max(1e-4, Math.hypot(ex, ey));
                let outX = ey / eLen;
                let outY = -ex / eLen;
                if (outX * (lx - box.cx) + outY * (ly - box.cy) < 0) {
                    outX = -outX;
                    outY = -outY;
                }

                const [x, y] = rotPt(lx, ly);
                const [nx, ny] = rotVec(-outX, -outY);
                const d = softLimit(values[i] * hAbs) * hSign + minH;
                nodes[i] = {
                    prevIdx: (i + count - 1) % count,
                    nextIdx: (i + 1) % count,
                    height: d,
                    x,
                    y,
                    nx,
                    ny,
                };
            }
            return { nodes, pathLength };
        }

        // Default & Most Important: `ShapePathCircle` (`pulse.engine` exact formula!)
        const gap = Math.max(0, Math.min(0.95, shape.gap || 0));
        const isClosed = gap < 0.005;
        const radiusPx = Math.min(Math.abs(box.w), Math.abs(box.h)) * 0.5 * (shape.radius || 1.0);
        pathLength = 2 * Math.PI * radiusPx * (1 - gap);

        for (let i = 0; i < count; i++) {
            const f2 = i / count;
            const angle = (f2 * (1.0 - gap) + gap * 0.5) * Math.PI * 2;
            // Exact `pulseDSP`: `inwardNormal = (-sin(angle), +cos(angle))`, `pt = center - inwardNormal * radius`
            const inX = -Math.sin(angle);
            const inY = Math.cos(angle);
            const lx = box.cx - inX * radiusPx;
            const ly = box.cy - inY * radiusPx;

            const [x, y] = rotPt(lx, ly);
            const [nx, ny] = rotVec(inX, inY);
            const d = softLimit(values[i] * hAbs) * hSign + minH;

            nodes[i] = {
                prevIdx: isClosed ? (i + count - 1) % count : i > 0 ? i - 1 : -1,
                nextIdx: isClosed ? (i + 1) % count : i < count - 1 ? i + 1 : -1,
                height: d,
                x,
                y,
                nx,
                ny,
            };
        }

        return { nodes, pathLength };
    }

    /**
     * Shortest-hue chromatic color interpolator (avoids muddy gray midpoints between saturated neon hues).
     */
    private blendChromaticRgba(c0: RGBA, c1: RGBA, t: number): RGBA {
        const clampedT = Math.max(0, Math.min(1, t));
        const a = c0.a + (c1.a - c0.a) * clampedT;
        const [h0, s0, l0] = rgbToHsl(c0.r, c0.g, c0.b);
        const [h1, s1, l1] = rgbToHsl(c1.r, c1.g, c1.b);

        if (s0 > 0.08 && s1 > 0.08 && l0 > 0.06 && l1 > 0.06) {
            let dh = h1 - h0;
            if (dh > 0.5) dh -= 1.0;
            if (dh < -0.5) dh += 1.0;
            const h = (h0 + dh * clampedT + 1.0) % 1.0;
            const s = s0 + (s1 - s0) * clampedT;
            const l = l0 + (l1 - l0) * clampedT;
            const [r, g, b] = hslToRgb(h, s, l);
            return { r, g, b, a };
        }

        return {
            r: c0.r + (c1.r - c0.r) * clampedT,
            g: c0.g + (c1.g - c0.g) * clampedT,
            b: c0.b + (c1.b - c0.b) * clampedT,
            a,
        };
    }

    /**
     * Universal Material Color & Emission Sampler:
     * Supports `single` (1 color), `dual` (2 colors), `palette` (N-color cyclic material), and `rainbow` (360° spectrum),
     * plus live `materialHueSpeed`, `materialGlow` emission boost, and `materialOpacity`.
     */
    private sampleMaterialColor(
        el: PulseElementTransform,
        c0: RGBA,
        c1: RGBA,
        u: number,
        time: number,
        symmetricDual = false
    ): RGBA {
        const mode = el.materialColorMode;
        const hueSpeed = el.materialHueSpeed ?? 0;
        const glow = Math.max(0, el.materialGlow ?? 1.0);
        const opacity = Math.max(0, Math.min(2.0, el.materialOpacity ?? 1.0));
        const uShift = (((u + time * hueSpeed) % 1.0) + 1.0) % 1.0;

        let base: RGBA;
        if (mode === 'single') {
            base = { r: c0.r, g: c0.g, b: c0.b, a: c0.a };
        } else if (mode === 'rainbow') {
            const [r, g, b] = hslToRgb(uShift, 1.0, 0.55);
            base = { r, g, b, a: c0.a };
        } else if (mode === 'palette' && el.materialPalette && el.materialPalette.length > 0) {
            const pal = el.materialPalette;
            if (pal.length === 1) {
                base = hexToRgba(pal[0], c0.a);
            } else {
                const scaled = uShift * pal.length;
                const idx0 = Math.floor(scaled) % pal.length;
                const idx1 = (idx0 + 1) % pal.length;
                const frac = scaled - Math.floor(scaled);
                const p0 = hexToRgba(pal[idx0], c0.a);
                const p1 = hexToRgba(pal[idx1], c1.a);
                base = this.blendChromaticRgba(p0, p1, frac);
            }
        } else {
            const t = symmetricDual ? (uShift <= 0.5 ? uShift * 2.0 : (1.0 - uShift) * 2.0) : uShift;
            base = this.blendChromaticRgba(c0, c1, t);
        }

        if (glow === 1.0 && opacity === 1.0) {
            return base;
        }
        const emissiveBoost = Math.max(0, glow - 1.0) * 0.16;
        return {
            r: Math.min(1.0, base.r * glow + emissiveBoost * base.r),
            g: Math.min(1.0, base.g * glow + emissiveBoost * base.g),
            b: Math.min(1.0, base.b * glow + emissiveBoost * base.b),
            a: Math.max(0, Math.min(1.0, base.a * opacity)),
        };
    }

    private applyElementMaterialTint(
        el: PulseElementTransform,
        baseTint: RGBA,
        secondaryTint: RGBA,
        time: number,
        u = 0.0
    ): RGBA {
        if (
            !el.materialColorMode &&
            el.materialGlow === undefined &&
            el.materialOpacity === undefined &&
            !el.materialHueSpeed
        ) {
            return baseTint;
        }
        const pal = el.materialPalette;
        const c0 = pal && pal.length >= 1 ? hexToRgba(pal[0], baseTint.a) : baseTint;
        const c1 = pal && pal.length >= 2 ? hexToRgba(pal[1], secondaryTint.a) : secondaryTint;
        return this.sampleMaterialColor(el, c0, c1, u, time, false);
    }

    /**
     * Exact Pulse `VM0.s` cyclic symmetric color interpolator upgraded with Universal Material Color support!
     */
    private sampleSegmentColor(
        el: PulseBarsElement,
        seg: PulseSegmentConfig,
        index: number,
        total: number,
        offset: number,
        time: number
    ): RGBA {
        const f2 = (((index / Math.max(1, total)) + (10.0 - offset)) % 1.0 + 1.0) % 1.0;
        return this.sampleMaterialColor(el, seg.colorFrom, seg.colorTo, f2, time, true);
    }

    /**
     * Renders `SegmentRendererLine` (`pulseDSP`) and `SegmentRendererBars / RoundBars / SharpBars` (`pulseDSP/pulseDSP/pulseDSP`).
     * Includes Catmull-Rom 3x sub-stepping on closed circular `Line` waves so liquid orbs are 4K-razor-smooth!
     */
    private renderSegmentGeometry(
        el: PulseBarsElement,
        seg: PulseSegmentConfig,
        shape: PulseShapePath,
        nodes: PathNode[],
        pathLength: number,
        blendMode: PulseBlendMode,
        colorOffset: number,
        box: { cx: number; cy: number },
        time: number,
        dt = 1 / 60,
        segSlot = 1
    ) {
        const n = nodes.length;
        if (n < 2) return;

        // 1. `SegmentRendererLine` (`pulseDSP`):
        // - When `fixedHeight == 0`: SOLID OPAQUE RIBBON from base circle `(x, y)` to displaced wave `(x - nx*h, y - ny*h)`!
        // - When `fixedHeight != 0`: Ribbon of thickness `fixedHeight` following the displaced wave contour!
        if (seg.type === 'Line') {
            const isClosedCircle = shape.type === 'Circle' && (shape.gap || 0) < 0.005;
            const subSteps = isClosedCircle && !seg.flipEveryOther ? (n < 140 ? 4 : 3) : 1;

            // Compute inner & outer points per node matching `pulseDSP`
            const baseX = new Float32Array(n);
            const baseY = new Float32Array(n);
            const tipX = new Float32Array(n);
            const tipY = new Float32Array(n);

            for (let i = 0; i < n; i++) {
                const nd = nodes[i];
                let h = nd.height * seg.barHeightMultiplier;
                if (seg.flipEveryOther && i % 2 === 0) h = -h;

                // Outward displacement is along `(-nd.nx, -nd.ny)` (`f10 = -aVar.d * barHeightMultiplier` in `pulseDSP`)
                const outX = -nd.nx;
                const outY = -nd.ny;

                if (Math.abs(seg.fixedHeight) > 0.01) {
                    const wx = nd.x + outX * h;
                    const wy = nd.y + outY * h;
                    const thick = seg.fixedHeight;
                    baseX[i] = wx;
                    baseY[i] = wy;
                    tipX[i] = wx + outX * thick;
                    tipY[i] = wy + outY * thick;
                } else if (seg.mirror) {
                    baseX[i] = nd.x - outX * h;
                    baseY[i] = nd.y - outY * h;
                    tipX[i] = nd.x + outX * h;
                    tipY[i] = nd.y + outY * h;
                } else {
                    baseX[i] = nd.x;
                    baseY[i] = nd.y;
                    tipX[i] = nd.x + outX * h;
                    tipY[i] = nd.y + outY * h;
                }
            }

            const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
                const t2 = t * t;
                const t3 = t2 * t;
                return (
                    0.5 *
                    (2 * p1 +
                        (-p0 + p2) * t +
                        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
                );
            };

            const verts: number[] = [];
            for (let i = 0; i < n; i++) {
                const next = nodes[i].nextIdx;
                if (next < 0) continue;

                const prev = nodes[i].prevIdx >= 0 ? nodes[i].prevIdx : i;
                const next2 = nodes[next].nextIdx >= 0 ? nodes[next].nextIdx : next;

                for (let s = 0; s < subSteps; s++) {
                    const tA = s / subSteps;
                    const tB = (s + 1) / subSteps;

                    const bxA = subSteps > 1 ? catmull(baseX[prev], baseX[i], baseX[next], baseX[next2], tA) : baseX[i];
                    const byA = subSteps > 1 ? catmull(baseY[prev], baseY[i], baseY[next], baseY[next2], tA) : baseY[i];
                    const txA = subSteps > 1 ? catmull(tipX[prev], tipX[i], tipX[next], tipX[next2], tA) : tipX[i];
                    const tyA = subSteps > 1 ? catmull(tipY[prev], tipY[i], tipY[next], tipY[next2], tA) : tipY[i];

                    const bxB = subSteps > 1 ? catmull(baseX[prev], baseX[i], baseX[next], baseX[next2], tB) : baseX[next];
                    const byB = subSteps > 1 ? catmull(baseY[prev], baseY[i], baseY[next], baseY[next2], tB) : baseY[next];
                    const txB = subSteps > 1 ? catmull(tipX[prev], tipX[i], tipX[next], tipX[next2], tB) : tipX[next];
                    const tyB = subSteps > 1 ? catmull(tipY[prev], tipY[i], tipY[next], tipY[next2], tB) : tipY[next];

                    const colA = this.sampleSegmentColor(el, seg, i + tA, n, colorOffset, time);
                    const colB = this.sampleSegmentColor(el, seg, i + tB, n, colorOffset, time);

                    if (isClosedCircle && Math.abs(seg.fixedHeight) <= 0.01 && !seg.mirror) {
                        // Volumetric radial plasma feather lip: solid core + silky outer gradient skirt
                        // so concentric waves blend smoothly like liquid plasma with 4K anti-aliased contours!
                        const dxA = txA - bxA;
                        const dyA = tyA - byA;
                        const lenA = Math.hypot(dxA, dyA);
                        const dxB = txB - bxB;
                        const dyB = tyB - byB;
                        const lenB = Math.hypot(dxB, dyB);

                        const fA = lenA > 0.5 ? Math.min(lenA * 0.22, 6.5) / lenA : 0;
                        const fB = lenB > 0.5 ? Math.min(lenB * 0.22, 6.5) / lenB : 0;
                        const extA = lenA > 0.5 ? 1.8 / lenA : 0;
                        const extB = lenB > 0.5 ? 1.8 / lenB : 0;

                        const mxA = txA - dxA * fA;
                        const myA = tyA - dyA * fA;
                        const mxB = txB - dxB * fB;
                        const myB = tyB - dyB * fB;

                        const oxA = txA + dxA * extA;
                        const oyA = tyA + dyA * extA;
                        const oxB = txB + dxB * extB;
                        const oyB = tyB + dyB * extB;

                        const colA0: RGBA = { r: colA.r, g: colA.g, b: colA.b, a: 0 };
                        const colB0: RGBA = { r: colB.r, g: colB.g, b: colB.b, a: 0 };

                        const pushV = (x: number, y: number, c: RGBA) => {
                            if (blendMode === 'Add' || blendMode === 'Screen' || blendMode === 'PreMulAlpha') {
                                this.pushPremulColorVert(verts, x, y, c);
                            } else {
                                this.pushColorVert(verts, x, y, c);
                            }
                        };

                        // 1. Solid opaque/translucent inner body (base -> mid)
                        pushV(bxA, byA, colA);
                        pushV(mxA, myA, colA);
                        pushV(bxB, byB, colB);

                        pushV(bxB, byB, colB);
                        pushV(mxA, myA, colA);
                        pushV(mxB, myB, colB);

                        // 2. Silky radial feather lip (mid -> outer tip)
                        pushV(mxA, myA, colA);
                        pushV(oxA, oyA, colA0);
                        pushV(mxB, myB, colB);

                        pushV(mxB, myB, colB);
                        pushV(oxA, oyA, colA0);
                        pushV(oxB, oyB, colB0);
                    } else {
                        this.pushColorVert(verts, bxA, byA, colA);
                        this.pushColorVert(verts, txA, tyA, colA);
                        this.pushColorVert(verts, bxB, byB, colB);

                        this.pushColorVert(verts, bxB, byB, colB);
                        this.pushColorVert(verts, txA, tyA, colA);
                        this.pushColorVert(verts, txB, tyB, colB);
                    }
                }
            }

            this.drawColorTriangles(verts, blendMode);
            return;
        }

        // 2. `Bars`, `RoundBars`, `SharpBars`, `CapsuleBars`, `PeakBars`, `DualMirrorBars`
        const stepWidth = Math.max(1.2, pathLength / n);
        const halfBaseW = Math.max(0.65, stepWidth * Math.max(0.08, seg.barWidth) * 0.5);
        const verts: number[] = [];

        const isCapsule = seg.type === 'CapsuleBars';
        const isPeak = seg.type === 'PeakBars';
        const isDualMirror = seg.type === 'DualMirrorBars';
        const isRounded = seg.type === 'RoundBars' || isCapsule || isDualMirror;

        let peaks: Float32Array | null = null;
        if (isPeak) {
            const pKey = `${el.id}::s${segSlot}`;
            peaks = this.peakHoldMap.get(pKey) || null;
            if (!peaks || peaks.length !== n) {
                peaks = new Float32Array(n);
                this.peakHoldMap.set(pKey, peaks);
            }
        }
        const fallSpeed = Math.max(18, Math.min(this.width, this.height) * 0.24) * Math.max(0.004, dt);

        const pushRoundedCap = (
            cxCap: number,
            cyCap: number,
            dirX: number,
            dirY: number,
            tanX: number,
            tanY: number,
            rad: number,
            colCap: RGBA
        ) => {
            if (rad < 0.9) return;
            const capSegs = 6;
            for (let c = 0; c < capSegs; c++) {
                const a0 = (c / capSegs) * Math.PI;
                const a1 = ((c + 1) / capSegs) * Math.PI;
                const c0x = cxCap + (tanX * Math.cos(a0) + dirX * Math.sin(a0)) * rad;
                const c0y = cyCap + (tanY * Math.cos(a0) + dirY * Math.sin(a0)) * rad;
                const c1x = cxCap + (tanX * Math.cos(a1) + dirX * Math.sin(a1)) * rad;
                const c1y = cyCap + (tanY * Math.cos(a1) + dirY * Math.sin(a1)) * rad;
                this.pushColorVert(verts, cxCap, cyCap, colCap);
                this.pushColorVert(verts, c0x, c0y, colCap);
                this.pushColorVert(verts, c1x, c1y, colCap);
            }
        };

        for (let i = 0; i < n; i++) {
            const nd = nodes[i];
            const outX = -nd.nx;
            const outY = -nd.ny;
            const tanX = -outY;
            const tanY = outX;

            const hRaw = Math.abs(seg.fixedHeight) > 0.01 ? seg.fixedHeight : nd.height * seg.barHeightMultiplier;
            const innerOffset = seg.mirror || isDualMirror ? -hRaw * (isDualMirror ? 0.65 : 1.0) : 0;
            const outerOffset = hRaw;

            const ix = nd.x + outX * innerOffset;
            const iy = nd.y + outY * innerOffset;
            const ox = nd.x + outX * outerOffset;
            const oy = nd.y + outY * outerOffset;

            let outerHalfW = halfBaseW;
            if (seg.type === 'SharpBars') {
                outerHalfW = halfBaseW * 0.14;
            } else if (isPeak) {
                outerHalfW = halfBaseW * 0.78;
            } else if (seg.barWidthAffectedByShape && shape.type === 'Circle') {
                const rInner = Math.max(8, Math.hypot(ix - box.cx, iy - box.cy));
                const rOuter = Math.max(8, Math.hypot(ox - box.cx, oy - box.cy));
                outerHalfW = halfBaseW * (rOuter / rInner);
            }

            const col = this.sampleSegmentColor(el, seg, i, n, colorOffset, time);
            const tipCol: RGBA = isCapsule || isDualMirror
                ? {
                      r: Math.min(1.0, col.r * 1.18 + 0.08),
                      g: Math.min(1.0, col.g * 1.18 + 0.08),
                      b: Math.min(1.0, col.b * 1.18 + 0.08),
                      a: col.a,
                  }
                : col;
            const innerCol: RGBA = isDualMirror
                ? { r: col.r * 0.78, g: col.g * 0.78, b: col.b * 0.78, a: Math.max(0.2, col.a * 0.72) }
                : col;

            const p1x = ix + tanX * halfBaseW;
            const p1y = iy + tanY * halfBaseW;
            const p2x = ix - tanX * halfBaseW;
            const p2y = iy - tanY * halfBaseW;
            const p3x = ox + tanX * outerHalfW;
            const p3y = oy + tanY * outerHalfW;
            const p4x = ox - tanX * outerHalfW;
            const p4y = oy - tanY * outerHalfW;

            this.pushColorVert(verts, p1x, p1y, innerCol);
            this.pushColorVert(verts, p2x, p2y, innerCol);
            this.pushColorVert(verts, p3x, p3y, tipCol);

            this.pushColorVert(verts, p3x, p3y, tipCol);
            this.pushColorVert(verts, p2x, p2y, innerCol);
            this.pushColorVert(verts, p4x, p4y, tipCol);

            // Outer rounded cap for `RoundBars`, `CapsuleBars`, `DualMirrorBars`
            if (isRounded && outerHalfW >= 0.9) {
                pushRoundedCap(ox, oy, outX, outY, tanX, tanY, outerHalfW, tipCol);
            }
            // Inner rounded cap for `CapsuleBars` & `DualMirrorBars`
            if ((isCapsule || isDualMirror) && halfBaseW >= 0.9) {
                pushRoundedCap(ix, iy, -outX, -outY, tanX, tanY, halfBaseW, innerCol);
            }

            // Luminous center seam bead for `DualMirrorBars`
            if (isDualMirror) {
                const seamW = halfBaseW * 1.15;
                const seamH = Math.max(1.2, halfBaseW * 0.48);
                const whiteCore: RGBA = { r: 1, g: 1, b: 1, a: Math.min(1, col.a * 0.88) };
                this.pushColorVert(verts, nd.x + tanX * seamW + outX * seamH, nd.y + tanY * seamW + outY * seamH, whiteCore);
                this.pushColorVert(verts, nd.x - tanX * seamW + outX * seamH, nd.y - tanY * seamW + outY * seamH, whiteCore);
                this.pushColorVert(verts, nd.x + tanX * seamW - outX * seamH, nd.y + tanY * seamW - outY * seamH, whiteCore);
                this.pushColorVert(verts, nd.x + tanX * seamW - outX * seamH, nd.y + tanY * seamW - outY * seamH, whiteCore);
                this.pushColorVert(verts, nd.x - tanX * seamW + outX * seamH, nd.y - tanY * seamW + outY * seamH, whiteCore);
                this.pushColorVert(verts, nd.x - tanX * seamW - outX * seamH, nd.y - tanY * seamW - outY * seamH, whiteCore);
            }

            // Floating Peak-Hold Cap for `PeakBars`
            if (peaks) {
                const targetPeak = Math.max(0, hRaw);
                if (targetPeak >= peaks[i]) {
                    peaks[i] = targetPeak;
                } else {
                    peaks[i] = Math.max(targetPeak, peaks[i] - fallSpeed);
                }
                const capOff = peaks[i] + Math.max(4.5, halfBaseW * 1.65);
                const capThick = Math.max(2.2, halfBaseW * 0.95);
                const capHalfW = Math.max(1.6, outerHalfW * 1.18);
                const pcx = nd.x + outX * capOff;
                const pcy = nd.y + outY * capOff;
                const peakCol: RGBA = {
                    r: Math.min(1.0, col.r * 0.6 + 0.45),
                    g: Math.min(1.0, col.g * 0.6 + 0.45),
                    b: Math.min(1.0, col.b * 0.6 + 0.45),
                    a: Math.min(1.0, col.a * 0.96),
                };
                const q1x = pcx + tanX * capHalfW;
                const q1y = pcy + tanY * capHalfW;
                const q2x = pcx - tanX * capHalfW;
                const q2y = pcy - tanY * capHalfW;
                const q3x = pcx + outX * capThick + tanX * capHalfW;
                const q3y = pcy + outY * capThick + tanY * capHalfW;
                const q4x = pcx + outX * capThick - tanX * capHalfW;
                const q4y = pcy + outY * capThick - tanY * capHalfW;
                this.pushColorVert(verts, q1x, q1y, peakCol);
                this.pushColorVert(verts, q2x, q2y, peakCol);
                this.pushColorVert(verts, q3x, q3y, peakCol);
                this.pushColorVert(verts, q3x, q3y, peakCol);
                this.pushColorVert(verts, q2x, q2y, peakCol);
                this.pushColorVert(verts, q4x, q4y, peakCol);
            }
        }

        this.drawColorTriangles(verts, blendMode);
    }

    /**
     * `BlurStackEffectElement` (`pulse.engine` + `blurh_frag.frag` + `blurv_frag.frag`):
     * 1. Optionally draws `showUnblurredContentUnder` from `Comp[sourceCompositionIndex]`
     * 2. Runs multi-pass Sigma 3.0 9-tap separable Gaussian Blur proportional to `blurRadius * blurMultiplier`
     * 3. Draws the 3 UV-scaled colored halos (`3layer -> 2layer -> 1layer`) from center `(0.5, 0.5)`
     * 4. Optionally draws `showUnblurredContent` crisp on top!
     */
    private renderBlurEffectElement(el: PulseBlurEffectElement, targetFbo: FboTarget, ctx: PulseMeasureContext) {
        const srcIdx = el.sourceCompositionIndex;
        if (srcIdx <= 0 || srcIdx >= this.compFbos.length) return;
        const srcFbo = this.compFbos[srcIdx];
        const box = this.computeElementBox(el, ctx);
        const maskInfo = this.resolveMaskTexture(el.maskImage, 0);
        const glowMult = Math.max(0, this.scene!.overrides.glowIntensityMultiplier);

        // 1. `showUnblurredContentUnder` (`this.O` in `Qf.B`)
        if (el.showUnblurredContentUnder) {
            this.drawFxLightQuad(
                box,
                srcFbo.texture,
                true,
                el.blendModeContent,
                { r: 1, g: 1, b: 1, a: 1 },
                1.0,
                0,
                3,
                1,
                0,
                1,
                maskInfo.tex,
                maskInfo.isFbo,
                maskInfo.hasMask,
                0
            );
        }

        // 2. Blur Stack (`blurRadius * blurMultiplier`)
        if (glowMult > 0.01 && el.blurRadius > 0.01 && this.blurHalfA && this.blurHalfB) {
            const totalSpread = el.blurRadius * el.blurMultiplier;
            const blurredTex = this.blurTextureToHalfFbo(srcFbo.texture, true, totalSpread, targetFbo);

            // 3. Draw 3 UV-Scaled Halos (`length = 2` down to `0`: `3layer -> 2layer -> 1layer`)
            const layers: Array<{ scale: [number, number]; col: RGBA }> = [
                { scale: el.layer3Scale, col: el.layer3Color },
                { scale: el.layer2Scale, col: el.layer2Color },
                { scale: el.layer1Scale, col: el.layer1Color },
            ];

            for (let layerIdx = 0; layerIdx < layers.length; layerIdx++) {
                const halo = layers[layerIdx];
                const sx = halo.scale[0];
                const sy = halo.scale[1];
                if (sx === 0 || sy === 0) continue;

                // Exact `Qf.B` UV scaling around `(0.5, 0.5)`:
                const halfU = 0.5 / sx;
                const halfV = 0.5 / sy;
                const uvRect: [number, number, number, number] = [0.5 - halfU, 0.5 - halfV, 0.5 + halfU, 0.5 + halfV];

                const haloCol = this.applyElementMaterialTint(
                    el,
                    halo.col,
                    el.layer1Color,
                    ctx.time,
                    layerIdx / Math.max(1, layers.length)
                );

                // Combine `haloCol` with `el.color` tint (`Color2` in `blurv_frag.frag` when `el.color` != black)
                const baseBlack = el.color.r < 0.01 && el.color.g < 0.01 && el.color.b < 0.01;
                const haloTint: RGBA = {
                    r: haloCol.r * glowMult,
                    g: haloCol.g * glowMult,
                    b: haloCol.b * glowMult,
                    a: haloCol.a * Math.min(1.6, glowMult),
                };
                const colorize: [number, number, number] =
                    baseBlack || el.materialColorMode
                        ? [0, 0, 0]
                        : [el.color.r * 0.45, el.color.g * 0.45, el.color.b * 0.45];

                this.drawFxLightQuad(
                    box,
                    blurredTex,
                    true,
                    el.blendMode,
                    haloTint,
                    1.0,
                    0,
                    3,
                    1,
                    0,
                    1,
                    maskInfo.tex,
                    maskInfo.isFbo,
                    maskInfo.hasMask,
                    0,
                    uvRect,
                    colorize
                );
            }
        }

        // 4. `showUnblurredContent` (`this.N` in `Qf.B` — draws crisp unmasked content on top)
        if (el.showUnblurredContent) {
            this.drawFxLightQuad(
                box,
                srcFbo.texture,
                true,
                el.blendModeContent,
                { r: 1, g: 1, b: 1, a: 1 },
                1.0,
                0,
                3,
                1,
                0,
                1,
                this.whiteTexture,
                false,
                false,
                0
            );
        }
    }

    /**
     * `ParticlesElement` (`element_particles_element.html`):
     * Supports 2D & 3D (`perspectiveDepth`, `perspectiveFov`), `SpawnArea` (`Rectangle` / `HorizontalLine`),
     * `vectorRelativeToCenter`, `ForceField: Vortex`, `sideSineWave`, `trailLength` velocity-aligned sprite quads,
     * and real bundled Pulse soft particle textures (`particle_blur01`, `particle_circle_blur4`)!
     */
    private renderParticlesElement(
        el: PulseParticlesElement,
        _targetFbo: FboTarget,
        ctx: PulseMeasureContext,
        dt: number
    ) {
        if (
            !(el.perspectiveDepth > 1) &&
            (el.spawnAreaType === 'MetaballsGoo' ||
                el.spawnAreaType === 'GooeyOrbiters' ||
                el.spawnAreaType === 'AmoebaBlob')
        ) {
            this.renderGooShaderElement(el, ctx);
            return;
        }
        if (!(el.perspectiveDepth > 1) && el.spawnAreaType === 'SynapseGoo') {
            this.renderSynapseGooElement(el, ctx, dt);
            return;
        }
        if (!(el.perspectiveDepth > 1)) {
            if (el.spawnAreaType === 'FireworksBurst') {
                this.renderFireworksBurstElement(el, ctx, dt);
                return;
            }
            if (el.spawnAreaType === 'DnaHelix') {
                this.renderDnaHelixElement(el, ctx);
                return;
            }
            if (el.spawnAreaType === 'MatrixRain') {
                this.renderMatrixRainElement(el, ctx);
                return;
            }
            if (el.spawnAreaType === 'AuroraRibbons') {
                this.renderAuroraRibbonsElement(el, ctx);
                return;
            }
        }

        let sys = this.particleSystems.get(el.id);
        const cap = Math.min(900, Math.max(12, el.countLimit));
        if (!sys || sys.pool.length !== cap) {
            sys = {
                spawnAccumulator: 0,
                seedCounter: 1,
                pool: Array.from({ length: cap }, () => ({
                    alive: false,
                    age: 0,
                    lifetime: 1,
                    x: 0,
                    y: 0,
                    z: 0,
                    vx: 0,
                    vy: 0,
                    vz: 0,
                    orbitAngle: 0,
                    orbitBaseR: 0.42,
                    orbitSpeedFactor: 1,
                    orbitRiseOffset: 0,
                    orbitBuoyancy: 1,
                    orbitTurbulencePhase: 0,
                    colorSeed: 0,
                    sizeRand: 0,
                    sineFreq: 0,
                    sineMag: 0,
                    sinePhase: 0,
                    color: { r: 1, g: 1, b: 1, a: 1 },
                })),
                warmedUp: false,
            };
            this.particleSystems.set(el.id, sys);
        }

        const ov = this.scene!.overrides;
        const isOrganicFloat = !(el.perspectiveDepth > 1) && el.spawnAreaType === 'OrganicFloat';
        const isBoilingOrbit = !(el.perspectiveDepth > 1) && el.spawnAreaType === 'BoilingOrbit';
        const isCircleOrbit =
            !(el.perspectiveDepth > 1) &&
            (el.spawnAreaType === 'CircleOrbit' || el.spawnAreaType === 'Circle' || isBoilingOrbit);
        const box = this.computeElementBox(
            el,
            ctx,
            isCircleOrbit ? ov.orbScaleMultiplier : 1.0,
            isCircleOrbit ? ov.orbBeatBounceMultiplier * 0.35 : 1.0,
            1.0
        );
        const is3D = el.perspectiveDepth > 1 && !isCircleOrbit;
        const halfSpan = Math.max(24, Math.min(Math.abs(box.w), Math.abs(box.h)) * 0.5);
        const speedBoost = 1.0 + Math.max(0, evalPulseMeasureScalar(el.measureOverallSpeed, ctx)) * 1.35;

        const spawnOne = (state: ParticleSystemState, initialAgeFrac = 0) => {
            const slot = state.pool.find((p) => !p.alive);
            if (!slot) return;
            const s = state.seedCounter++;
            const r1 = this.hashRand(s * 1.17 + 0.1);
            const r2 = this.hashRand(s * 2.39 + 0.3);
            const r3 = this.hashRand(s * 3.73 + 0.7);
            const r4 = this.hashRand(s * 5.11 + 1.3);
            const r5 = this.hashRand(s * 7.19 + 1.9);

            slot.alive = true;
            slot.lifetime = Math.max(0.2, el.lifetime * (0.8 + r1 * 0.4));
            slot.age = initialAgeFrac * slot.lifetime;
            slot.colorSeed = r4;

            if (is3D) {
                const spread = Math.max(this.width, this.height) * 0.9;
                slot.x = (r1 - 0.5) * 2 * spread * el.scale[0];
                slot.y = (r2 - 0.5) * 2 * spread * el.scale[1];
                slot.z = initialAgeFrac > 0 ? 25 + (1 - initialAgeFrac) * el.perspectiveDepth : el.perspectiveDepth;
                const baseSpd = el.speed + r3 * el.speedRandom;
                slot.vx = 0;
                slot.vy = 0;
                slot.vz = -Math.max(25, baseSpd * 1.35);
            } else if (isOrganicFloat) {
                // Spawn softly across the full stage (or inside element bounds) with slow dreamy air drift
                const padX = this.width * 0.04;
                const padY = this.height * 0.04;
                slot.x = padX + r1 * Math.max(10, this.width - padX * 2);
                slot.y = padY + r2 * Math.max(10, this.height - padY * 2);
                slot.z = 0;
                const baseAngle = r5 * Math.PI * 2;
                const driftSpd = (el.speed * 0.22 + r3 * el.speedRandom * 0.16) * (0.45 + 0.55 * r4);
                slot.vx = Math.cos(baseAngle) * driftSpd;
                slot.vy = Math.sin(baseAngle) * driftSpd;
                slot.vz = 0;
                slot.orbitTurbulencePhase = r2 * Math.PI * 2;
                slot.orbitBuoyancy = 0.5 + r3 * 0.9;
                if (initialAgeFrac > 0) {
                    slot.x += slot.vx * slot.age * 0.4;
                    slot.y += slot.vy * slot.age * 0.4;
                }
            } else if (isCircleOrbit) {
                const orbitR = Math.max(0.06, el.orbitRadius ?? 0.44);
                const orbitBand = Math.max(0.005, el.orbitBandWidth ?? 0.16);
                const ringJit = r2 + r3 - 1.0; // smooth triangular concentration around center of ring
                slot.orbitBaseR = Math.max(0.04, orbitR + ringJit * orbitBand * 0.5);
                slot.orbitSpeedFactor =
                    (0.78 + r5 * 0.46) * Math.sqrt(Math.max(0.18, orbitR) / Math.max(0.1, slot.orbitBaseR));
                const baseAngVel = (el.orbitAngularSpeed ?? 1.35) * slot.orbitSpeedFactor;
                slot.orbitAngle = r1 * Math.PI * 2 + (initialAgeFrac > 0 ? baseAngVel * slot.age : 0);
                slot.orbitBuoyancy = 0.65 + r3 * 0.85;
                slot.orbitTurbulencePhase = r2 * Math.PI * 2;
                slot.orbitRiseOffset = isBoilingOrbit
                    ? (initialAgeFrac > 0 ? initialAgeFrac * (el.orbitRiseHeight ?? 1.75) * 0.82 * slot.orbitBuoyancy : 0)
                    : 0;

                const driftedR = Math.max(0.03, slot.orbitBaseR + (el.orbitRadialDrift ?? 0) * slot.age);
                const rPx = driftedR * halfSpan;
                const risePx = isBoilingOrbit ? slot.orbitRiseOffset * halfSpan : 0;
                slot.x = box.cx + Math.cos(slot.orbitAngle) * rPx;
                slot.y = box.cy + Math.sin(slot.orbitAngle) * rPx - risePx;
                slot.z = 0;

                const radSpd = (el.orbitRadialDrift ?? 0) * halfSpan;
                const riseVel = isBoilingOrbit ? (el.orbitRiseSpeed ?? 0.42) * slot.orbitBuoyancy * halfSpan : 0;
                slot.vx = -Math.sin(slot.orbitAngle) * baseAngVel * rPx + Math.cos(slot.orbitAngle) * radSpd;
                slot.vy = Math.cos(slot.orbitAngle) * baseAngVel * rPx + Math.sin(slot.orbitAngle) * radSpd - riseVel;
                slot.vz = 0;
            } else {
                if (el.spawnAreaType === 'HorizontalLine') {
                    if (el.verticalOrientation) {
                        slot.x = box.cx;
                        slot.y = box.top + r1 * box.h;
                    } else {
                        slot.x = box.left + r1 * box.w;
                        slot.y = box.cy;
                    }
                } else {
                    slot.x = box.left + r1 * box.w;
                    slot.y = box.top + r2 * box.h;
                }
                slot.z = 0;

                let dirRad = (el.vectorAngle * Math.PI) / 180;
                if (el.vectorRelativeToCenter) {
                    dirRad = Math.atan2(slot.y - box.cy, slot.x - box.cx);
                    if (Math.hypot(slot.x - box.cx, slot.y - box.cy) < 4) {
                        dirRad = r5 * Math.PI * 2;
                    }
                } else if (el.useRandomVectorInstead) {
                    dirRad = r5 * Math.PI * 2;
                }

                const spd = el.speed + r3 * el.speedRandom;
                slot.vx = Math.cos(dirRad) * spd;
                slot.vy = Math.sin(dirRad) * spd;
                slot.vz = 0;

                if (initialAgeFrac > 0) {
                    slot.x += slot.vx * slot.age;
                    slot.y += slot.vy * slot.age;
                }
            }

            slot.sizeRand = r4 * el.endSizeRandom;
            slot.sineFreq = el.sideSineWaveFreq + r2 * el.sideSineWaveFreqRandom;
            slot.sineMag = el.sideSineWaveMag + r3 * el.sideSineWaveMagRandom;
            slot.sinePhase = r5 * Math.PI * 2;
            slot.color = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, r4, ctx.time, false);
        };

        // Pre-warm particle field on frame 0 so exports & preset switches start richly populated!
        if (!sys.warmedUp) {
            sys.warmedUp = true;
            const initialBurst = Math.min(cap, Math.floor(Math.min(2.5, el.lifetime) / Math.max(0.008, el.spawnTime)));
            for (let k = 0; k < initialBurst; k++) {
                spawnOne(sys, k / Math.max(1, initialBurst));
            }
        }

        sys.spawnAccumulator += dt;
        const stepSpawn = Math.max(0.006, el.spawnTime);
        let maxSpawnsThisFrame = 24;
        while (sys.spawnAccumulator >= stepSpawn && maxSpawnsThisFrame-- > 0) {
            sys.spawnAccumulator -= stepSpawn;
            spawnOne(sys, 0);
        }

        const pTexInfo = this.getInternalTexture(el.customImage);
        const tex = pTexInfo || this.whiteTexture;
        const fovRad = (el.perspectiveFov * Math.PI) / 180;
        const focal = (Math.min(this.width, this.height) * 0.5) / Math.max(0.15, Math.tan(fovRad * 0.42));

        const verts: number[] = [];

        for (let i = 0; i < sys.pool.length; i++) {
            const p = sys.pool[i];
            if (!p.alive) continue;

            p.age += dt;
            if (p.age >= p.lifetime) {
                p.alive = false;
                continue;
            }

            if (isOrganicFloat) {
                const driftAmt = Math.max(0.05, el.organicDriftStrength ?? 1.0);
                const lifeFrac = p.age / Math.max(0.01, p.lifetime);
                const nx = this.simplex.noise2D(p.x * 0.0028 + ctx.time * 0.085, p.y * 0.0028 - ctx.time * 0.042);
                const ny = this.simplex.noise2D(p.y * 0.0028 + ctx.time * 0.072 + 19.3, p.x * 0.0028 + ctx.time * 0.058 + 7.1);
                const gentleBeat = 1.0 + ctx.beat * 0.28 + (ctx.midEnergy ?? 0) * 0.18;
                const flowSpeed = (22.0 + el.speed * 0.18) * driftAmt * p.orbitBuoyancy * gentleBeat;

                p.x += (p.vx * 0.35 + nx * flowSpeed) * dt;
                p.y += (p.vy * 0.35 + ny * flowSpeed - 4.5 * driftAmt * p.orbitBuoyancy) * dt;

                // Softly wrap edges only when particle is still young; late-life particles fade organically in place
                if (lifeFrac < 0.72) {
                    if (p.x < -60) p.x += this.width + 120;
                    if (p.x > this.width + 60) p.x -= this.width + 120;
                    if (p.y < -60) p.y += this.height + 120;
                    if (p.y > this.height + 60) p.y -= this.height + 120;
                }
            } else if (isCircleOrbit) {
                const lifeFrac = p.age / Math.max(0.01, p.lifetime);
                const angVel = (el.orbitAngularSpeed ?? 1.35) * p.orbitSpeedFactor * speedBoost;
                p.orbitAngle += angVel * dt;

                if (isBoilingOrbit) {
                    const riseSpd = Math.max(0.02, el.orbitRiseSpeed ?? 0.42);
                    const maxRise = Math.max(0.35, el.orbitRiseHeight ?? 1.75);
                    const swirl = Math.max(0, el.orbitSwirlJitter ?? 0.65);
                    const beatSurge = 1.0 + ctx.beat * 0.95 + (ctx.bassEnergy ?? 0) * 0.55;

                    p.orbitRiseOffset += riseSpd * p.orbitBuoyancy * beatSurge * dt;
                    if (p.orbitRiseOffset >= maxRise) {
                        p.alive = false;
                        continue;
                    }

                    // Gentle radial simmer: bubbles billow slightly outward then converge gracefully as they float up
                    const expandCurve = Math.sin(lifeFrac * Math.PI * 0.85) * (0.09 + (el.orbitRadialDrift ?? 0.02));
                    const simmerR = Math.max(0.05, p.orbitBaseR + expandCurve);
                    const beatPush = 1.0 + (el.orbitBeatPush ?? 0.14) * ctx.beat * 1.35;
                    const wobbleR =
                        (Math.sin(p.age * (3.1 + p.sineFreq * 0.65) + p.orbitTurbulencePhase) * 0.032 +
                            Math.cos(p.age * 5.7 + p.sinePhase) * 0.016) *
                        swirl;
                    const rPx = Math.max(8, (simmerR * beatPush + wobbleR) * halfSpan);
                    const swayX = Math.sin(p.age * 3.4 + p.orbitTurbulencePhase) * swirl * 18.0 * Math.sqrt(lifeFrac);
                    const risePx = p.orbitRiseOffset * halfSpan;

                    p.x = box.cx + Math.cos(p.orbitAngle) * rPx + swayX;
                    p.y = box.cy + Math.sin(p.orbitAngle) * rPx * 0.86 - risePx;

                    const radSpd = (el.orbitRadialDrift ?? 0.02) * halfSpan * speedBoost;
                    const vyRise = riseSpd * p.orbitBuoyancy * beatSurge * halfSpan;
                    p.vx = -Math.sin(p.orbitAngle) * angVel * rPx + Math.cos(p.orbitAngle) * radSpd;
                    p.vy = Math.cos(p.orbitAngle) * angVel * rPx * 0.86 - vyRise;
                } else {
                    const driftedR = Math.max(0.03, p.orbitBaseR + (el.orbitRadialDrift ?? 0) * p.age);
                    const beatPush = 1.0 + (el.orbitBeatPush ?? 0.09) * ctx.beat * 1.45;
                    const wobbleR =
                        p.sineMag > 0.001 ? Math.sin(p.age * p.sineFreq + p.sinePhase) * p.sineMag * 0.015 : 0;
                    const rPx = Math.max(6, (driftedR * beatPush + wobbleR) * halfSpan);
                    p.x = box.cx + Math.cos(p.orbitAngle) * rPx;
                    p.y = box.cy + Math.sin(p.orbitAngle) * rPx;

                    const radSpd = (el.orbitRadialDrift ?? 0) * halfSpan * speedBoost;
                    p.vx = -Math.sin(p.orbitAngle) * angVel * rPx + Math.cos(p.orbitAngle) * radSpd;
                    p.vy = Math.cos(p.orbitAngle) * angVel * rPx + Math.sin(p.orbitAngle) * radSpd;
                }
            } else {
                p.vx += el.gravity[0] * dt;
                p.vy += el.gravity[1] * dt;

                if (el.forceField === 'Vortex') {
                    const dx = p.x - (is3D ? 0 : box.cx);
                    const dy = p.y - (is3D ? 0 : box.cy);
                    const vortexRate = 0.55 * dt;
                    const cosV = Math.cos(vortexRate);
                    const sinV = Math.sin(vortexRate);
                    const rx = dx * cosV - dy * sinV;
                    const ry = dx * sinV + dy * cosV;
                    p.x = (is3D ? 0 : box.cx) + rx;
                    p.y = (is3D ? 0 : box.cy) + ry;
                }

                p.x += p.vx * dt * speedBoost;
                p.y += p.vy * dt * speedBoost;
                p.z += p.vz * dt * speedBoost;
            }

            if (is3D && p.z <= 8) {
                p.alive = false;
                continue;
            }

            // 3-stage Pulse size & alpha curve (`startSize -> fadeInSize -> endSize`)
            const fadeT = Math.max(0.02, el.fadeInAndOutTime);
            let alphaEnv = 1.0;
            let stageSize = el.fadeInSize;
            if (isOrganicFloat) {
                const u = Math.max(0, Math.min(1, p.age / Math.max(0.01, p.lifetime)));
                const breathAmt = Math.max(0, Math.min(1.5, el.organicBreathAmount ?? 0.55));
                // Ultra-organic dreamy fade-in (first 24%) and slow silky dissolve to 0 (last 76%)
                let env = 0;
                if (u < 0.24) {
                    const f = u / 0.24;
                    env = Math.sin(f * Math.PI * 0.5);
                } else {
                    const f = (u - 0.24) / 0.76;
                    env = Math.pow(Math.max(0, 1.0 - f), 1.85);
                }
                const breath = 1.0 - breathAmt * 0.35 + breathAmt * 0.35 * Math.sin(p.age * (1.2 + p.sineFreq * 0.35) + p.orbitTurbulencePhase);
                alphaEnv = env * breath * (0.72 + (ctx.rms || 0) * 0.22 + ctx.beat * 0.14);
                stageSize = el.startSize + (el.fadeInSize - el.startSize) * Math.sin(u * Math.PI * 0.75);
                stageSize *= 0.85 + 0.3 * breath;
            } else if (isBoilingOrbit) {
                const lifeU = Math.min(1, p.age / Math.max(0.01, p.lifetime));
                const riseMax = Math.max(0.35, el.orbitRiseHeight ?? 1.75);
                const riseU = Math.min(1, p.orbitRiseOffset / riseMax);
                const envU = Math.max(lifeU, riseU);
                // Smooth boil-in, peak glow, then dissolve completely to 0 as particle floats away
                if (envU < 0.18) {
                    const f = envU / 0.18;
                    alphaEnv = f;
                    stageSize = el.startSize + (el.fadeInSize - el.startSize) * f;
                } else {
                    const f = (envU - 0.18) / 0.82;
                    alphaEnv = Math.pow(Math.max(0, 1.0 - f), 1.45);
                    // Subtle bubble expansion mid-rise then pop/shrink out
                    const bubblePop = f < 0.35 ? 1.0 + f * 0.45 : 1.15 - (f - 0.35) * 0.85;
                    stageSize = (el.fadeInSize + (el.endSize - el.fadeInSize) * f) * Math.max(0.25, bubblePop);
                }
                // Extra sparkling shimmer like sizzling embers / boiling plasma
                const shimmer = 0.78 + 0.22 * Math.sin(p.age * 9.5 + p.orbitTurbulencePhase);
                alphaEnv *= shimmer * (0.9 + ctx.beat * 0.35);
            } else if (p.age < fadeT) {
                const u = p.age / fadeT;
                alphaEnv = u;
                stageSize = el.startSize + (el.fadeInSize - el.startSize) * u;
            } else {
                const rem = Math.max(0.01, p.lifetime - fadeT);
                const u = Math.min(1, (p.age - fadeT) / rem);
                alphaEnv = 1.0 - u * 0.85;
                stageSize = el.fadeInSize + (el.endSize - el.fadeInSize) * u;
            }

            let screenX = p.x;
            let screenY = p.y;
            let projScale = 1.0;
            if (is3D) {
                projScale = focal / Math.max(10, p.z);
                const sineOff = Math.sin(p.age * p.sineFreq + p.sinePhase) * p.sineMag * 8;
                screenX = this.width * 0.5 + (p.x + sineOff) * projScale;
                screenY = this.height * 0.5 + p.y * projScale;
                const nearFade = Math.min(1, Math.max(0, (p.z - 8) / Math.max(10, el.nearCameraFadeOutDistance)));
                const farFade = Math.min(1, Math.max(0.05, 1.15 - p.z / el.perspectiveDepth));
                alphaEnv *= nearFade * farFade;
            } else if (!isCircleOrbit && !isOrganicFloat && p.sineMag > 0.001) {
                const spdLen = Math.max(1e-3, Math.hypot(p.vx, p.vy));
                const perpX = -p.vy / spdLen;
                const perpY = p.vx / spdLen;
                const wave = Math.sin(p.age * p.sineFreq + p.sinePhase) * p.sineMag * 12;
                screenX += perpX * wave;
                screenY += perpY * wave;
            }

            if (screenX < -120 || screenX > this.width + 120 || screenY < -120 || screenY > this.height + 120) {
                continue;
            }

            const baseRadius = Math.max(1.2, (stageSize + p.sizeRand * 0.25) * el.particleScale * 1.65 * projScale);
            const stretch =
                1.0 + el.trailLength * Math.hypot(p.vx, p.vy, p.vz) * speedBoost * 0.006;
            const rx = Math.min(90, baseRadius * el.sizeAspectRatio * stretch);
            const ry = Math.min(90, baseRadius);

            let ang = 0;
            if (el.velocityAngle) {
                if (is3D) {
                    ang = Math.atan2(screenY - this.height * 0.5, screenX - this.width * 0.5);
                } else {
                    ang = Math.atan2(p.vy, p.vx);
                }
            }

            // Evaluate Material Color LIVE every frame so changing 1 Cor / 2 Cores / Paleta / Arco-Íris updates all active particles instantaneously!
            const liveMatCol = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, p.colorSeed, ctx.time, false);
            const col: RGBA = {
                r: liveMatCol.r * el.color.r,
                g: liveMatCol.g * el.color.g,
                b: liveMatCol.b * el.color.b,
                a: Math.max(0, Math.min(1, liveMatCol.a * el.color.a * alphaEnv)),
            };
            if (col.a <= 0.004) continue;

            this.pushSpriteQuad(verts, screenX, screenY, rx, ry, ang, col);
            // Extra volumetric bokeh bright core for boiling particles so they shimmer like simmering embers/bubbles
            if (isBoilingOrbit && alphaEnv > 0.12) {
                const coreCol: RGBA = {
                    r: Math.min(1.0, col.r * 0.5 + 0.5),
                    g: Math.min(1.0, col.g * 0.5 + 0.5),
                    b: Math.min(1.0, col.b * 0.5 + 0.5),
                    a: Math.min(1.0, col.a * 0.78),
                };
                this.pushSpriteQuad(verts, screenX, screenY, rx * 0.42, ry * 0.42, ang, coreCol);
            }
            if (el.mirrorX) {
                this.pushSpriteQuad(verts, this.width - screenX, screenY, rx, ry, Math.PI - ang, col);
            }
            if (el.mirrorY) {
                this.pushSpriteQuad(verts, screenX, this.height - screenY, rx, ry, -ang, col);
            }
        }

        if (verts.length > 0) {
            this.drawBatchedTexturedSprites(verts, tex, el.blendMode);
        }
    }

    /**
     * `MotionBlurEffectElement` (`buffer_motion_blur_frag.frag` — Sigma 3.0 9-tap radial & directional zoom blur)
     */
    private renderMotionBlurElement(el: PulseMotionBlurEffectElement, targetFbo: FboTarget, ctx: PulseMeasureContext) {
        const srcComp = this.parseCompRef(el.targetImage);
        if (srcComp <= 0 || srcComp >= this.compFbos.length || !this.fxScratchFbo) return;
        const srcTex = this.compFbos[srcComp].texture;
        const box = this.computeElementBox(el, ctx);

        if (el.showUnblurredContentUnder) {
            this.drawFxLightQuad(box, srcTex, true, el.blendModeContent, { r: 1, g: 1, b: 1, a: 1 }, 1, 0, 3, 1, 0, 1, this.whiteTexture, false, false, 0);
        }

        const mult = evalPulseMeasureScalar(el.blurAmountMultiplier, ctx);
        let posAmtX = 0;
        let posAmtY = 0;
        let scaleAmtX = 0;
        let scaleAmtY = 0;

        if (el.motionSource === 'Manual') {
            const [px, py] = evalPulseMeasureVec2(el.posBlurAmount, ctx);
            const [sx, sy] = evalPulseMeasureVec2(el.scaleBlurAmount, ctx);
            posAmtX = (px - 0.5) * 0.025 * mult;
            posAmtY = (py - 0.5) * 0.025 * mult;
            scaleAmtX = sx * 0.06 * mult * (0.4 + ctx.beat);
            scaleAmtY = sy * 0.06 * mult * (0.4 + ctx.beat);
        } else {
            const prev = this.prevTransforms.get(el.id) || { cx: box.cx, cy: box.cy, sx: box.w, sy: box.h };
            const dx = (box.cx - prev.cx) / Math.max(1, this.width);
            const dy = (box.cy - prev.cy) / Math.max(1, this.height);
            const dsx = (box.w - prev.sx) / Math.max(1, this.width);
            const dsy = (box.h - prev.sy) / Math.max(1, this.height);
            this.prevTransforms.set(el.id, { cx: box.cx, cy: box.cy, sx: box.w, sy: box.h });

            posAmtX = dx * 0.45 * mult;
            posAmtY = -dy * 0.45 * mult; // FBO Y is bottom-up
            scaleAmtX = Math.max(Math.abs(dsx) * 0.6, ctx.beat * 0.022) * mult;
            scaleAmtY = Math.max(Math.abs(dsy) * 0.6, ctx.beat * 0.022) * mult;
        }

        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fxScratchFbo.fbo);
        gl.viewport(0, 0, this.fxScratchFbo.width, this.fxScratchFbo.height);
        gl.disable(gl.BLEND);

        gl.useProgram(this.motionBlurProg.program);
        this.bindClipQuad(this.motionBlurProg.aClip, this.motionBlurProg.aUv);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(this.motionBlurProg.uTex, 0);
        gl.uniform2f(this.motionBlurProg.uPosAmount, posAmtX, posAmtY);
        gl.uniform2f(this.motionBlurProg.uScaleAmount, scaleAmtX, scaleAmtY);
        const mbTint = this.applyElementMaterialTint(el, el.color, el.color, ctx.time, 0.25);
        gl.uniform4f(this.motionBlurProg.uTint, mbTint.r, mbTint.g, mbTint.b, mbTint.a);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo.fbo);
        gl.viewport(0, 0, targetFbo.width, targetFbo.height);
        gl.enable(gl.BLEND);

        this.drawFxLightQuad(box, this.fxScratchFbo.texture, true, el.blendMode, { r: 1, g: 1, b: 1, a: 1 }, 1, 0, 3, 1, 0, 1, this.whiteTexture, false, false, 0);

        if (el.showUnblurredContent) {
            this.drawFxLightQuad(box, srcTex, true, el.blendModeContent, { r: 1, g: 1, b: 1, a: 1 }, 1, 0, 3, 1, 0, 1, this.whiteTexture, false, false, 0);
        }
    }

    /**
     * `RgbSplitEffectElement` (`buffer_rgb_split_frag.frag` — Custom 3-channel `splitColor0..2` chromatic split)
     */
    private renderRgbSplitElement(el: PulseRgbSplitEffectElement, targetFbo: FboTarget, ctx: PulseMeasureContext) {
        const srcComp = this.parseCompRef(el.targetImage);
        if (srcComp <= 0 || srcComp >= this.compFbos.length || !this.fxScratchFbo) return;
        const srcTex = this.compFbos[srcComp].texture;
        const box = this.computeElementBox(el, ctx);

        if (el.showUnblurredContentUnder) {
            this.drawFxLightQuad(box, srcTex, true, el.blendModeContent, { r: 1, g: 1, b: 1, a: 1 }, 1, 0, 3, 1, 0, 1, this.whiteTexture, false, false, 0);
        }

        const [mulX, mulY] = evalPulseMeasureVec2(el.splitMultiplier, ctx);
        const [amtX, amtY] = evalPulseMeasureVec2(el.splitAmount, ctx);
        const dirX = amtX * mulX * 0.22;
        const dirY = amtY * mulY * 0.22;

        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fxScratchFbo.fbo);
        gl.viewport(0, 0, this.fxScratchFbo.width, this.fxScratchFbo.height);
        gl.disable(gl.BLEND);

        const sp0 = el.materialColorMode
            ? this.applyElementMaterialTint(el, el.splitColor0, el.splitColor1, ctx.time, 0.0)
            : el.splitColor0;
        const sp1 = el.materialColorMode
            ? this.applyElementMaterialTint(el, el.splitColor1, el.splitColor2, ctx.time, 0.34)
            : el.splitColor1;
        const sp2 = el.materialColorMode
            ? this.applyElementMaterialTint(el, el.splitColor2, el.splitColor0, ctx.time, 0.68)
            : el.splitColor2;
        const rgbOutTint: RGBA = {
            r: el.color.r,
            g: el.color.g,
            b: el.color.b,
            a: Math.max(0, Math.min(1, el.color.a * (el.materialOpacity ?? 1.0))),
        };

        gl.useProgram(this.rgbSplitProg.program);
        this.bindClipQuad(this.rgbSplitProg.aClip, this.rgbSplitProg.aUv);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(this.rgbSplitProg.uTex, 0);
        gl.uniform2f(this.rgbSplitProg.uDirAmount, dirX, dirY);
        gl.uniform3f(this.rgbSplitProg.uSplit0, sp0.r, sp0.g, sp0.b);
        gl.uniform3f(this.rgbSplitProg.uSplit1, sp1.r, sp1.g, sp1.b);
        gl.uniform3f(this.rgbSplitProg.uSplit2, sp2.r, sp2.g, sp2.b);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo.fbo);
        gl.viewport(0, 0, targetFbo.width, targetFbo.height);
        gl.enable(gl.BLEND);

        this.drawFxLightQuad(box, this.fxScratchFbo.texture, true, el.blendMode, rgbOutTint, 1, 0, 3, 1, 0, 1, this.whiteTexture, false, false, 0);

        if (el.showUnblurredContent) {
            this.drawFxLightQuad(box, srcTex, true, el.blendModeContent, { r: 1, g: 1, b: 1, a: 1 }, 1, 0, 3, 1, 0, 1, this.whiteTexture, false, false, 0);
        }
    }

    /**
     * `MirrorEffectElement` (`element_mirror_effect.html`)
     */
    private renderMirrorElement(el: PulseMirrorEffectElement, _targetFbo: FboTarget, ctx: PulseMeasureContext) {
        const srcComp = this.parseCompRef(el.targetImage);
        if (srcComp <= 0 || srcComp >= this.compFbos.length) return;
        const srcTex = this.compFbos[srcComp].texture;
        const box = this.computeElementBox(el, ctx);

        const h = el.mirrorMode === 'Horizontal' || el.mirrorMode === 'HorizontalAndVertical';
        const v = el.mirrorMode === 'Vertical' || el.mirrorMode === 'HorizontalAndVertical';
        const flip = el.flipMirror;

        // Subdivide quad into 4 quadrants with mirrored UVs
        const mx = box.left + box.w * 0.5;
        const my = box.top + box.h * 0.5;
        const uEdge = h ? (flip ? 1.0 : 0.0) : 0.0;
        const uRight = h ? (flip ? 1.0 : 0.0) : 1.0;
        const vTop = v ? (flip ? 1.0 : 0.0) : 0.0;
        const vBot = v ? (flip ? 1.0 : 0.0) : 1.0;

        const quads: Array<{ l: number; t: number; w: number; h: number; uv: [number, number, number, number] }> = [
            { l: box.left, t: box.top, w: box.w * 0.5, h: box.h * 0.5, uv: [uEdge, vTop, 0.5, 0.5] },
            { l: mx, t: box.top, w: box.w * 0.5, h: box.h * 0.5, uv: [0.5, vTop, uRight, 0.5] },
            { l: box.left, t: my, w: box.w * 0.5, h: box.h * 0.5, uv: [uEdge, 0.5, 0.5, vBot] },
            { l: mx, t: my, w: box.w * 0.5, h: box.h * 0.5, uv: [0.5, 0.5, uRight, vBot] },
        ];

        for (let qIdx = 0; qIdx < quads.length; qIdx++) {
            const q = quads[qIdx];
            const qTint = this.applyElementMaterialTint(el, el.color, el.color, ctx.time, qIdx * 0.25);
            this.drawFxLightQuad(
                { left: q.l, top: q.t, w: q.w, h: q.h, cx: q.l + q.w * 0.5, cy: q.t + q.h * 0.5, rotRad: 0 },
                srcTex,
                true,
                el.blendMode,
                qTint,
                1,
                0,
                3,
                1,
                0,
                1,
                this.whiteTexture,
                false,
                false,
                0,
                q.uv
            );
        }
    }

    /**
     * `TextElement` (`{Artist}`, `{Title}`, `{ArtistOrTitle}`, `{TimeCurrent}`, `{TimeRemaining}`)
     */
    private renderTextElement(el: PulseTextElement, _targetFbo: FboTarget, ctx: PulseMeasureContext) {
        const ov = this.scene!.overrides;
        if (!ov.showTextElements) return;

        const fmtTime = (sec: number) => {
            const s = Math.max(0, Math.floor(sec));
            return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
        };

        const title = ov.customTitle.trim();
        const artist = ov.customArtist.trim();
        const resolvedText = el.text
            .replace(/\{Artist\}/gi, artist)
            .replace(/\{Title\}/gi, title)
            .replace(/\{ArtistOrTitle\}/gi, artist && title ? `${artist} — ${title}` : title || artist)
            .replace(/\{ArtistAndTitle\}/gi, artist && title ? `${artist} - ${title}` : title || artist)
            .replace(/\{TimeCurrent\}/gi, fmtTime(ctx.time))
            .replace(/\{TimeRemaining\}/gi, fmtTime(Math.max(0, this.trackDuration - ctx.time)))
            .replace(/\{TimeLength\}/gi, fmtTime(this.trackDuration))
            .trim();

        if (!resolvedText) return;

        const fontPx = Math.max(14, Math.round(el.fontSize * (Math.min(this.width, this.height) / 720) * 1.1));
        const cacheKey = `${resolvedText}|${fontPx}`;
        let entry = this.textTextures.get(el.id);

        if (!entry || entry.key !== cacheKey) {
            const c = document.createElement('canvas');
            const cctx = c.getContext('2d')!;
            cctx.font = `700 ${fontPx}px Inter, system-ui, -apple-system, sans-serif`;
            const m = cctx.measureText(resolvedText);
            const tw = Math.max(16, Math.ceil(m.width + fontPx * 0.8));
            const th = Math.max(16, Math.ceil(fontPx * 1.6));
            c.width = tw;
            c.height = th;

            cctx.clearRect(0, 0, tw, th);
            cctx.font = `700 ${fontPx}px Inter, system-ui, -apple-system, sans-serif`;
            cctx.textAlign = 'center';
            cctx.textBaseline = 'middle';
            cctx.fillStyle = '#ffffff';
            cctx.fillText(resolvedText, tw * 0.5, th * 0.5);

            const tex = entry ? entry.tex : this.mustCreateTexture();
            this.uploadHtmlMediaTexture(c as any, tex);
            entry = { tex, key: cacheKey, w: tw, h: th };
            this.textTextures.set(el.id, entry);
        }

        const box = this.computeElementBox(el, ctx);
        const drawBox = {
            left: box.cx - entry.w * 0.5,
            top: box.cy - entry.h * 0.5,
            w: entry.w,
            h: entry.h,
            cx: box.cx,
            cy: box.cy,
            rotRad: box.rotRad,
            minDim: box.minDim,
        };

        const txtTint = this.applyElementMaterialTint(el, el.color, el.color, ctx.time, 0.0);
        this.drawFxLightQuad(
            drawBox,
            entry.tex,
            false,
            el.blendMode || 'Alpha',
            txtTint,
            1.0,
            0,
            3,
            1,
            0,
            1,
            this.whiteTexture,
            false,
            false,
            0
        );
    }

    // =========================================================================
    // LOW-LEVEL WEBGL PASSES, TEXTURE RESOLUTION & SHADERS
    // =========================================================================

    private parseCompRef(str: string): number {
        if (!str || !str.startsWith('composition:')) return -1;
        const n = Number(str.split(':')[1]);
        return Number.isFinite(n) ? Math.round(n) : -1;
    }

    private resolveTextureSource(
        el: PulseImageElement,
        currentCompIdx: number
    ): { tex: WebGLTexture | null; isFbo: boolean; w: number; h: number } {
        const ref = el.customImage;

        // 1. Sub-composition FBO reference (`composition:1..N`)
        const compIdx = this.parseCompRef(ref);
        if (compIdx >= 0 && compIdx < this.compFbos.length && compIdx !== currentCompIdx) {
            return { tex: this.compFbos[compIdx].texture, isFbo: true, w: this.width, h: this.height };
        }

        // 2. Internal Pulse resource (`internalres:*`)
        if (ref.startsWith('internalres:')) {
            if (ref === 'internalres:white') return { tex: this.whiteTexture, isFbo: false, w: 4, h: 4 };
            if (ref === 'internalres:black') return { tex: this.blackTexture, isFbo: false, w: 4, h: 4 };
            if (ref === 'internalres:transparent') return { tex: this.transparentTexture, isFbo: false, w: 4, h: 4 };
            const internal = this.internalTextures.get(ref);
            if (internal && internal.ready) {
                return { tex: internal.tex, isFbo: false, w: internal.w, h: internal.h };
            }
            return { tex: this.whiteTexture, isFbo: false, w: 4, h: 4 };
        }

        // 3. Explicit custom dataURL / URL on element
        if (ref.startsWith('data:') || ref.startsWith('http') || ref.startsWith('/')) {
            const cached = this.getOrLoadUrlTexture(ref);
            if (cached && cached.ready) {
                return { tex: cached.tex, isFbo: false, w: cached.w, h: cached.h };
            }
        }

        // 4. Empty `customImage: ""` -> Pulse Album Art / User Background / User Center Logo!
        if (el.role === 'center') {
            if (this.logoTexture && this.logoImage) {
                return {
                    tex: this.logoTexture,
                    isFbo: false,
                    w: this.logoImage.naturalWidth || 512,
                    h: this.logoImage.naturalHeight || 512,
                };
            }
            // If `generatedAlbumArtHintForceGen` is explicitly 1 with dark/hollow disc (like preset layout/10/13),
            // AND user hasn't uploaded a Center Logo yet, check if color is transparent/black or show sleek studio emblem:
            if (el.generatedAlbumArtHintForceGen && el.generatedAlbumArtColor.a < 0.05) {
                return { tex: this.blackTexture, isFbo: false, w: 16, h: 16 };
            }
            // If user uploaded Background image (album cover) but no separate Logo yet, Pulse uses Album Art in center too!
            if (this.bgTexture && this.bgMedia instanceof HTMLImageElement) {
                return {
                    tex: this.bgTexture,
                    isFbo: false,
                    w: this.bgMedia.naturalWidth || 1280,
                    h: this.bgMedia.naturalHeight || 720,
                };
            }
            return { tex: this.fallbackCenterTexture, isFbo: false, w: 512, h: 512 };
        }

        // Role === 'background'
        if (this.bgTexture && this.bgMedia) {
            const w =
                this.bgMedia instanceof HTMLVideoElement
                    ? this.bgMedia.videoWidth || 1280
                    : this.bgMedia.naturalWidth || 1280;
            const h =
                this.bgMedia instanceof HTMLVideoElement
                    ? this.bgMedia.videoHeight || 720
                    : this.bgMedia.naturalHeight || 720;
            return { tex: this.bgTexture, isFbo: false, w, h };
        }
        // Like Pulse `blurredBorder: 1`: if user only uploaded Center Logo, use it as atmospheric background!
        if (this.logoTexture && this.logoImage && el.blurredBorder) {
            return {
                tex: this.logoTexture,
                isFbo: false,
                w: this.logoImage.naturalWidth || 512,
                h: this.logoImage.naturalHeight || 512,
            };
        }
        return { tex: this.fallbackBgTexture, isFbo: false, w: 512, h: 512 };
    }

    private resolveMaskTexture(
        maskRef: string,
        currentCompIdx: number
    ): { tex: WebGLTexture; isFbo: boolean; hasMask: boolean } {
        if (!maskRef || maskRef === 'internalres:transparent') {
            return { tex: this.whiteTexture, isFbo: false, hasMask: false };
        }
        const compIdx = this.parseCompRef(maskRef);
        if (compIdx >= 0 && compIdx < this.compFbos.length && compIdx !== currentCompIdx) {
            return { tex: this.compFbos[compIdx].texture, isFbo: true, hasMask: true };
        }
        if (maskRef.startsWith('internalres:')) {
            const internal = this.internalTextures.get(maskRef);
            if (internal && internal.ready) {
                return { tex: internal.tex, isFbo: false, hasMask: true };
            }
        }
        return { tex: this.whiteTexture, isFbo: false, hasMask: false };
    }

    private blurTextureToHalfFbo(
        srcTex: WebGLTexture,
        srcIsFbo: boolean,
        spreadAmount: number,
        restoreFbo: FboTarget,
        fitMode = 0,
        relAspect = 1,
        texTransform: [number, number, number, number] = [0, 0, 1, 0],
        srcAspect = 1
    ): WebGLTexture {
        const gl = this.gl;
        const hA = this.blurHalfA!;
        const hB = this.blurHalfB!;
        const qA = this.blurQuarterA!;
        const qB = this.blurQuarterB!;

        gl.disable(gl.BLEND);

        // If source is an HTMLImage (non-FBO), copy it upright into hB first
        let currentTex = srcTex;
        if (!srcIsFbo) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, hB.fbo);
            gl.viewport(0, 0, hB.width, hB.height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            this.drawFxLightQuad(
                { left: 0, top: 0, w: this.width, h: this.height, cx: this.width * 0.5, cy: this.height * 0.5, rotRad: 0 },
                srcTex,
                false,
                'Alpha',
                { r: 1, g: 1, b: 1, a: 1 },
                1,
                0,
                3,
                1,
                fitMode,
                relAspect,
                this.whiteTexture,
                false,
                false,
                0,
                [0, 0, 1, 1],
                [0, 0, 0],
                texTransform,
                srcAspect
            );
            gl.disable(gl.BLEND);
            currentTex = hB.texture;
        }

        const runPass = (inTex: WebGLTexture, outFbo: FboTarget, dx: number, dy: number) => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo.fbo);
            gl.viewport(0, 0, outFbo.width, outFbo.height);
            gl.useProgram(this.blurProg.program);
            this.bindClipQuad(this.blurProg.aClip, this.blurProg.aUv);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, inTex);
            gl.uniform1i(this.blurProg.uTex, 0);
            gl.uniform2f(this.blurProg.uDir, dx, dy);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
        };

        const r1 = Math.max(0.5, spreadAmount * 0.36);
        runPass(currentTex, hA, r1 / hA.width, 0);
        runPass(hA.texture, hB, 0, r1 / hB.height);

        // Downsample to quarter-res for ultra-silky wide Pulse BlurStack aura
        const r2 = Math.max(0.6, spreadAmount * 0.45);
        runPass(hB.texture, qA, r2 / qA.width, 0);
        runPass(qA.texture, qB, 0, r2 / qB.height);

        gl.bindFramebuffer(gl.FRAMEBUFFER, restoreFbo.fbo);
        gl.viewport(0, 0, restoreFbo.width, restoreFbo.height);
        gl.enable(gl.BLEND);
        return qB.texture;
    }

    private applyPulseBlendMode(mode: PulseBlendMode) {
        const gl = this.gl;
        gl.enable(gl.BLEND);
        switch (mode) {
            case 'PreMulAlpha':
                gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                break;
            case 'Add':
                gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                break;
            case 'AddAlpha':
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
                break;
            case 'Screen':
                gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                break;
            case 'Alpha':
            default:
                // Produces true premultiplied RGB + union Alpha in offscreen Composition FBOs!
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                break;
        }
    }

    private drawFxLightQuad(
        box: { left: number; top: number; w: number; h: number; cx: number; cy: number; rotRad: number },
        tex: WebGLTexture,
        isFbo: boolean,
        blendMode: PulseBlendMode,
        tint: RGBA,
        saturation: number,
        shapeMode: number,
        shapeSides: number,
        shapeRadius: number,
        fitMode: number,
        relAspect: number,
        maskTex: WebGLTexture,
        maskIsFbo: boolean,
        hasMask: boolean,
        maskMode: number,
        uvRect: [number, number, number, number] = [0, 0, 1, 1],
        colorize: [number, number, number] = [0, 0, 0],
        texTransform: [number, number, number, number] = [0, 0, 1, 0],
        srcAspect = 1
    ) {
        const gl = this.gl;
        this.applyPulseBlendMode(blendMode);

        const hw = box.w * 0.5;
        const hh = box.h * 0.5;
        const cos = Math.cos(box.rotRad);
        const sin = Math.sin(box.rotRad);
        const rot = (dx: number, dy: number): [number, number] => [
            box.cx + dx * cos - dy * sin,
            box.cy + dx * sin + dy * cos,
        ];

        const [x0, y0] = rot(-hw, -hh);
        const [x1, y1] = rot(hw, -hh);
        const [x2, y2] = rot(-hw, hh);
        const [x3, y3] = rot(hw, hh);

        const [u0, v0, u1, v1] = uvRect;
        const { r, g, b, a } = tint;
        const verts = new Float32Array([
            x0, y0, u0, v0, r, g, b, a,
            x1, y1, u1, v0, r, g, b, a,
            x2, y2, u0, v1, r, g, b, a,
            x2, y2, u0, v1, r, g, b, a,
            x1, y1, u1, v0, r, g, b, a,
            x3, y3, u1, v1, r, g, b, a,
        ]);

        gl.useProgram(this.fxLightProg.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynTexBuf);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW);

        const stride = 8 * 4;
        gl.enableVertexAttribArray(this.fxLightProg.aPos);
        gl.vertexAttribPointer(this.fxLightProg.aPos, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(this.fxLightProg.aUv);
        gl.vertexAttribPointer(this.fxLightProg.aUv, 2, gl.FLOAT, false, stride, 8);
        gl.enableVertexAttribArray(this.fxLightProg.aColor);
        gl.vertexAttribPointer(this.fxLightProg.aColor, 4, gl.FLOAT, false, stride, 16);

        gl.uniform2f(this.fxLightProg.uRes, this.width, this.height);
        gl.uniform1f(this.fxLightProg.uFlipY, isFbo ? 1.0 : 0.0);
        gl.uniform1f(this.fxLightProg.uFlipMaskY, maskIsFbo ? 1.0 : 0.0);
        gl.uniform1f(this.fxLightProg.uHasMask, hasMask ? 1.0 : 0.0);
        gl.uniform1f(this.fxLightProg.uMaskMode, maskMode);
        gl.uniform1f(this.fxLightProg.uSaturation, saturation);
        gl.uniform3f(this.fxLightProg.uColorize, colorize[0], colorize[1], colorize[2]);
        gl.uniform1f(this.fxLightProg.uShapeMode, shapeMode);
        gl.uniform1f(this.fxLightProg.uShapeSides, shapeSides);
        gl.uniform1f(this.fxLightProg.uShapeRadius, shapeRadius);
        const needPremul = blendMode === 'Add' || blendMode === 'Screen' || blendMode === 'PreMulAlpha';
        gl.uniform1f(this.fxLightProg.uFitMode, fitMode);
        gl.uniform1f(this.fxLightProg.uRelAspect, relAspect);
        gl.uniform1f(this.fxLightProg.uPremulMode, needPremul ? (isFbo ? 2.0 : 1.0) : 0.0);
        gl.uniform4f(
            this.fxLightProg.uTexTransform,
            texTransform[0],
            texTransform[1],
            texTransform[2],
            texTransform[3]
        );
        gl.uniform1f(this.fxLightProg.uSrcAspect, Math.max(0.05, srcAspect));

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(this.fxLightProg.uTex, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, maskTex);
        gl.uniform1i(this.fxLightProg.uMaskTex, 1);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disableVertexAttribArray(this.fxLightProg.aUv);
        gl.disableVertexAttribArray(this.fxLightProg.aColor);
    }

    private pushSpriteQuad(
        out: number[],
        cx: number,
        cy: number,
        rx: number,
        ry: number,
        angle: number,
        col: RGBA
    ) {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const x0 = cx + (-rx * cos - -ry * sin);
        const y0 = cy + (-rx * sin + -ry * cos);
        const x1 = cx + (rx * cos - -ry * sin);
        const y1 = cy + (rx * sin + -ry * cos);
        const x2 = cx + (-rx * cos - ry * sin);
        const y2 = cy + (-rx * sin + ry * cos);
        const x3 = cx + (rx * cos - ry * sin);
        const y3 = cy + (rx * sin + ry * cos);
        const { r, g, b, a } = col;

        out.push(
            x0, y0, 0, 0, r, g, b, a,
            x1, y1, 1, 0, r, g, b, a,
            x2, y2, 0, 1, r, g, b, a,
            x2, y2, 0, 1, r, g, b, a,
            x1, y1, 1, 0, r, g, b, a,
            x3, y3, 1, 1, r, g, b, a
        );
    }

    private drawBatchedTexturedSprites(verts: number[], tex: WebGLTexture, blendMode: PulseBlendMode) {
        const gl = this.gl;
        this.applyPulseBlendMode(blendMode);
        const arr = new Float32Array(verts);

        gl.useProgram(this.fxLightProg.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynTexBuf);
        gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STREAM_DRAW);

        const stride = 8 * 4;
        gl.enableVertexAttribArray(this.fxLightProg.aPos);
        gl.vertexAttribPointer(this.fxLightProg.aPos, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(this.fxLightProg.aUv);
        gl.vertexAttribPointer(this.fxLightProg.aUv, 2, gl.FLOAT, false, stride, 8);
        gl.enableVertexAttribArray(this.fxLightProg.aColor);
        gl.vertexAttribPointer(this.fxLightProg.aColor, 4, gl.FLOAT, false, stride, 16);

        gl.uniform2f(this.fxLightProg.uRes, this.width, this.height);
        gl.uniform1f(this.fxLightProg.uFlipY, 0);
        gl.uniform1f(this.fxLightProg.uFlipMaskY, 0);
        gl.uniform1f(this.fxLightProg.uHasMask, 0);
        gl.uniform1f(this.fxLightProg.uMaskMode, 0);
        gl.uniform1f(this.fxLightProg.uSaturation, 1);
        gl.uniform3f(this.fxLightProg.uColorize, 0, 0, 0);
        gl.uniform1f(this.fxLightProg.uShapeMode, 0);
        gl.uniform1f(this.fxLightProg.uShapeSides, 3);
        gl.uniform1f(this.fxLightProg.uShapeRadius, 1);
        const needPremul = blendMode === 'Add' || blendMode === 'Screen' || blendMode === 'PreMulAlpha';
        gl.uniform1f(this.fxLightProg.uFitMode, 0);
        gl.uniform1f(this.fxLightProg.uRelAspect, 1);
        gl.uniform1f(this.fxLightProg.uPremulMode, needPremul ? 1.0 : 0.0);
        gl.uniform4f(this.fxLightProg.uTexTransform, 0, 0, 1, 0);
        gl.uniform1f(this.fxLightProg.uSrcAspect, 1);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(this.fxLightProg.uTex, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.whiteTexture);
        gl.uniform1i(this.fxLightProg.uMaskTex, 1);

        gl.drawArrays(gl.TRIANGLES, 0, arr.length / 8);
        gl.disableVertexAttribArray(this.fxLightProg.aUv);
        gl.disableVertexAttribArray(this.fxLightProg.aColor);
    }

    private pushColorVert(out: number[], x: number, y: number, c: RGBA) {
        out.push(x, y, c.r, c.g, c.b, c.a);
    }

    private pushPremulColorVert(out: number[], x: number, y: number, c: RGBA) {
        out.push(x, y, c.r * c.a, c.g * c.a, c.b * c.a, c.a);
    }

    private drawColorTriangles(verts: number[], blendMode: PulseBlendMode) {
        if (verts.length === 0) return;
        const gl = this.gl;
        this.applyPulseBlendMode(blendMode);
        const arr = new Float32Array(verts);

        gl.useProgram(this.colorProg.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynColorBuf);
        gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STREAM_DRAW);

        const stride = 6 * 4;
        gl.enableVertexAttribArray(this.colorProg.aPos);
        gl.vertexAttribPointer(this.colorProg.aPos, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(this.colorProg.aColor);
        gl.vertexAttribPointer(this.colorProg.aColor, 4, gl.FLOAT, false, stride, 8);

        gl.uniform2f(this.colorProg.uRes, this.width, this.height);
        gl.drawArrays(gl.TRIANGLES, 0, arr.length / 6);
        gl.disableVertexAttribArray(this.colorProg.aColor);
    }

    private drawCircleOutlineRing(cx: number, cy: number, rIn: number, rOut: number, col: RGBA, blend: PulseBlendMode) {
        const segs = 128;
        const verts: number[] = [];
        for (let i = 0; i < segs; i++) {
            const a0 = (i / segs) * Math.PI * 2;
            const a1 = ((i + 1) / segs) * Math.PI * 2;
            const c0 = Math.cos(a0);
            const s0 = Math.sin(a0);
            const c1 = Math.cos(a1);
            const s1 = Math.sin(a1);
            this.pushColorVert(verts, cx + c0 * rIn, cy + s0 * rIn, col);
            this.pushColorVert(verts, cx + c0 * rOut, cy + s0 * rOut, col);
            this.pushColorVert(verts, cx + c1 * rIn, cy + s1 * rIn, col);

            this.pushColorVert(verts, cx + c1 * rIn, cy + s1 * rIn, col);
            this.pushColorVert(verts, cx + c0 * rOut, cy + s0 * rOut, col);
            this.pushColorVert(verts, cx + c1 * rOut, cy + s1 * rOut, col);
        }
        this.drawColorTriangles(verts, blend);
    }

    private bindClipQuad(aClip: number, aUv: number) {
        const gl = this.gl;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.clipQuadBuf);
        gl.enableVertexAttribArray(aClip);
        gl.vertexAttribPointer(aClip, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);
    }

    private hashRand(seed: number): number {
        const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
        return x - Math.floor(x);
    }

    // =========================================================================
    // FBO & TEXTURE ALLOCATION (100% OFFLINE BUNDLED ASSETS)
    // =========================================================================

    private ensureFboGraph(pw: number, ph: number, compCount: number) {
        const needCount = Math.max(4, compCount);
        const sizeChanged = this.compFbos.length > 0 && (this.compFbos[0].width !== pw || this.compFbos[0].height !== ph);

        if (sizeChanged) {
            for (const f of this.compFbos) this.deleteFbo(f);
            this.compFbos = [];
            this.deleteFbo(this.blurHalfA);
            this.deleteFbo(this.blurHalfB);
            this.deleteFbo(this.blurQuarterA);
            this.deleteFbo(this.blurQuarterB);
            this.deleteFbo(this.fxScratchFbo);
            this.blurHalfA = null;
            this.blurHalfB = null;
            this.blurQuarterA = null;
            this.blurQuarterB = null;
            this.fxScratchFbo = null;
        }

        while (this.compFbos.length < needCount) {
            this.compFbos.push(this.createFbo(pw, ph));
        }

        const hw = Math.max(2, Math.floor(pw * 0.5));
        const hh = Math.max(2, Math.floor(ph * 0.5));
        const qw = Math.max(2, Math.floor(pw * 0.28));
        const qh = Math.max(2, Math.floor(ph * 0.28));

        if (!this.blurHalfA) this.blurHalfA = this.createFbo(hw, hh);
        if (!this.blurHalfB) this.blurHalfB = this.createFbo(hw, hh);
        if (!this.blurQuarterA) this.blurQuarterA = this.createFbo(qw, qh);
        if (!this.blurQuarterB) this.blurQuarterB = this.createFbo(qw, qh);
        if (!this.fxScratchFbo) this.fxScratchFbo = this.createFbo(pw, ph);
    }

    private createFbo(w: number, h: number): FboTarget {
        const gl = this.gl;
        const tex = this.mustCreateTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

        const fbo = gl.createFramebuffer();
        if (!fbo) throw new Error('WebGL createFramebuffer failed');
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return { fbo, texture: tex, width: w, height: h };
    }

    private deleteFbo(f: FboTarget | null) {
        if (!f) return;
        this.gl.deleteFramebuffer(f.fbo);
        this.gl.deleteTexture(f.texture);
    }

    /**
     * 100% original procedural Canvas2D texture synthesis — zero external PNG dependencies,
     * instant synchronous GPU upload, and silky anti-aliased falloffs for 4K rendering.
     */
    private createProceduralTextureCanvas(key: string): HTMLCanvasElement {
        const c = document.createElement('canvas');
        const isComet = key.includes('particle_sharp');
        const isRainbow = key.includes('rainbow128');
        const isFlare = key.includes('lens_flare');
        const isVig = key.includes('vignette80');
        c.width = isComet || isFlare || isVig || isRainbow ? 256 : 128;
        c.height = isComet ? 64 : isRainbow ? 16 : c.width;
        const ctx = c.getContext('2d')!;
        const w = c.width;
        const h = c.height;
        const cx = w * 0.5;
        const cy = h * 0.5;

        if (isRainbow) {
            const g = ctx.createLinearGradient(0, 0, w, 0);
            g.addColorStop(0.0, '#ff2a5f');
            g.addColorStop(0.17, '#ffbe0b');
            g.addColorStop(0.33, '#22ff88');
            g.addColorStop(0.5, '#00f2fe');
            g.addColorStop(0.67, '#6366f1');
            g.addColorStop(0.83, '#c084fc');
            g.addColorStop(1.0, '#ff2a5f');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
        } else if (isVig) {
            const g = ctx.createRadialGradient(cx, cy, w * 0.2, cx, cy, w * 0.62);
            g.addColorStop(0.0, 'rgba(0,0,0,0)');
            g.addColorStop(0.65, 'rgba(0,0,0,0.35)');
            g.addColorStop(1.0, 'rgba(0,0,0,0.92)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
        } else if (isFlare) {
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
            g.addColorStop(0.0, 'rgba(255,255,255,1)');
            g.addColorStop(0.14, 'rgba(255,255,255,0.72)');
            g.addColorStop(0.45, 'rgba(255,255,255,0.16)');
            g.addColorStop(1.0, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            // Cross optical streak
            const streak = (ang: number, len: number, thick: number, alpha: number) => {
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(ang);
                const sg = ctx.createLinearGradient(-len, 0, len, 0);
                sg.addColorStop(0, 'rgba(255,255,255,0)');
                sg.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
                sg.addColorStop(1, 'rgba(255,255,255,0)');
                ctx.fillStyle = sg;
                ctx.fillRect(-len, -thick * 0.5, len * 2, thick);
                ctx.restore();
            };
            streak(0, cx, 8, 0.78);
            streak(Math.PI * 0.5, cx * 0.72, 6, 0.45);
            if (key.includes('_2')) {
                streak(Math.PI * 0.25, cx * 0.85, 5, 0.35);
                streak(-Math.PI * 0.25, cx * 0.85, 5, 0.35);
            }
        } else if (isComet) {
            const g = ctx.createLinearGradient(0, cy, w, cy);
            g.addColorStop(0.0, 'rgba(255,255,255,0)');
            g.addColorStop(0.62, 'rgba(255,255,255,0.42)');
            g.addColorStop(0.9, 'rgba(255,255,255,0.98)');
            g.addColorStop(1.0, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(cx * 1.15, cy, cx * 0.85, h * 0.24, 0, 0, Math.PI * 2);
            ctx.fill();
            const vg = ctx.createRadialGradient(w * 0.82, cy, 0, w * 0.82, cy, h * 0.42);
            vg.addColorStop(0, 'rgba(255,255,255,1)');
            vg.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = vg;
            ctx.fillRect(0, 0, w, h);
        } else if (key.includes('inv')) {
            const g = ctx.createRadialGradient(cx, cy, cx * 0.42, cx, cy, cx * 0.96);
            g.addColorStop(0.0, 'rgba(255,255,255,0)');
            g.addColorStop(0.45, 'rgba(255,255,255,0.95)');
            g.addColorStop(0.75, 'rgba(255,255,255,0.35)');
            g.addColorStop(1.0, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
        } else if (key.includes('blur01_more')) {
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
            g.addColorStop(0.0, 'rgba(255,255,255,0.72)');
            g.addColorStop(0.28, 'rgba(255,255,255,0.38)');
            g.addColorStop(0.6, 'rgba(255,255,255,0.1)');
            g.addColorStop(1.0, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
        } else if (key.includes('circle_w_a_64') && !key.includes('particle_')) {
            ctx.strokeStyle = 'rgba(255,255,255,0.96)';
            ctx.lineWidth = Math.max(4, w * 0.08);
            ctx.beginPath();
            ctx.arc(cx, cy, cx * 0.78, 0, Math.PI * 2);
            ctx.stroke();
        } else if (key.includes('particle_circle_w_a_64')) {
            ctx.fillStyle = 'rgba(255,255,255,0.96)';
            ctx.beginPath();
            ctx.arc(cx, cy, cx * 0.74, 0, Math.PI * 2);
            ctx.fill();
        } else if (key.includes('particle_circle_blur4')) {
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
            g.addColorStop(0.0, 'rgba(255,255,255,1)');
            g.addColorStop(0.42, 'rgba(255,255,255,0.88)');
            g.addColorStop(0.72, 'rgba(255,255,255,0.28)');
            g.addColorStop(1.0, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
        } else {
            // Pure Gaussian radial glow (`particle_blur01`, `_particle_blur0`, default)
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
            g.addColorStop(0.0, 'rgba(255,255,255,1)');
            g.addColorStop(0.22, 'rgba(255,255,255,0.82)');
            g.addColorStop(0.5, 'rgba(255,255,255,0.28)');
            g.addColorStop(0.78, 'rgba(255,255,255,0.06)');
            g.addColorStop(1.0, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
        }
        return c;
    }

    private preloadInternalTextures() {
        for (const key of PROCEDURAL_TEXTURE_KEYS) {
            const tex = this.mustCreateTexture();
            const canvas = this.createProceduralTextureCanvas(key);
            this.uploadHtmlMediaTexture(canvas, tex);
            this.internalTextures.set(key, {
                tex,
                ready: true,
                w: canvas.width,
                h: canvas.height,
            });
        }
    }

    private getInternalTexture(ref: string): WebGLTexture | null {
        const e = this.internalTextures.get(ref);
        return e && e.ready ? e.tex : null;
    }

    private getOrLoadUrlTexture(url: string) {
        let entry = this.customUrlTextures.get(url);
        if (!entry) {
            const tex = this.mustCreateTexture();
            entry = { tex, ready: false, w: 256, h: 256 };
            this.customUrlTextures.set(url, entry);
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                if (this.isDestroyed) return;
                this.uploadHtmlMediaTexture(img, tex);
                entry!.ready = true;
                entry!.w = img.naturalWidth || 256;
                entry!.h = img.naturalHeight || 256;
            };
            img.src = url;
        }
        return entry;
    }

    private createSolidTexture(r: number, g: number, b: number, a: number): WebGLTexture {
        const gl = this.gl;
        const tex = this.mustCreateTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, a]));
        return tex;
    }

    /**
     * Sleek built-in Vinyl / Orb Emblem texture (shown before user uploads their own Center Logo,
     * mimicking Pulse's generated album art disc so the Orb immediately looks 3D and rich!).
     */
    private createProceduralCenterTexture(): WebGLTexture {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d')!;
        const g = ctx.createRadialGradient(256, 200, 18, 256, 256, 256);
        g.addColorStop(0, '#1e293b');
        g.addColorStop(0.55, '#0b101d');
        g.addColorStop(1, '#04060b');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 512);

        // Subtle vinyl grooves + sheen
        ctx.strokeStyle = 'rgba(255,255,255,0.045)';
        ctx.lineWidth = 1.5;
        for (let r = 56; r <= 236; r += 12) {
            ctx.beginPath();
            ctx.arc(256, 256, r, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Diagonal studio light reflection
        const sheen = ctx.createLinearGradient(0, 0, 512, 512);
        sheen.addColorStop(0, 'rgba(56,189,248,0.16)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0.02)');
        sheen.addColorStop(1, 'rgba(236,72,153,0.14)');
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, 512, 512);

        // Center music emblem note/rings
        ctx.beginPath();
        ctx.arc(256, 256, 44, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(256, 256, 12, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fill();

        const tex = this.mustCreateTexture();
        this.uploadHtmlMediaTexture(c as any, tex);
        return tex;
    }

    private createProceduralBackdropTexture(): WebGLTexture {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d')!;
        const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 360);
        g.addColorStop(0, '#12192b');
        g.addColorStop(0.6, '#080c16');
        g.addColorStop(1, '#03050a');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 512);
        const tex = this.mustCreateTexture();
        this.uploadHtmlMediaTexture(c as any, tex);
        return tex;
    }

    private uploadHtmlMediaTexture(
        media: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
        existing: WebGLTexture | null
    ): WebGLTexture {
        const gl = this.gl;
        const tex = existing || this.mustCreateTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, media);
        return tex;
    }

    private mustCreateTexture(): WebGLTexture {
        const t = this.gl.createTexture();
        if (!t) throw new Error('WebGL createTexture failed');
        return t;
    }

    private mustCreateBuffer(): WebGLBuffer {
        const b = this.gl.createBuffer();
        if (!b) throw new Error('WebGL createBuffer failed');
        return b;
    }

    private buildClipQuadBuffer(): WebGLBuffer {
        const gl = this.gl;
        const buf = this.mustCreateBuffer();
        const data = new Float32Array([
            -1, -1, 0, 0,
             1, -1, 1, 0,
            -1,  1, 0, 1,
            -1,  1, 0, 1,
             1, -1, 1, 0,
             1,  1, 1, 1,
        ]);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        return buf;
    }

    // =========================================================================
    // EXACT pulse GLSL SHADER PROGRAMS
    // =========================================================================

    private compileProgram(vsSrc: string, fsSrc: string): WebGLProgram {
        const gl = this.gl;
        const compile = (type: number, src: string) => {
            const s = gl.createShader(type)!;
            gl.shaderSource(s, src);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
                const err = gl.getShaderInfoLog(s);
                gl.deleteShader(s);
                throw new Error(`GLSL compile error: ${err}`);
            }
            return s;
        };
        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        const prog = gl.createProgram()!;
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            throw new Error(`GLSL link error: ${gl.getProgramInfoLog(prog)}`);
        }
        return prog;
    }

    private buildColorProgram() {
        const vs = `
            attribute vec2 aPos;
            attribute vec4 aColor;
            uniform vec2 uRes;
            varying vec4 vColor;
            void main() {
                vec2 zeroToOne = aPos / uRes;
                vec2 clip = zeroToOne * 2.0 - 1.0;
                gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
                vColor = aColor;
            }
        `;
        const fs = `
            precision mediump float;
            varying vec4 vColor;
            void main() {
                gl_FragColor = vColor;
            }
        `;
        const program = this.compileProgram(vs, fs);
        return {
            program,
            aPos: this.gl.getAttribLocation(program, 'aPos'),
            aColor: this.gl.getAttribLocation(program, 'aColor'),
            uRes: this.gl.getUniformLocation(program, 'uRes')!,
        };
    }

    /**
     * Port of Pulse's `buffer_fx_light_frag.frag` + anti-aliased `Shape` (`Circle` / `SidedPolygon`) + aspect fit!
     */
    private buildFxLightProgram() {
        const vs = `
            attribute vec2 aPos;
            attribute vec2 aUv;
            attribute vec4 aColor;
            uniform vec2 uRes;
            varying vec2 vUv;
            varying vec4 vColor;
            void main() {
                vec2 zeroToOne = aPos / uRes;
                vec2 clip = zeroToOne * 2.0 - 1.0;
                gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
                vUv = aUv;
                vColor = aColor;
            }
        `;
        const fs = `
            precision highp float;
            varying vec2 vUv;
            varying vec4 vColor;

            uniform sampler2D uTex;
            uniform sampler2D uMaskTex;
            uniform float uFlipY;
            uniform float uFlipMaskY;
            uniform float uHasMask;
            uniform float uMaskMode;
            uniform float uSaturation;
            uniform vec3 uColorize;
            uniform float uShapeMode;
            uniform float uShapeSides;
            uniform float uShapeRadius;
            uniform float uFitMode;
            uniform float uRelAspect;
            uniform float uPremulMode;
            uniform vec4 uTexTransform;
            uniform float uSrcAspect;

            const vec3 W = vec3(0.2125, 0.7154, 0.0721);
            const float PI = 3.14159265359;

            void main() {
                // 1. Optional geometric Shape mask (Circle or N-sided Polygon with smooth 1.5% AA edge!)
                float shapeAlpha = 1.0;
                if (uShapeMode > 0.5) {
                    vec2 p = (vUv - vec2(0.5)) * 2.0; // -1..1
                    if (uShapeMode < 1.5) {
                        // Circle
                        float dist = length(p) / max(0.05, uShapeRadius);
                        shapeAlpha = 1.0 - smoothstep(0.982, 1.002, dist);
                    } else {
                        // N-Sided Regular Polygon (e.g. Triangle in preset layout)
                        float a = atan(p.x, -p.y) + PI;
                        float r = PI * 2.0 / max(3.0, uShapeSides);
                        float d = cos(floor(0.5 + a / r) * r - a) * length(p);
                        float lim = 0.5 * max(0.1, uShapeRadius);
                        shapeAlpha = 1.0 - smoothstep(lim - 0.015, lim + 0.015, d);
                    }
                    if (shapeAlpha <= 0.002) discard;
                }

                // 2. Aspect-ratio Cover / Contain UV mapping + User Pan / Zoom / Rotate
                vec2 sampleUv = vUv;
                if (uFitMode > 0.5 && uFitMode < 1.5) {
                    // Cover
                    if (uRelAspect > 1.0) {
                        sampleUv.x = (vUv.x - 0.5) / uRelAspect + 0.5;
                    } else {
                        sampleUv.y = (vUv.y - 0.5) * uRelAspect + 0.5;
                    }
                } else if (uFitMode >= 1.5) {
                    // Contain
                    if (uRelAspect > 1.0) {
                        sampleUv.y = (vUv.y - 0.5) * uRelAspect + 0.5;
                    } else {
                        sampleUv.x = (vUv.x - 0.5) / uRelAspect + 0.5;
                    }
                }

                // Apply user Zoom (z), Pan (xy) & Rotation (w) inside the frame/mask
                bool hasCustomTf = abs(uTexTransform.z - 1.0) > 0.001 || abs(uTexTransform.x) > 0.0005 || abs(uTexTransform.y) > 0.0005 || abs(uTexTransform.w) > 0.001;
                if (hasCustomTf) {
                    vec2 d = (sampleUv - vec2(0.5)) / max(0.1, uTexTransform.z);
                    d -= uTexTransform.xy;
                    if (abs(uTexTransform.w) > 0.001) {
                        float cs = cos(-uTexTransform.w);
                        float sn = sin(-uTexTransform.w);
                        d.x *= max(0.1, uSrcAspect);
                        d = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
                        d.x /= max(0.1, uSrcAspect);
                    }
                    sampleUv = d + vec2(0.5);
                }

                if (uFlipY > 0.5) {
                    sampleUv.y = 1.0 - sampleUv.y;
                }

                bool outOfBounds = (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0);
                vec4 c1 = outOfBounds && (uFitMode >= 1.5 || hasCustomTf)
                    ? vec4(0.0, 0.0, 0.0, 0.0)
                    : texture2D(uTex, clamp(sampleUv, 0.0, 1.0));

                // 3. Pulse Saturation & Colorize (buffer_fx_light_frag.frag lines 830-837)
                vec3 luma = vec3(dot(c1.rgb, W));
                c1.rgb = mix(luma, c1.rgb, uSaturation);
                c1 = vColor * c1;
                c1.rgb = (uColorize * c1.a) + c1.rgb;

                // 4. Optional MaskImage (Transparency or TransparencyAndBlacks as in preset layout, 3, 9, 17)
                if (uHasMask > 0.5) {
                    vec2 mUv = vUv;
                    if (uFlipMaskY > 0.5) mUv.y = 1.0 - mUv.y;
                    vec4 mCol = texture2D(uMaskTex, clamp(mUv, 0.0, 1.0));
                    float maskFactor = mCol.a;
                    if (uMaskMode > 0.5) {
                        float lightness = max(mCol.r, max(mCol.g, mCol.b));
                        maskFactor *= lightness;
                    }
                    c1 *= maskFactor;
                }

                c1.a *= shapeAlpha;
                if (uFlipY > 0.5) {
                    // Premultiplied FBO texture scaled by shapeAlpha
                    c1.rgb *= shapeAlpha;
                }
                if (uPremulMode > 0.5 && uPremulMode < 1.5) {
                    // Straight-alpha PNG (particles, lens flares, overlays) drawn with Add/Screen/PreMulAlpha
                    c1.rgb *= c1.a;
                } else if (uPremulMode >= 1.5) {
                    // Already-premultiplied FBO drawn with Add/Screen/PreMulAlpha -> scale RGB by tint alpha
                    c1.rgb *= vColor.a;
                }
                gl_FragColor = c1;
            }
        `;
        const p = this.compileProgram(vs, fs);
        const gl = this.gl;
        return {
            program: p,
            aPos: gl.getAttribLocation(p, 'aPos'),
            aUv: gl.getAttribLocation(p, 'aUv'),
            aColor: gl.getAttribLocation(p, 'aColor'),
            uRes: gl.getUniformLocation(p, 'uRes')!,
            uTex: gl.getUniformLocation(p, 'uTex')!,
            uMaskTex: gl.getUniformLocation(p, 'uMaskTex')!,
            uFlipY: gl.getUniformLocation(p, 'uFlipY')!,
            uFlipMaskY: gl.getUniformLocation(p, 'uFlipMaskY')!,
            uHasMask: gl.getUniformLocation(p, 'uHasMask')!,
            uMaskMode: gl.getUniformLocation(p, 'uMaskMode')!,
            uSaturation: gl.getUniformLocation(p, 'uSaturation')!,
            uColorize: gl.getUniformLocation(p, 'uColorize')!,
            uShapeMode: gl.getUniformLocation(p, 'uShapeMode')!,
            uShapeSides: gl.getUniformLocation(p, 'uShapeSides')!,
            uShapeRadius: gl.getUniformLocation(p, 'uShapeRadius')!,
            uFitMode: gl.getUniformLocation(p, 'uFitMode')!,
            uRelAspect: gl.getUniformLocation(p, 'uRelAspect')!,
            uPremulMode: gl.getUniformLocation(p, 'uPremulMode')!,
            uTexTransform: gl.getUniformLocation(p, 'uTexTransform')!,
            uSrcAspect: gl.getUniformLocation(p, 'uSrcAspect')!,
        };
    }

    /**
     * Exact Sigma 3.0 9-tap separable Gaussian kernel from Pulse's `blurh_frag.frag` & `blurv_frag.frag`!
     */
    private buildBlurProgram() {
        const vs = `
            attribute vec2 aClip;
            attribute vec2 aUv;
            varying vec2 vUv;
            void main() {
                gl_Position = vec4(aClip, 0.0, 1.0);
                vUv = aUv;
            }
        `;
        const fs = `
            precision mediump float;
            varying vec2 vUv;
            uniform sampler2D uTex;
            uniform vec2 uDir;
            void main() {
                vec4 sum = vec4(0.0);
                sum += texture2D(uTex, vUv - 4.0 * uDir) * 0.063327;
                sum += texture2D(uTex, vUv - 3.0 * uDir) * 0.093095;
                sum += texture2D(uTex, vUv - 2.0 * uDir) * 0.122589;
                sum += texture2D(uTex, vUv - 1.0 * uDir) * 0.144599;
                sum += texture2D(uTex, vUv)              * 0.152781;
                sum += texture2D(uTex, vUv + 1.0 * uDir) * 0.144599;
                sum += texture2D(uTex, vUv + 2.0 * uDir) * 0.122589;
                sum += texture2D(uTex, vUv + 3.0 * uDir) * 0.093095;
                sum += texture2D(uTex, vUv + 4.0 * uDir) * 0.063327;
                gl_FragColor = sum;
            }
        `;
        const p = this.compileProgram(vs, fs);
        return {
            program: p,
            aClip: this.gl.getAttribLocation(p, 'aClip'),
            aUv: this.gl.getAttribLocation(p, 'aUv'),
            uTex: this.gl.getUniformLocation(p, 'uTex')!,
            uDir: this.gl.getUniformLocation(p, 'uDir')!,
        };
    }

    /**
     * GPU shader implementation of Pulse's `buffer_motion_blur_frag.frag` (lines 908-970)
     */
    private buildMotionBlurProgram() {
        const vs = `
            attribute vec2 aClip;
            attribute vec2 aUv;
            varying vec2 vUv;
            void main() {
                gl_Position = vec4(aClip, 0.0, 1.0);
                vUv = aUv;
            }
        `;
        const fs = `
            precision highp float;
            varying vec2 vUv;
            uniform sampler2D uTex;
            uniform vec2 uPosAmount;
            uniform vec2 uScaleAmount;
            uniform vec4 uTint;
            void main() {
                vec2 scaleMul = (vUv - vec2(0.5)) * 2.0;
                vec2 dir = uPosAmount + abs(uScaleAmount) * scaleMul;
                vec4 sum = vec4(0.0);
                sum += texture2D(uTex, clamp(vUv - 4.0 * dir, 0.0, 1.0)) * 0.063327;
                sum += texture2D(uTex, clamp(vUv - 3.0 * dir, 0.0, 1.0)) * 0.093095;
                sum += texture2D(uTex, clamp(vUv - 2.0 * dir, 0.0, 1.0)) * 0.122589;
                sum += texture2D(uTex, clamp(vUv - 1.0 * dir, 0.0, 1.0)) * 0.144599;
                sum += texture2D(uTex, clamp(vUv,             0.0, 1.0)) * 0.152781;
                sum += texture2D(uTex, clamp(vUv + 1.0 * dir, 0.0, 1.0)) * 0.144599;
                sum += texture2D(uTex, clamp(vUv + 2.0 * dir, 0.0, 1.0)) * 0.122589;
                sum += texture2D(uTex, clamp(vUv + 3.0 * dir, 0.0, 1.0)) * 0.093095;
                sum += texture2D(uTex, clamp(vUv + 4.0 * dir, 0.0, 1.0)) * 0.063327;
                gl_FragColor = sum * uTint;
            }
        `;
        const p = this.compileProgram(vs, fs);
        return {
            program: p,
            aClip: this.gl.getAttribLocation(p, 'aClip'),
            aUv: this.gl.getAttribLocation(p, 'aUv'),
            uTex: this.gl.getUniformLocation(p, 'uTex')!,
            uPosAmount: this.gl.getUniformLocation(p, 'uPosAmount')!,
            uScaleAmount: this.gl.getUniformLocation(p, 'uScaleAmount')!,
            uTint: this.gl.getUniformLocation(p, 'uTint')!,
        };
    }

    /**
     * GPU shader implementation of Pulse's `buffer_rgb_split_frag.frag` (lines 1001-1022)
     */
    private buildRgbSplitProgram() {
        const vs = `
            attribute vec2 aClip;
            attribute vec2 aUv;
            varying vec2 vUv;
            void main() {
                gl_Position = vec4(aClip, 0.0, 1.0);
                vUv = aUv;
            }
        `;
        const fs = `
            precision mediump float;
            varying vec2 vUv;
            uniform sampler2D uTex;
            uniform vec2 uDirAmount;
            uniform vec3 uSplit0;
            uniform vec3 uSplit1;
            uniform vec3 uSplit2;
            void main() {
                vec4 c0 = texture2D(uTex, clamp(vUv + uDirAmount, 0.0, 1.0));
                vec4 c1 = texture2D(uTex, clamp(vUv,              0.0, 1.0));
                vec4 c2 = texture2D(uTex, clamp(vUv - uDirAmount, 0.0, 1.0));
                vec4 outCol;
                outCol.r = c0.r * uSplit0.r + c1.r * uSplit1.r + c2.r * uSplit2.r;
                outCol.g = c0.g * uSplit0.g + c1.g * uSplit1.g + c2.g * uSplit2.g;
                outCol.b = c0.b * uSplit0.b + c1.b * uSplit1.b + c2.b * uSplit2.b;
                outCol.a = (c0.a + c1.a + c2.a) * 0.3333333;
                gl_FragColor = outCol;
            }
        `;
        const p = this.compileProgram(vs, fs);
        return {
            program: p,
            aClip: this.gl.getAttribLocation(p, 'aClip'),
            aUv: this.gl.getAttribLocation(p, 'aUv'),
            uTex: this.gl.getUniformLocation(p, 'uTex')!,
            uDirAmount: this.gl.getUniformLocation(p, 'uDirAmount')!,
            uSplit0: this.gl.getUniformLocation(p, 'uSplit0')!,
            uSplit1: this.gl.getUniformLocation(p, 'uSplit1')!,
            uSplit2: this.gl.getUniformLocation(p, 'uSplit2')!,
        };
    }

    /**
     * Genuine GLSL Fragment Shader Renderer for:
     * - `MetaballsGoo` (`uMode = 0`): Lava-lamp gelatin blobs merging viscously with center orb (`smin`)
     * - `GooeyOrbiters` (`uMode = 1`): Free chunky viscous droplets orbiting & sticking together on beats
     * - `AmoebaBlob` (`uMode = 2`): Thick living spring-jiggle gelatin membrane breathing with bass/mid/treble
     */
    private renderGooShaderElement(el: PulseParticlesElement, ctx: PulseMeasureContext) {
        const gl = this.gl;
        const ov = this.scene!.overrides;
        const minDim = Math.min(this.width, this.height);
        const box = this.computeElementBox(el, ctx, ov.orbScaleMultiplier, ov.orbBeatBounceMultiplier * 0.45, 1.0);
        const cx = box.cx;
        const cy = box.cy;

        const mode =
            el.spawnAreaType === 'GooeyOrbiters' ? 1 : el.spawnAreaType === 'AmoebaBlob' ? 2 : 0;
        const count = Math.max(4, Math.min(18, Math.round(el.gooBlobCount ?? (mode === 1 ? 12 : 11))));
        const viscosity = Math.max(0.12, Math.min(1.8, el.gooViscosity ?? 0.62));
        const rimGlow = Math.max(0.2, Math.min(2.4, (el.gooRimGlow ?? 1.05) * (el.materialGlow ?? 1.0)));
        const opacity = Math.max(0.05, Math.min(1.0, el.color.a * (el.materialOpacity ?? 1.0)));
        const orbScale = Math.max(0.3, el.particleScale * 0.55);

        const cA = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, 0.0, ctx.time, false);
        const cB = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, 0.45, ctx.time, false);
        const cC = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, 0.85, ctx.time, false);

        const bass = ctx.bassEnergy ?? ctx.beat;
        const mid = ctx.midEnergy ?? ctx.rms;
        const treb = ctx.trebleEnergy ?? 0;
        const coreRadius = minDim * (mode === 2 ? 0.215 : 0.195) * (1.0 + bass * 0.08 + Math.sin(ctx.time * 2.0) * 0.014);

        // Build deterministic smooth-orbiting viscous blobs array (18 * 4 floats)
        const blobData = new Float32Array(18 * 4);
        const baseOrbitR = minDim * Math.max(0.16, Math.min(0.65, (el.orbitRadius ?? 0.46) * 0.52));
        const bandW = minDim * Math.max(0.02, Math.min(0.28, (el.orbitBandWidth ?? 0.18) * 0.52));
        const angSpd = el.orbitAngularSpeed ?? 0.85;

        for (let i = 0; i < count; i++) {
            const seed = i * 1.6180339 + 0.37;
            const r1 = this.hashRand(seed * 3.1);
            const r2 = this.hashRand(seed * 5.7);
            const r3 = this.hashRand(seed * 9.3);

            const speedMult = (0.45 + r1 * 1.15) * (i % 2 === 0 ? 1 : -0.78);
            const angle = r2 * Math.PI * 2 + ctx.time * angSpd * speedMult;

            // Elastic radial pumping: blobs dive inward to kiss/merge with center orb, then stretch outward!
            const kissPhase = ctx.time * (0.9 + r3 * 1.15) + seed * 4.0;
            const kissWave = Math.sin(kissPhase) * 0.5 + 0.5;
            const rDist =
                mode === 1
                    ? baseOrbitR * (0.96 + Math.sin(kissPhase) * 0.28) + (r1 - 0.5) * bandW * 1.4
                    : coreRadius * 0.88 + kissWave * (baseOrbitR * 0.92 + bandW * 0.9) + bass * minDim * 0.045;

            const sway = Math.cos(ctx.time * 1.4 + seed * 7.0) * minDim * 0.028 * (el.orbitSwirlJitter ?? 0.7);
            const bx = cx + Math.cos(angle) * rDist + sway;
            const by = cy + Math.sin(angle) * rDist;
            const bRadius =
                minDim *
                (mode === 1 ? 0.032 + r3 * 0.026 : 0.026 + r3 * 0.028) *
                orbScale *
                (1.0 + bass * 0.28 + Math.sin(ctx.time * 2.6 + seed * 3.0) * 0.14);

            blobData[i * 4 + 0] = bx;
            blobData[i * 4 + 1] = by;
            blobData[i * 4 + 2] = bRadius;
            blobData[i * 4 + 3] = (i / Math.max(1, count - 1) + ctx.time * 0.04) % 1.0;
        }

        this.applyPulseBlendMode(el.blendMode);
        gl.useProgram(this.metaballsProg.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.clipQuadBuf);
        gl.enableVertexAttribArray(this.metaballsProg.aClip);
        gl.vertexAttribPointer(this.metaballsProg.aClip, 2, gl.FLOAT, false, 16, 0);

        gl.uniform2f(this.metaballsProg.uRes, this.width, this.height);
        gl.uniform2f(this.metaballsProg.uCenter, cx, cy);
        gl.uniform1f(this.metaballsProg.uTime, ctx.time);
        gl.uniform1f(this.metaballsProg.uBeat, ctx.beat);
        gl.uniform1f(this.metaballsProg.uBass, bass);
        gl.uniform1f(this.metaballsProg.uMid, mid);
        gl.uniform1f(this.metaballsProg.uTreble, treb);
        gl.uniform1i(this.metaballsProg.uMode, mode);
        gl.uniform1f(this.metaballsProg.uCoreRadius, coreRadius);
        gl.uniform1f(this.metaballsProg.uViscosity, viscosity * minDim * 0.075);
        gl.uniform1f(this.metaballsProg.uRimGlow, rimGlow);
        gl.uniform1f(this.metaballsProg.uOpacity, opacity);
        gl.uniform3f(this.metaballsProg.uColorA, cA.r, cA.g, cA.b);
        gl.uniform3f(this.metaballsProg.uColorB, cB.r, cB.g, cB.b);
        gl.uniform3f(this.metaballsProg.uColorC, cC.r, cC.g, cC.b);
        gl.uniform1i(this.metaballsProg.uBlobCount, count);
        gl.uniform4fv(this.metaballsProg.uBlobs, blobData);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    /**
     * `SynapseGoo`: Soft SimplexNoise floating plasma nodes connected by elastic tapered energy tendrils
     * that stretch, thicken near nodes, pulse with mid/treble, and snap apart organically!
     */
    private renderSynapseGooElement(el: PulseParticlesElement, ctx: PulseMeasureContext, _dt: number) {
        const nodeCount = Math.max(12, Math.min(72, Math.round(el.countLimit || 34)));
        const minDim = Math.min(this.width, this.height);
        const maxDist = Math.max(55, Math.min(340, (el.gooConnectDist ?? 165) * (minDim / 720)));
        const opacity = Math.max(0.05, Math.min(1.0, el.color.a * (el.materialOpacity ?? 1.0)));
        const driftSpd = Math.max(0.15, (el.organicDriftStrength ?? 0.9) * 0.22);
        const treb = ctx.trebleEnergy ?? ctx.beat * 0.5;
        const bass = ctx.bassEnergy ?? ctx.beat;

        const nodes: Array<{ x: number; y: number; r: number; t: number; col: RGBA }> = [];
        const cx = this.width * 0.5;
        const cy = this.height * 0.5;
        const spanX = this.width * 0.48;
        const spanY = this.height * 0.48;

        for (let i = 0; i < nodeCount; i++) {
            const s = i * 2.39996 + 0.5;
            const nx = this.simplex.noise2D(s + ctx.time * driftSpd, i * 0.37 - ctx.time * driftSpd * 0.7);
            const ny = this.simplex.noise2D(i * 0.41 + ctx.time * driftSpd * 0.85, s + 13.7 + ctx.time * driftSpd * 0.6);
            const px = cx + nx * spanX * (0.68 + 0.32 * this.hashRand(s * 1.9));
            const py = cy + ny * spanY * (0.68 + 0.32 * this.hashRand(s * 2.7));
            const cT = (i / Math.max(1, nodeCount - 1) + ctx.time * 0.03) % 1.0;
            const col = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, cT, ctx.time, false);
            const rad = (2.8 + this.hashRand(s * 4.3) * 4.2) * (el.particleScale * 0.45) * (1.0 + bass * 0.25);
            nodes.push({ x: px, y: py, r: rad, t: cT, col });
        }

        // Elastic plasma tendril ribbons between nearby nodes
        const lineVerts: number[] = [];
        const isAdditive = el.blendMode === 'Add' || el.blendMode === 'Screen' || el.blendMode === 'PreMulAlpha';
        const pushV = (x: number, y: number, c: RGBA) => {
            if (isAdditive) this.pushPremulColorVert(lineVerts, x, y, c);
            else this.pushColorVert(lineVerts, x, y, c);
        };

        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            for (let j = i + 1; j < nodes.length; j++) {
                const b = nodes[j];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const dist = Math.hypot(dx, dy);
                if (dist > maxDist || dist < 1) continue;
                const f = 1.0 - dist / maxDist;
                const strength = f * f * (0.68 + treb * 0.55 + ctx.beat * 0.35);
                const alpha = Math.min(0.95, strength * opacity * 0.85);
                if (alpha <= 0.01) continue;

                const px = -dy / dist;
                const py = dx / dist;
                // Gooey pinched tendril: wider near both nodes, sleeker in the stretched middle!
                const mx = (a.x + b.x) * 0.5 + Math.sin(ctx.time * 2.5 + i + j) * (1 - f) * 14.0;
                const my = (a.y + b.y) * 0.5 + Math.cos(ctx.time * 2.1 + i * 0.7) * (1 - f) * 14.0;
                const wEnd = Math.max(1.2, (el.particleScale * 1.1) * (0.55 + f * 0.9));
                const wMid = Math.max(0.55, wEnd * (0.28 + 0.52 * f));

                const cMid: RGBA = {
                    r: (a.col.r + b.col.r) * 0.5,
                    g: (a.col.g + b.col.g) * 0.5,
                    b: (a.col.b + b.col.b) * 0.5,
                    a: alpha * 0.9,
                };
                const cA: RGBA = { r: a.col.r, g: a.col.g, b: a.col.b, a: alpha };
                const cB: RGBA = { r: b.col.r, g: b.col.g, b: b.col.b, a: alpha };

                // Left half (a -> mid)
                pushV(a.x + px * wEnd, a.y + py * wEnd, cA);
                pushV(a.x - px * wEnd, a.y - py * wEnd, cA);
                pushV(mx + px * wMid, my + py * wMid, cMid);
                pushV(mx + px * wMid, my + py * wMid, cMid);
                pushV(a.x - px * wEnd, a.y - py * wEnd, cA);
                pushV(mx - px * wMid, my - py * wMid, cMid);

                // Right half (mid -> b)
                pushV(mx + px * wMid, my + py * wMid, cMid);
                pushV(mx - px * wMid, my - py * wMid, cMid);
                pushV(b.x + px * wEnd, b.y + py * wEnd, cB);
                pushV(b.x + px * wEnd, b.y + py * wEnd, cB);
                pushV(mx - px * wMid, my - py * wMid, cMid);
                pushV(b.x - px * wEnd, b.y - py * wEnd, cB);
            }
        }

        if (lineVerts.length > 0) {
            this.drawColorTriangles(lineVerts, el.blendMode);
        }

        // Soft glowing gelatin node droplets
        const spriteVerts: number[] = [];
        const tex = this.getInternalTexture('internalres:particle_blur01') || this.whiteTexture;
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            const col: RGBA = { r: n.col.r, g: n.col.g, b: n.col.b, a: Math.min(1, opacity * 0.95) };
            this.pushSpriteQuad(spriteVerts, n.x, n.y, n.r * 2.1, n.r * 2.1, 0, col);
            this.pushSpriteQuad(spriteVerts, n.x, n.y, n.r * 0.72, n.r * 0.72, 0, {
                r: Math.min(1, col.r * 0.5 + 0.5),
                g: Math.min(1, col.g * 0.5 + 0.5),
                b: Math.min(1, col.b * 0.5 + 0.5),
                a: Math.min(1, opacity),
            });
        }
        if (spriteVerts.length > 0) {
            this.drawBatchedTexturedSprites(spriteVerts, tex, el.blendMode);
        }
    }

    /**
     * FireworksBurst: Audio-triggered explosive radial fireworks showering sparks
     * with gravity curves, air drag, and glowing comet streaks on beats/drops!
     */
    private renderFireworksBurstElement(el: PulseParticlesElement, ctx: PulseMeasureContext, dt: number) {
        let st = this.fireworkStates.get(el.id);
        if (!st) {
            st = { cooldown: 0, prevEnergy: 0, sparks: [] };
            this.fireworkStates.set(el.id, st);
        }

        const energy = getBandEnergy(ctx, el.audioBand);
        const minDim = Math.min(this.width, this.height);
        const opacity = Math.max(0.08, Math.min(1.0, el.color.a * (el.materialOpacity ?? 1.0)));
        const reach = Math.max(0.45, Math.min(1.9, el.fxReach ?? 1.0));
        const threshold = Math.max(0.12, Math.min(0.9, el.fxThreshold ?? 0.34));
        const perBurst = Math.max(18, Math.min(64, Math.round(el.fxDensity ?? 34)));

        st.cooldown = Math.max(0, st.cooldown - dt);
        const rising = energy - st.prevEnergy;
        if ((rising > 0.045 || energy > threshold) && st.cooldown <= 0) {
            const seed = ctx.time * 13.7 + st.sparks.length;
            // Frame bursts cleanly on the left/right flanks so they never cover the center logo
            const onLeft = this.hashRand(seed * 1.7) < 0.5;
            const bx = this.width * (onLeft ? 0.12 + this.hashRand(seed * 2.1) * 0.2 : 0.68 + this.hashRand(seed * 2.1) * 0.2);
            const by = this.height * (0.16 + this.hashRand(seed * 2.9) * 0.42);
            const baseColT = this.hashRand(seed * 4.1);
            for (let i = 0; i < perBurst; i++) {
                const ang = (i / perBurst) * Math.PI * 2 + (this.hashRand(seed + i * 3.3) - 0.5) * 0.18;
                const spd = minDim * (0.18 + this.hashRand(seed + i * 5.7) * 0.32) * reach * (0.85 + energy * 0.45);
                const col = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, (baseColT + i / perBurst * 0.25) % 1, ctx.time, false);
                st.sparks.push({
                    x: bx,
                    y: by,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd,
                    age: 0,
                    life: 0.95 + this.hashRand(seed + i * 8.1) * 0.85,
                    size: 4.5 + this.hashRand(seed + i * 2.1) * 5.5,
                    col,
                });
            }
            if (st.sparks.length > 520) st.sparks.splice(0, st.sparks.length - 520);
            st.cooldown = Math.max(0.28, 0.72 - energy * 0.38);
        }
        st.prevEnergy = energy;

        const tex = this.getInternalTexture('internalres:particle_blur01') || this.whiteTexture;
        const verts: number[] = [];
        const trailVerts: number[] = [];
        const gForce = minDim * 0.36;

        for (let i = st.sparks.length - 1; i >= 0; i--) {
            const sp = st.sparks[i];
            sp.age += dt;
            if (sp.age >= sp.life) {
                st.sparks.splice(i, 1);
                continue;
            }
            const drag = Math.exp(-dt * 2.15);
            sp.vx *= drag;
            sp.vy = sp.vy * drag + gForce * dt;
            const prevX = sp.x;
            const prevY = sp.y;
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;

            const t = sp.age / sp.life;
            const fade = Math.pow(1 - t, 1.35);
            const a = opacity * fade;
            const sz = sp.size * (el.particleScale * 0.48) * (1.0 - t * 0.4);
            this.pushSpriteQuad(verts, sp.x, sp.y, sz * 1.65, sz * 1.65, 0, { r: sp.col.r, g: sp.col.g, b: sp.col.b, a: a * 0.85 });
            this.pushSpriteQuad(verts, sp.x, sp.y, sz * 0.52, sz * 0.52, 0, { r: 1, g: 1, b: 1, a: a * 0.68 });

            // Comet trail back along velocity vector
            const tx = prevX - sp.vx * 0.055;
            const ty = prevY - sp.vy * 0.055;
            const dx = sp.x - tx;
            const dy = sp.y - ty;
            const len = Math.hypot(dx, dy);
            if (len > 1) {
                const nx = (-dy / len) * (sz * 0.24);
                const ny = (dx / len) * (sz * 0.24);
                const cHead: RGBA = { r: sp.col.r, g: sp.col.g, b: sp.col.b, a: a * 0.65 };
                const cTail: RGBA = { r: sp.col.r, g: sp.col.g, b: sp.col.b, a: 0 };
                this.pushPremulColorVert(trailVerts, sp.x + nx, sp.y + ny, cHead);
                this.pushPremulColorVert(trailVerts, sp.x - nx, sp.y - ny, cHead);
                this.pushPremulColorVert(trailVerts, tx, ty, cTail);
            }
        }
        if (trailVerts.length > 0) this.drawColorTriangles(trailVerts, 'Add');
        if (verts.length > 0) this.drawBatchedTexturedSprites(verts, tex, 'Add');
    }

    /**
     * 4. DnaHelix: Rotating 3D-projected double helix strands with luminous base-pair cross-bridges
     * flexing and glowing with audio energy!
     */
    private renderDnaHelixElement(el: PulseParticlesElement, ctx: PulseMeasureContext) {
        const rungs = Math.max(12, Math.min(48, Math.round(el.fxDensity ?? 28)));
        const reach = Math.max(0.5, Math.min(1.6, el.fxReach ?? 1.0));
        const energy = getBandEnergy(ctx, el.audioBand);
        const opacity = Math.max(0.08, Math.min(1.0, el.color.a * (el.materialOpacity ?? 1.0)));
        const cx = this.width * 0.5;
        const cy = this.height * 0.5;
        const minDim = Math.min(this.width, this.height);
        const spanW = this.width * 0.82 * reach;
        const ampY = minDim * (0.19 + energy * 0.08) * reach;
        const twistSpeed = (el.orbitAngularSpeed ?? 1.15) * ctx.time;
        const tex = this.getInternalTexture('internalres:particle_blur01') || this.whiteTexture;

        const bridgeVerts: number[] = [];
        const nodeVerts: number[] = [];

        for (let i = 0; i < rungs; i++) {
            const t = i / Math.max(1, rungs - 1);
            const x = cx + (t - 0.5) * spanW;
            const phase = t * Math.PI * 3.8 + twistSpeed;
            const y1 = cy + Math.sin(phase) * ampY;
            const z1 = Math.cos(phase);
            const y2 = cy + Math.sin(phase + Math.PI) * ampY;
            const z2 = Math.cos(phase + Math.PI);

            const col1 = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, t, ctx.time, false);
            const col2 = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, (t + 0.5) % 1, ctx.time, false);

            // Base-pair glowing cross bridge
            const dx = 0;
            const dy = y2 - y1;
            const hW = 1.6 + energy * 1.4;
            const bA: RGBA = { r: col1.r, g: col1.g, b: col1.b, a: opacity * 0.36 * (0.65 + energy * 0.55) };
            const bB: RGBA = { r: col2.r, g: col2.g, b: col2.b, a: opacity * 0.36 * (0.65 + energy * 0.55) };
            this.pushPremulColorVert(bridgeVerts, x - hW, y1, bA);
            this.pushPremulColorVert(bridgeVerts, x + hW, y1, bA);
            this.pushPremulColorVert(bridgeVerts, x + dx - hW, y1 + dy, bB);
            this.pushPremulColorVert(bridgeVerts, x + hW, y1, bA);
            this.pushPremulColorVert(bridgeVerts, x + dx + hW, y1 + dy, bB);
            this.pushPremulColorVert(bridgeVerts, x + dx - hW, y1 + dy, bB);

            // Depth-scaled glowing nodes
            const d1 = 0.62 + (z1 + 1) * 0.35;
            const d2 = 0.62 + (z2 + 1) * 0.35;
            const s1 = (11 + energy * 6) * (el.particleScale * 0.5) * d1;
            const s2 = (11 + energy * 6) * (el.particleScale * 0.5) * d2;
            this.pushSpriteQuad(nodeVerts, x, y1, s1, s1, 0, { r: col1.r, g: col1.g, b: col1.b, a: opacity * (0.52 + 0.45 * d1) });
            this.pushSpriteQuad(nodeVerts, x, y2, s2, s2, 0, { r: col2.r, g: col2.g, b: col2.b, a: opacity * (0.52 + 0.45 * d2) });
        }

        if (bridgeVerts.length > 0) this.drawColorTriangles(bridgeVerts, 'Add');
        if (nodeVerts.length > 0) this.drawBatchedTexturedSprites(nodeVerts, tex, 'Add');
    }

    /**
     * 5. MatrixRain: Cascading vertical digital data streams accelerating & flashing on beats!
     */
    private renderMatrixRainElement(el: PulseParticlesElement, ctx: PulseMeasureContext) {
        const cols = Math.max(14, Math.min(64, Math.round(el.fxDensity ?? 36)));
        const energy = getBandEnergy(ctx, el.audioBand);
        const opacity = Math.max(0.08, Math.min(1.0, el.color.a * (el.materialOpacity ?? 1.0)));
        const colW = this.width / cols;
        const speedBase = (el.orbitAngularSpeed ?? 0.55) * (0.8 + energy * 0.35);

        const verts: number[] = [];
        const tickCount = 12;

        for (let c = 0; c < cols; c++) {
            const seed = c * 11.7 + 2.3;
            const colSpd = (0.35 + this.hashRand(seed * 2.1) * 0.7) * speedBase;
            const headY = (((ctx.time * colSpd + this.hashRand(seed * 5.7)) % 1.35) - 0.18) * this.height;
            const x = (c + 0.5) * colW;
            const col = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, (c / cols + ctx.time * 0.02) % 1, ctx.time, false);
            const w = Math.max(2.0, colW * 0.24 * (el.particleScale * 0.48));
            const stepH = Math.max(12, this.height * 0.036);

            for (let t = 0; t < tickCount; t++) {
                const ty = headY - t * stepH;
                if (ty < -stepH || ty > this.height + stepH) continue;
                const fade = Math.pow(1 - t / tickCount, 1.45);
                const flicker = 0.72 + 0.28 * Math.sin(ctx.time * 12 + seed + t * 1.9);
                const isHead = t === 0;
                const h = stepH * (isHead ? 0.8 : 0.62);
                const rc: RGBA = isHead
                    ? {
                          r: Math.min(1, col.r * 0.45 + 0.58),
                          g: Math.min(1, col.g * 0.45 + 0.58),
                          b: Math.min(1, col.b * 0.45 + 0.58),
                          a: Math.min(1, opacity * (0.85 + energy * 0.3)),
                      }
                    : {
                          r: col.r,
                          g: col.g,
                          b: col.b,
                          a: opacity * fade * flicker * (0.62 + energy * 0.38),
                      };
                this.pushPremulColorVert(verts, x - w, ty - h * 0.5, rc);
                this.pushPremulColorVert(verts, x + w, ty - h * 0.5, rc);
                this.pushPremulColorVert(verts, x - w, ty + h * 0.5, rc);
                this.pushPremulColorVert(verts, x + w, ty - h * 0.5, rc);
                this.pushPremulColorVert(verts, x + w, ty + h * 0.5, rc);
                this.pushPremulColorVert(verts, x - w, ty + h * 0.5, rc);
            }
        }
        if (verts.length > 0) this.drawColorTriangles(verts, 'Add');
    }

    /**
     * 6. AuroraRibbons: Silky flowing multi-layer aurora curtains weaving across the screen!
     * Bass lifts smooth thick swells; Mid/Treble adds delicate shimmering electric ripples.
     */
    private renderAuroraRibbonsElement(el: PulseParticlesElement, ctx: PulseMeasureContext) {
        const ribbons = Math.max(2, Math.min(7, Math.round(el.fxDensity ?? 4)));
        const reach = Math.max(0.5, Math.min(1.8, el.fxReach ?? 1.0));
        const bass = ctx.bassEnergy ?? ctx.beat;
        const mid = ctx.midEnergy ?? ctx.rms;
        const treb = ctx.trebleEnergy ?? 0;
        const opacity = Math.max(0.06, Math.min(1.0, el.color.a * (el.materialOpacity ?? 1.0)));
        const steps = 76;
        const verts: number[] = [];

        for (let r = 0; r < ribbons; r++) {
            const rf = r / Math.max(1, ribbons - 1);
            const baseY = this.height * (0.34 + rf * 0.36);
            const thickness = this.height * (0.045 + (1 - rf * 0.35) * 0.055) * (0.9 + bass * 0.45) * reach;
            const spd = (0.32 + r * 0.12) * (el.orbitAngularSpeed ?? 0.85);
            const colA = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, rf, ctx.time, false);
            const colB = this.sampleMaterialColor(el, el.colorFrom, el.colorTo, (rf + 0.38) % 1, ctx.time, false);

            let prevX = 0;
            let prevY = baseY;
            for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const x = t * this.width;
                const n = this.simplex.noise2D(t * 2.6 + ctx.time * spd * 0.6, r * 3.1 + ctx.time * 0.2);
                const wave =
                    n * this.height * (0.09 + bass * 0.06) +
                    Math.sin(t * Math.PI * 5 + ctx.time * (1.5 + r * 0.4)) * this.height * (0.025 + mid * 0.032) +
                    Math.cos(t * Math.PI * 13 - ctx.time * 3.1 + r) * this.height * (0.008 + treb * 0.015);
                const y = baseY + wave;

                if (s > 0) {
                    const env = Math.sin(t * Math.PI);
                    const cT = t;
                    const mixCol: RGBA = {
                        r: colA.r + (colB.r - colA.r) * cT,
                        g: colA.g + (colB.g - colA.g) * cT,
                        b: colA.b + (colB.b - colA.b) * cT,
                        a: opacity * 0.42 * env * (0.78 + bass * 0.35),
                    };
                    const zeroCol: RGBA = { r: mixCol.r, g: mixCol.g, b: mixCol.b, a: 0 };
                    const h = thickness * (0.55 + 0.45 * env);
                    // Top fade skirt -> glowing ribbon spine -> bottom fade skirt
                    this.pushPremulColorVert(verts, prevX, prevY - h, zeroCol);
                    this.pushPremulColorVert(verts, x, y - h, zeroCol);
                    this.pushPremulColorVert(verts, prevX, prevY, mixCol);
                    this.pushPremulColorVert(verts, x, y - h, zeroCol);
                    this.pushPremulColorVert(verts, x, y, mixCol);
                    this.pushPremulColorVert(verts, prevX, prevY, mixCol);

                    this.pushPremulColorVert(verts, prevX, prevY, mixCol);
                    this.pushPremulColorVert(verts, x, y, mixCol);
                    this.pushPremulColorVert(verts, prevX, prevY + h, zeroCol);
                    this.pushPremulColorVert(verts, x, y, mixCol);
                    this.pushPremulColorVert(verts, x, y + h, zeroCol);
                    this.pushPremulColorVert(verts, prevX, prevY + h, zeroCol);
                }
                prevX = x;
                prevY = y;
            }
        }
        if (verts.length > 0) this.drawColorTriangles(verts, 'Add');
    }

    /**
     * Genuine WebGL 1.0 Fragment Shader for Viscous Gelatin Metaballs (`smin`),
     * Gooey Orbiters, and Living Spring-Jiggle Amoeba Membrane!
     */
    private buildMetaballsProgram() {
        const vs = `
            attribute vec2 aClip;
            uniform vec2 uRes;
            varying vec2 vPos;
            void main() {
                gl_Position = vec4(aClip, 0.0, 1.0);
                vPos = vec2((aClip.x * 0.5 + 0.5) * uRes.x, (0.5 - aClip.y * 0.5) * uRes.y);
            }
        `;
        const fs = `
            precision highp float;
            varying vec2 vPos;
            uniform vec2 uRes;
            uniform vec2 uCenter;
            uniform float uTime;
            uniform float uBeat;
            uniform float uBass;
            uniform float uMid;
            uniform float uTreble;
            uniform int uMode;
            uniform float uCoreRadius;
            uniform float uViscosity;
            uniform float uRimGlow;
            uniform float uOpacity;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            uniform vec3 uColorC;
            uniform int uBlobCount;
            uniform vec4 uBlobs[18];

            float smin(float a, float b, float k) {
                float h = clamp(0.5 + 0.5 * (b - a) / max(1.0, k), 0.0, 1.0);
                return mix(b, a, h) - k * h * (1.0 - h);
            }

            float mapField(vec2 p, out float colorMix) {
                float k = max(4.0, uViscosity);
                float d = 10000.0;
                float weightSum = 0.0001;
                float mixSum = 0.0;

                if (uMode == 0) {
                    // MetaballsGoo: central viscous gelatin core + orbiting merging blobs
                    float dc = length(p - uCenter) - uCoreRadius * 1.03;
                    d = dc;
                    float wc = 1.0 / (0.15 + max(0.0, dc) * 0.04);
                    weightSum += wc;
                    mixSum += 0.1 * wc;
                } else if (uMode == 2) {
                    // AmoebaBlob: thick multi-harmonic organic membrane wobbling with bass/mid/treble
                    vec2 v = p - uCenter;
                    float ang = atan(v.y, v.x);
                    float w1 = sin(ang * 3.0 + uTime * 1.6) * (0.045 + uBass * 0.085);
                    float w2 = cos(ang * 5.0 - uTime * 2.1) * (0.028 + uMid * 0.068);
                    float w3 = sin(ang * 7.0 + uTime * 3.2) * (0.015 + uTreble * 0.045);
                    float w4 = cos(ang * 2.0 - uTime * 0.95) * (0.032 + uBass * 0.055);
                    float rTarget = uCoreRadius * (1.16 + w1 + w2 + w3 + w4);
                    float da = length(v) - rTarget;
                    d = da;
                    float wa = 1.0 / (0.12 + max(0.0, da) * 0.05);
                    weightSum += wa;
                    mixSum += (0.5 + 0.5 * sin(ang * 2.0 + uTime * 0.7)) * wa;
                }

                for (int i = 0; i < 18; i++) {
                    if (i >= uBlobCount) break;
                    vec4 b = uBlobs[i];
                    float db = length(p - b.xy) - b.z;
                    if (uMode == 2) {
                        // Subtle pseudopod buds fusing organically onto the Amoeba membrane
                        db += 2.0;
                    }
                    d = smin(d, db, k);
                    float w = 1.0 / (0.14 + max(0.0, db) * 0.045);
                    weightSum += w;
                    mixSum += b.w * w;
                }

                colorMix = clamp(mixSum / weightSum, 0.0, 1.0);
                return d;
            }

            vec3 palette3(float t) {
                t = clamp(t, 0.0, 1.0);
                if (t < 0.5) return mix(uColorA, uColorB, t * 2.0);
                return mix(uColorB, uColorC, (t - 0.5) * 2.0);
            }

            void main() {
                float cm = 0.0;
                float d = mapField(vPos, cm);

                // Central finite differences for exact symmetric SDF gradient (zero diagonal shift or crease!)
                float eps = 1.5;
                float tmp;
                float dx = mapField(vPos + vec2(eps, 0.0), tmp) - mapField(vPos - vec2(eps, 0.0), tmp);
                float dy = mapField(vPos + vec2(0.0, eps), tmp) - mapField(vPos - vec2(0.0, eps), tmp);
                vec2 rawG = vec2(dx, dy);
                float gLen = length(rawG);
                // Smoothly fade gradient near medial axis / blob center so no sharp pie-slice seam ever appears
                vec2 gDir = gLen > 0.0001 ? rawG / gLen : vec2(0.0, -1.0);
                float centerFade = smoothstep(0.0, eps * 1.4, gLen);

                // Construct true curved 3D hemisphere normal for glossy translucent gelatin glass!
                float domeScale = max(14.0, uCoreRadius * 0.24);
                float depth01 = clamp(-d / domeScale, 0.0, 1.0);
                // Near edge (depth01 -> 0): normal tilts strongly outward. Deep inside (depth01 -> 1): points straight at camera (+Z).
                float xyWeight = (1.0 - depth01 * depth01) * centerFade;
                float zWeight = sqrt(max(0.04, 1.0 - xyWeight * xyWeight * 0.88));
                vec3 N = normalize(vec3(gDir * xyWeight, zWeight));

                vec3 baseCol = palette3(cm);

                // 1. Soft outer gelatin bloom/aura halo
                float haloSpread = max(14.0, uViscosity * 0.9) * (0.9 + uBeat * 0.28);
                float halo = exp(-max(0.0, d) / haloSpread) * 0.42 * uRimGlow;

                // 2. Smooth anti-aliased gelatin silhouette (hollow carved cleanly for center logo)
                float bodyMask = 1.0 - smoothstep(-1.2, 1.8, d);
                float centerDist = length(vPos - uCenter);
                float innerHollow = (uMode == 1)
                    ? 1.0
                    : smoothstep(uCoreRadius * 0.78, uCoreRadius * 1.01, centerDist);

                // 3. True 3D Fresnel glass rim + curved specular dome highlight + subsurface refraction glow
                float fresnel = pow(clamp(1.0 - N.z, 0.0, 1.0), 2.3);
                float rimBand = exp(-abs(d + 1.8) / max(3.2, uCoreRadius * 0.042));
                vec3 L = normalize(vec3(-0.52, -0.62, 0.59)); // top-left studio softbox
                vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
                float specBroad = pow(max(0.0, dot(N, H)), 14.0) * smoothstep(0.02, 0.25, depth01);
                float specSharp = pow(max(0.0, dot(N, H)), 56.0) * smoothstep(0.04, 0.28, depth01);
                // Warm subsurface bounce from opposite side inside the jelly
                vec3 Lback = normalize(vec3(0.58, 0.68, 0.45));
                float sss = pow(max(0.0, dot(N, Lback)), 2.2) * (0.35 + 0.65 * fresnel);

                // Rich, saturated translucent gelatin color (deep glassy center, glowing vivid edge)
                vec3 coreTint = mix(baseCol * 0.62, baseCol * 0.34 + uColorC * 0.2, depth01);
                vec3 bodyCol = coreTint + baseCol * sss * 0.48;
                vec3 rimCol = mix(baseCol * 1.18, vec3(1.0), 0.28) * (rimBand * 0.85 + fresnel * 0.42) * uRimGlow;
                vec3 specCol = vec3(1.0) * (specBroad * 0.32 + specSharp * 0.72) * uRimGlow;

                float mask = (uMode == 1 ? 1.0 : innerHollow);
                float bodyAlpha = bodyMask * (0.36 + 0.34 * depth01 + 0.38 * rimBand + 0.18 * fresnel);
                float alpha = clamp((halo * 0.42 + bodyAlpha) * mask * uOpacity, 0.0, 0.96);
                if (alpha <= 0.003) discard;

                vec3 rgb = baseCol * halo * 0.72 * mask
                         + (bodyCol * 0.92 + rimCol + specCol) * bodyMask * mask;
                // Keep premultiplied alpha balanced so blobs stay richly colored & glassy instead of blowing out to flat white
                rgb = clamp(rgb * uOpacity, 0.0, 1.08);

                gl_FragColor = vec4(rgb, alpha);
            }
        `;
        const p = this.compileProgram(vs, fs);
        const gl = this.gl;
        return {
            program: p,
            aClip: gl.getAttribLocation(p, 'aClip'),
            uRes: gl.getUniformLocation(p, 'uRes')!,
            uCenter: gl.getUniformLocation(p, 'uCenter')!,
            uTime: gl.getUniformLocation(p, 'uTime')!,
            uBeat: gl.getUniformLocation(p, 'uBeat')!,
            uBass: gl.getUniformLocation(p, 'uBass')!,
            uMid: gl.getUniformLocation(p, 'uMid')!,
            uTreble: gl.getUniformLocation(p, 'uTreble')!,
            uMode: gl.getUniformLocation(p, 'uMode')!,
            uCoreRadius: gl.getUniformLocation(p, 'uCoreRadius')!,
            uViscosity: gl.getUniformLocation(p, 'uViscosity')!,
            uRimGlow: gl.getUniformLocation(p, 'uRimGlow')!,
            uOpacity: gl.getUniformLocation(p, 'uOpacity')!,
            uColorA: gl.getUniformLocation(p, 'uColorA')!,
            uColorB: gl.getUniformLocation(p, 'uColorB')!,
            uColorC: gl.getUniformLocation(p, 'uColorC')!,
            uBlobCount: gl.getUniformLocation(p, 'uBlobCount')!,
            uBlobs: gl.getUniformLocation(p, 'uBlobs')!,
        };
    }

    /**
     * GPU shader implementation of Pulse's `fxaa_frag.frag` (lines 1172-1223)
     */
    private buildFxaaProgram() {
        const vs = `
            attribute vec2 aClip;
            attribute vec2 aUv;
            varying vec2 vUv;
            void main() {
                gl_Position = vec4(aClip, 0.0, 1.0);
                vUv = aUv;
            }
        `;
        const fs = `
            precision highp float;
            varying vec2 vUv;
            uniform sampler2D uTex;
            uniform vec2 uRes;
            void main() {
                vec2 invRes = 1.0 / max(vec2(2.0), uRes);
                float FXAA_SPAN_MAX = 8.0;
                float FXAA_REDUCE_MUL = 1.0 / 8.0;
                float FXAA_REDUCE_MIN = 1.0 / 128.0;

                vec3 rgbNW = texture2D(uTex, vUv + vec2(-1.0, -1.0) * invRes).xyz;
                vec3 rgbNE = texture2D(uTex, vUv + vec2( 1.0, -1.0) * invRes).xyz;
                vec3 rgbSW = texture2D(uTex, vUv + vec2(-1.0,  1.0) * invRes).xyz;
                vec3 rgbSE = texture2D(uTex, vUv + vec2( 1.0,  1.0) * invRes).xyz;
                vec3 rgbM  = texture2D(uTex, vUv).xyz;

                vec3 luma = vec3(0.299, 0.587, 0.114);
                float lumaNW = dot(rgbNW, luma);
                float lumaNE = dot(rgbNE, luma);
                float lumaSW = dot(rgbSW, luma);
                float lumaSE = dot(rgbSE, luma);
                float lumaM  = dot(rgbM,  luma);

                float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
                float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));

                vec2 dir;
                dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
                dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

                float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * FXAA_REDUCE_MUL), FXAA_REDUCE_MIN);
                float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);

                dir = min(vec2(FXAA_SPAN_MAX), max(vec2(-FXAA_SPAN_MAX), dir * rcpDirMin)) * invRes;

                vec4 rgbA = 0.5 * (
                    texture2D(uTex, vUv + dir * (1.0 / 3.0 - 0.5)) +
                    texture2D(uTex, vUv + dir * (2.0 / 3.0 - 0.5))
                );
                vec4 rgbB = rgbA * 0.5 + 0.25 * (
                    texture2D(uTex, vUv + dir * (0.0 / 3.0 - 0.5)) +
                    texture2D(uTex, vUv + dir * (3.0 / 3.0 - 0.5))
                );
                float lumaB = dot(rgbB.xyz, luma);

                if (lumaB < lumaMin || lumaB > lumaMax) {
                    gl_FragColor = vec4(rgbA.rgb, 1.0);
                } else {
                    gl_FragColor = vec4(rgbB.rgb, 1.0);
                }
            }
        `;
        const p = this.compileProgram(vs, fs);
        return {
            program: p,
            aClip: this.gl.getAttribLocation(p, 'aClip'),
            aUv: this.gl.getAttribLocation(p, 'aUv'),
            uTex: this.gl.getUniformLocation(p, 'uTex')!,
            uRes: this.gl.getUniformLocation(p, 'uRes')!,
        };
    }

    /**
     * Renders real-time PCM time-domain Oscilloscope (`frame.waveform`) in Circular 360° or Horizontal Linear form!
     */
    private renderOscilloscopeElement(
        el: PulseBarsElement,
        seg: PulseSegmentConfig,
        box: { left: number; top: number; w: number; h: number; cx: number; cy: number; rotRad: number; minDim: number },
        ctx: PulseMeasureContext
    ) {
        const pcm = ctx.waveform;
        if (!pcm || pcm.length < 32) return;

        const isCircle = el.shapePath.type === 'Circle' || el.shapePath.type === 'SidedPolygon';
        const sampleCount = isCircle ? 180 : 160;
        const stride = Math.max(1, Math.floor(Math.min(pcm.length, 1024) / sampleCount));
        const bandBoost = el.audioBand ? 0.85 + getBandEnergy(ctx, el.audioBand) * 0.55 : 1.0;
        const amp = Math.max(10, el.heightScale * this.scene!.overrides.waveHeightMultiplier * 0.022 * box.minDim * bandBoost);
        const halfThick = Math.max(1.5, (seg.barWidth || 0.55) * 6.5);
        const coreHalf = halfThick * 0.36;
        const colorOffset = ((evalPulseMeasureScalar(el.colorBlendOffset, ctx) % 1) + 1) % 1;

        const px = new Float32Array(sampleCount);
        const py = new Float32Array(sampleCount);
        const nx = new Float32Array(sampleCount);
        const ny = new Float32Array(sampleCount);

        const baseR = Math.min(Math.abs(box.w), Math.abs(box.h)) * 0.5;
        const cosR = Math.cos(box.rotRad);
        const sinR = Math.sin(box.rotRad);

        for (let i = 0; i < sampleCount; i++) {
            const raw = pcm[Math.min(pcm.length - 1, i * stride)] || 0;
            const s = Math.tanh(raw * 2.2);
            if (isCircle) {
                const t = i / sampleCount;
                // Smooth wrap seam at angle 0 using cosine window near ends
                const seamFade = Math.sin(Math.min(1, Math.min(t, 1 - t) * 14) * Math.PI * 0.5);
                const ang = t * Math.PI * 2 + box.rotRad;
                const r = baseR + s * amp * seamFade;
                px[i] = box.cx + Math.cos(ang) * r;
                py[i] = box.cy + Math.sin(ang) * r;
                nx[i] = Math.cos(ang);
                ny[i] = Math.sin(ang);
            } else {
                const t = i / (sampleCount - 1);
                const lx = (t - 0.5) * box.w;
                const env = Math.sin(t * Math.PI);
                const ly = -s * amp * (0.35 + 0.65 * env);
                px[i] = box.cx + lx * cosR - ly * sinR;
                py[i] = box.cy + lx * sinR + ly * cosR;
                nx[i] = -sinR;
                ny[i] = cosR;
            }
        }

        const glowVerts: number[] = [];
        const coreVerts: number[] = [];
        const segTotal = isCircle ? sampleCount : sampleCount - 1;
        for (let i = 0; i < segTotal; i++) {
            const j = isCircle ? (i + 1) % sampleCount : i + 1;
            const colA = this.sampleSegmentColor(el, seg, i, sampleCount, colorOffset, ctx.time);
            const colB = this.sampleSegmentColor(el, seg, j, sampleCount, colorOffset, ctx.time);
            const gA: RGBA = { r: colA.r, g: colA.g, b: colA.b, a: colA.a * 0.42 };
            const gB: RGBA = { r: colB.r, g: colB.g, b: colB.b, a: colB.a * 0.42 };
            const wA: RGBA = { r: Math.min(1, colA.r * 0.5 + 0.55), g: Math.min(1, colA.g * 0.5 + 0.55), b: Math.min(1, colA.b * 0.5 + 0.55), a: colA.a };
            const wB: RGBA = { r: Math.min(1, colB.r * 0.5 + 0.55), g: Math.min(1, colB.g * 0.5 + 0.55), b: Math.min(1, colB.b * 0.5 + 0.55), a: colB.a };

            const pushPair = (arr: number[], hW: number, cA: RGBA, cB: RGBA) => {
                this.pushColorVert(arr, px[i] + nx[i] * hW, py[i] + ny[i] * hW, cA);
                this.pushColorVert(arr, px[j] + nx[j] * hW, py[j] + ny[j] * hW, cB);
                this.pushColorVert(arr, px[i] - nx[i] * hW, py[i] - ny[i] * hW, cA);
                this.pushColorVert(arr, px[j] + nx[j] * hW, py[j] + ny[j] * hW, cB);
                this.pushColorVert(arr, px[j] - nx[j] * hW, py[j] - ny[j] * hW, cB);
                this.pushColorVert(arr, px[i] - nx[i] * hW, py[i] - ny[i] * hW, cA);
            };
            pushPair(glowVerts, halfThick * 1.9, gA, gB);
            pushPair(coreVerts, coreHalf, wA, wB);
        }
        this.drawColorTriangles(glowVerts, 'Add');
        this.drawColorTriangles(coreVerts, el.blendMode);
    }

    /**
     * Volumetric Rotating God Rays shader behind the center logo.
     */
    private renderGodRaysOverlay(ctx: PulseMeasureContext, intensity: number, colorHex: string) {
        const gl = this.gl;
        const c = hexToRgba(colorHex, 1.0);
        const energy = Math.max(ctx.bassEnergy ?? ctx.beat, ctx.beat * 0.9);
        this.applyPulseBlendMode('Add');
        gl.useProgram(this.godRaysProg.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.clipQuadBuf);
        gl.enableVertexAttribArray(this.godRaysProg.aClip);
        gl.vertexAttribPointer(this.godRaysProg.aClip, 2, gl.FLOAT, false, 16, 0);
        if (this.fxLightProg.aUv >= 0) gl.disableVertexAttribArray(this.fxLightProg.aUv);
        gl.uniform2f(this.godRaysProg.uRes, this.width, this.height);
        gl.uniform2f(this.godRaysProg.uCenter, this.width * 0.5, this.height * 0.5);
        gl.uniform1f(this.godRaysProg.uTime, ctx.time);
        gl.uniform1f(this.godRaysProg.uIntensity, intensity);
        gl.uniform1f(this.godRaysProg.uEnergy, energy);
        gl.uniform3f(this.godRaysProg.uColor, c.r, c.g, c.b);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    /**
     * Expanding Silky Feathered Bass Shockwave Rings drawn right behind the center orb.
     * Uses smooth alpha=0 inner/outer skirts + razor luminous core so there are zero hard blocky edges!
     */
    private renderShockwavesOverlay(colorHex: string) {
        const base = hexToRgba(colorHex, 1.0);
        const cx = this.width * 0.5;
        const cy = this.height * 0.5;
        const segs = 128;

        for (const sw of this.shockwaves) {
            const aNorm = Math.max(0, Math.min(1, sw.alpha));
            const rCore = Math.max(8, sw.radius);
            const rIn = Math.max(2, rCore - sw.width * 1.15);
            const rOut = rCore + sw.width * 1.65;
            const cZero: RGBA = { r: base.r, g: base.g, b: base.b, a: 0 };
            const cGlow: RGBA = { r: base.r, g: base.g, b: base.b, a: aNorm * 0.38 };
            const cCore: RGBA = {
                r: Math.min(1, base.r * 0.55 + 0.5),
                g: Math.min(1, base.g * 0.55 + 0.5),
                b: Math.min(1, base.b * 0.55 + 0.5),
                a: aNorm * 0.72,
            };

            const verts: number[] = [];
            const pushQuad = (r0: number, c0: RGBA, r1: number, c1: RGBA) => {
                for (let i = 0; i < segs; i++) {
                    const a0 = (i / segs) * Math.PI * 2;
                    const a1 = ((i + 1) / segs) * Math.PI * 2;
                    const cos0 = Math.cos(a0);
                    const sin0 = Math.sin(a0);
                    const cos1 = Math.cos(a1);
                    const sin1 = Math.sin(a1);
                    this.pushPremulColorVert(verts, cx + cos0 * r0, cy + sin0 * r0, c0);
                    this.pushPremulColorVert(verts, cx + cos0 * r1, cy + sin0 * r1, c1);
                    this.pushPremulColorVert(verts, cx + cos1 * r0, cy + sin1 * r0, c0);
                    this.pushPremulColorVert(verts, cx + cos0 * r1, cy + sin0 * r1, c1);
                    this.pushPremulColorVert(verts, cx + cos1 * r1, cy + sin1 * r1, c1);
                    this.pushPremulColorVert(verts, cx + cos1 * r0, cy + sin1 * r0, c0);
                }
            };

            // Inner soft feather -> luminous rim -> crisp thin core -> outer soft fade
            pushQuad(rIn, cZero, rCore - 2.0, cGlow);
            pushQuad(rCore - 2.0, cCore, rCore + 2.0, cCore);
            pushQuad(rCore + 2.0, cGlow, rOut, cZero);
            this.drawColorTriangles(verts, 'Add');
        }
    }

    private buildGodRaysProgram() {
        const vs = `
            attribute vec2 aClip;
            uniform vec2 uRes;
            varying vec2 vPos;
            void main() {
                gl_Position = vec4(aClip, 0.0, 1.0);
                vPos = vec2((aClip.x * 0.5 + 0.5) * uRes.x, (0.5 - aClip.y * 0.5) * uRes.y);
            }
        `;
        const fs = `
            precision highp float;
            varying vec2 vPos;
            uniform vec2 uRes;
            uniform vec2 uCenter;
            uniform float uTime;
            uniform float uIntensity;
            uniform float uEnergy;
            uniform vec3 uColor;
            void main() {
                vec2 p = vPos - uCenter;
                float minD = min(uRes.x, uRes.y);
                float dist = length(p) / max(1.0, minD);
                float ang = atan(p.y, p.x);

                float r1 = pow(max(0.0, 0.5 + 0.5 * sin(ang * 10.0 + uTime * 0.35)), 3.2);
                float r2 = pow(max(0.0, 0.5 + 0.5 * cos(ang * 16.0 - uTime * 0.52)), 4.0);
                float r3 = pow(max(0.0, 0.5 + 0.5 * sin(ang * 6.0 - uTime * 0.18)), 2.2);
                float rays = r1 * 0.48 + r2 * 0.32 + r3 * 0.35;

                float radial = exp(-dist * (1.8 - uEnergy * 0.42)) * smoothstep(0.06, 0.22, dist);
                float alpha = rays * radial * uIntensity * (0.48 + uEnergy * 0.58);
                if (alpha <= 0.002) discard;
                gl_FragColor = vec4(uColor * alpha, alpha);
            }
        `;
        const p = this.compileProgram(vs, fs);
        const gl = this.gl;
        return {
            program: p,
            aClip: gl.getAttribLocation(p, 'aClip'),
            uRes: gl.getUniformLocation(p, 'uRes')!,
            uCenter: gl.getUniformLocation(p, 'uCenter')!,
            uTime: gl.getUniformLocation(p, 'uTime')!,
            uIntensity: gl.getUniformLocation(p, 'uIntensity')!,
            uEnergy: gl.getUniformLocation(p, 'uEnergy')!,
            uColor: gl.getUniformLocation(p, 'uColor')!,
        };
    }

    private buildCinemaFxProgram() {
        const vs = `
            attribute vec2 aClip;
            attribute vec2 aUv;
            varying vec2 vUv;
            void main() {
                gl_Position = vec4(aClip, 0.0, 1.0);
                vUv = aUv;
            }
        `;
        const fs = `
            precision highp float;
            varying vec2 vUv;
            uniform sampler2D uTex;
            uniform vec2 uRes;
            uniform float uTime;
            uniform vec2 uShake;
            uniform float uZoom;
            uniform float uGlitch;
            uniform float uScanlines;
            uniform float uGrain;
            uniform float uVignette;

            float hash(vec2 p) {
                return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
            }

            void main() {
                // 1. Camera Bass Zoom + Damped Shake
                vec2 uv = (vUv - 0.5) / max(1.0, uZoom) + 0.5 + uShake;

                // 2. Digital Block-Slice Glitch + RGB Split on Intense Drops
                float slice = floor(uv.y * 28.0);
                float tick = floor(uTime * 18.0);
                float rnd = hash(vec2(slice, tick));
                float gMask = step(0.84 - min(0.28, uGlitch * 0.2), rnd) * step(0.02, uGlitch);
                float xOff = (rnd - 0.5) * 0.055 * uGlitch * gMask;
                vec2 uvR = clamp(uv + vec2(xOff + 0.005 * uGlitch, 0.0), 0.001, 0.999);
                vec2 uvG = clamp(uv + vec2(xOff, 0.0), 0.001, 0.999);
                vec2 uvB = clamp(uv + vec2(xOff - 0.005 * uGlitch, 0.0), 0.001, 0.999);

                vec3 col = vec3(
                    texture2D(uTex, uvR).r,
                    texture2D(uTex, uvG).g,
                    texture2D(uTex, uvB).b
                );

                // 3. CRT / VHS Scanlines
                if (uScanlines > 0.01) {
                    float line = sin(vUv.y * uRes.y * 1.45 + uTime * 2.0) * 0.5 + 0.5;
                    col *= mix(1.0, 0.72 + 0.28 * line, uScanlines * 0.75);
                }

                // 4. Organic Film Grain
                if (uGrain > 0.01) {
                    float g = (hash(vUv * uRes + vec2(uTime * 91.7, uTime * 37.3)) - 0.5) * 0.14 * uGrain;
                    col += g;
                }

                // 5. Adjustable Optical Vignette
                if (uVignette > 0.01) {
                    float d = length((vUv - 0.5) * vec2(1.25, 1.0));
                    float vig = smoothstep(0.95, 0.3, d);
                    col *= mix(1.0, vig, uVignette * 0.85);
                }

                gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
            }
        `;
        const p = this.compileProgram(vs, fs);
        const gl = this.gl;
        return {
            program: p,
            aClip: gl.getAttribLocation(p, 'aClip'),
            aUv: gl.getAttribLocation(p, 'aUv'),
            uTex: gl.getUniformLocation(p, 'uTex')!,
            uRes: gl.getUniformLocation(p, 'uRes')!,
            uTime: gl.getUniformLocation(p, 'uTime')!,
            uShake: gl.getUniformLocation(p, 'uShake')!,
            uZoom: gl.getUniformLocation(p, 'uZoom')!,
            uGlitch: gl.getUniformLocation(p, 'uGlitch')!,
            uScanlines: gl.getUniformLocation(p, 'uScanlines')!,
            uGrain: gl.getUniformLocation(p, 'uGrain')!,
            uVignette: gl.getUniformLocation(p, 'uVignette')!,
        };
    }
}
