import { AudioEngine, type AudioFrame } from '../audio/AudioEngine';
import {
    DEFAULT_POST_FX,
    type BackgroundConfig,
    type BlendMode,
    type CircularBarLayerConfig,
    type ComponentLayerConfig,
    type DiscLayerConfig,
    type FluidLayerConfig,
    type ImageLayerConfig,
    type LayerConfig,
    type LinearBarLayerConfig,
    type LogoConfig,
    type ParticleLayerConfig,
    type PostFxConfig,
} from '../../renderer/types';

interface LayerHandle<T> {
    config: T;
    setConfig: (config: T) => void;
    setImage?: (img: HTMLImageElement | HTMLVideoElement | null) => void;
}

interface SpringPoint {
    height: number;
    velocity: number;
}

interface CircularLayerState {
    barHeights: Float32Array;
    barVelocities: Float32Array;
    springs: SpringPoint[];
    rotationOffset: number;
    prevBass: number;
    lobePhase: number;
    lobeEnergy: number;
    lobeCount: number;
    lobeTime: number;
}

interface LinearLayerState {
    barHeights: Float32Array;
    barVelocities: Float32Array;
}

interface Particle {
    x: number;
    y: number;
    z: number; // used in tunnel-3d mode
    vx: number;
    vy: number;
    vz: number;
    size: number;
    life: number;
    maxLife: number;
    alpha: number;
    seed: number;
    colorMix: number;
    mode: 'free' | 'orbit' | 'tunnel-3d';
    angle: number;
    radius: number;
    angularVelocity: number;
}

interface ColorProgramInfo {
    program: WebGLProgram;
    aPosition: number;
    aColor: number;
    uResolution: WebGLUniformLocation;
}

interface PointProgramInfo {
    program: WebGLProgram;
    aPosition: number;
    aSize: number;
    aColor: number;
    uResolution: WebGLUniformLocation;
}

interface TextureProgramInfo {
    program: WebGLProgram;
    aPosition: number;
    aUv: number;
    uResolution: WebGLUniformLocation;
    uTexture: WebGLUniformLocation;
    uTint: WebGLUniformLocation;
    uCircleMask: WebGLUniformLocation;
    uFitMode: WebGLUniformLocation;
    uImageAspect: WebGLUniformLocation;
    uVignette: WebGLUniformLocation;
}

interface BlurProgramInfo {
    program: WebGLProgram;
    aClipPos: number;
    aUv: number;
    uTexture: WebGLUniformLocation;
    uTexelStep: WebGLUniformLocation;
}

interface PostFxProgramInfo {
    program: WebGLProgram;
    aClipPos: number;
    aUv: number;
    uTexture: WebGLUniformLocation;
    uResolution: WebGLUniformLocation;
    uMotionBlur: WebGLUniformLocation;
    uRgbSplit: WebGLUniformLocation;
    uMirrorMode: WebGLUniformLocation;
    uMirrorFlip: WebGLUniformLocation;
    uFxaa: WebGLUniformLocation;
}

interface FboTarget {
    fbo: WebGLFramebuffer;
    texture: WebGLTexture;
    width: number;
    height: number;
}

const DEFAULT_BACKGROUND: BackgroundConfig = {
    id: 'bg-layer',
    type: 'image',
    name: 'Background',
    visible: true,
    opacity: 0.85,
    blendMode: 'normal',
    imageUrl: '',
    blur: 0,
    vignette: 0.35,
    scale: 1.06,
    pulseAmount: 0.45,
    shakeAmount: 0.35,
    animationMode: 'zoom',
    amplitude: 0.4,
    speed: 0.15,
    direction: 'right',
};

const DEFAULT_LOGO: LogoConfig = {
    id: 'logo-layer',
    type: 'logo',
    name: 'Logo',
    visible: false,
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
};

const SUPPORTED_LAYER_TYPES = new Set<LayerConfig['type']>([
    'circular-bars',
    'linear-bars',
    'fluid',
    'bars',
    'particles',
    'disc',
    'image',
]);

export class WebGLPreviewEngine {
    static canRenderLayers(layers: LayerConfig[]): boolean {
        return layers.every((layer) => !layer.visible || SUPPORTED_LAYER_TYPES.has(layer.type));
    }

    private readonly canvas: HTMLCanvasElement;
    private readonly gl: WebGLRenderingContext;

    private audioEngine: AudioEngine | null = null;
    private width = 1;
    private height = 1;
    private pixelWidth = 1;
    private pixelHeight = 1;
    private time = 0;
    private isRunning = false;
    private rafId = 0;

    private layers: LayerConfig[] = [];
    private postFx: PostFxConfig = { ...DEFAULT_POST_FX };

    private bgMediaSource: HTMLImageElement | HTMLVideoElement | null = null;
    private logoImage: HTMLImageElement | null = null;
    private backgroundTexture: WebGLTexture | null = null;
    private logoTexture: WebGLTexture | null = null;
    private layerImageTextures = new Map<string, { url: string; tex: WebGLTexture; img: HTMLImageElement }>();
    private logoReactiveRotation = 0;

    private readonly colorProgram: ColorProgramInfo;
    private readonly pointProgram: PointProgramInfo;
    private readonly textureProgram: TextureProgramInfo;
    private readonly blurProgram: BlurProgramInfo;
    private readonly postFxProgram: PostFxProgramInfo;

    private readonly colorBuffer: WebGLBuffer;
    private readonly pointBuffer: WebGLBuffer;
    private readonly textureBuffer: WebGLBuffer;
    private readonly fullscreenQuadBuffer: WebGLBuffer;

    // Multi-FBO Render Graph (Elements -> PingPong Blur -> Scene Composite -> PostFX+FXAA Screen)
    private elementsFbo: FboTarget | null = null;
    private blurPingFbo: FboTarget | null = null;
    private blurPongFbo: FboTarget | null = null;
    private sceneFbo: FboTarget | null = null;

    private readonly circularStates = new Map<string, CircularLayerState>();
    private readonly linearStates = new Map<string, LinearLayerState>();
    private readonly particleStates = new Map<string, Particle[]>();

    public readonly backgroundLayer: LayerHandle<BackgroundConfig>;
    public readonly logoLayer: LayerHandle<LogoConfig>;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        const gl = canvas.getContext('webgl', {
            alpha: false,
            antialias: true,
            premultipliedAlpha: false,
            preserveDrawingBuffer: true, // Critical for reliable frame export & screenshots
        });
        if (!gl) {
            throw new Error('WebGL not available');
        }
        this.gl = gl;

        this.colorProgram = this.createColorProgram();
        this.pointProgram = this.createPointProgram();
        this.textureProgram = this.createTextureProgram();
        this.blurProgram = this.createBlurProgram();
        this.postFxProgram = this.createPostFxProgram();

        this.colorBuffer = this.mustCreateBuffer();
        this.pointBuffer = this.mustCreateBuffer();
        this.textureBuffer = this.mustCreateBuffer();
        this.fullscreenQuadBuffer = this.createFullscreenQuadBuffer();

        this.gl.disable(this.gl.DEPTH_TEST);
        this.gl.disable(this.gl.CULL_FACE);
        this.gl.enable(this.gl.BLEND);
        this.gl.pixelStorei(this.gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);

        let bgConfig: BackgroundConfig = { ...DEFAULT_BACKGROUND };
        let logoConfig: LogoConfig = { ...DEFAULT_LOGO };

        this.backgroundLayer = {
            config: bgConfig,
            setConfig: (config: BackgroundConfig) => {
                bgConfig = config;
                this.backgroundLayer.config = config;
            },
            setImage: (img: HTMLImageElement | HTMLVideoElement | null) => {
                this.setBackgroundImage(img);
            },
        };

        this.logoLayer = {
            config: logoConfig,
            setConfig: (config: LogoConfig) => {
                logoConfig = config;
                this.logoLayer.config = config;
            },
            setImage: (img: HTMLImageElement | HTMLVideoElement | null) => {
                this.setLogoImage(img as HTMLImageElement | null);
            },
        };

        this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    }

    connectAudio(engine: AudioEngine) {
        this.audioEngine = engine;
    }

    setPostFx(config: PostFxConfig) {
        this.postFx = { ...DEFAULT_POST_FX, ...config };
    }

    resetSimulation() {
        this.time = 0;
        this.logoReactiveRotation = 0;
        this.circularStates.clear();
        this.linearStates.clear();
        this.particleStates.clear();
    }

    resize(w: number, h: number, exactPixels: boolean = false) {
        this.width = Math.max(1, Math.floor(w));
        this.height = Math.max(1, Math.floor(h));
        const dpr = exactPixels ? 1 : Math.min(window.devicePixelRatio || 1, 1.75);
        this.pixelWidth = Math.max(2, Math.floor(this.width * dpr));
        this.pixelHeight = Math.max(2, Math.floor(this.height * dpr));

        if (this.canvas.width !== this.pixelWidth || this.canvas.height !== this.pixelHeight) {
            this.canvas.width = this.pixelWidth;
            this.canvas.height = this.pixelHeight;
        }

        this.ensureRenderTargets(this.pixelWidth, this.pixelHeight);
        this.gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
    }

    private ensureRenderTargets(pw: number, ph: number) {
        const halfW = Math.max(2, Math.floor(pw * 0.5));
        const halfH = Math.max(2, Math.floor(ph * 0.5));

        if (!this.elementsFbo || this.elementsFbo.width !== pw || this.elementsFbo.height !== ph) {
            this.deleteFbo(this.elementsFbo);
            this.deleteFbo(this.sceneFbo);
            this.elementsFbo = this.createFbo(pw, ph);
            this.sceneFbo = this.createFbo(pw, ph);
        }

        if (!this.blurPingFbo || this.blurPingFbo.width !== halfW || this.blurPingFbo.height !== halfH) {
            this.deleteFbo(this.blurPingFbo);
            this.deleteFbo(this.blurPongFbo);
            this.blurPingFbo = this.createFbo(halfW, halfH);
            this.blurPongFbo = this.createFbo(halfW, halfH);
        }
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
        if (!fbo) throw new Error('Failed to create WebGL framebuffer');
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        return { fbo, texture: tex, width: w, height: h };
    }

    private deleteFbo(target: FboTarget | null) {
        if (!target) return;
        this.gl.deleteFramebuffer(target.fbo);
        this.gl.deleteTexture(target.texture);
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
        this.stop();
        if (this.backgroundTexture) this.gl.deleteTexture(this.backgroundTexture);
        if (this.logoTexture) this.gl.deleteTexture(this.logoTexture);
        for (const entry of this.layerImageTextures.values()) {
            this.gl.deleteTexture(entry.tex);
        }
        this.layerImageTextures.clear();
        this.deleteFbo(this.elementsFbo);
        this.deleteFbo(this.blurPingFbo);
        this.deleteFbo(this.blurPongFbo);
        this.deleteFbo(this.sceneFbo);
        this.gl.deleteBuffer(this.colorBuffer);
        this.gl.deleteBuffer(this.pointBuffer);
        this.gl.deleteBuffer(this.textureBuffer);
        this.gl.deleteBuffer(this.fullscreenQuadBuffer);
        this.gl.deleteProgram(this.colorProgram.program);
        this.gl.deleteProgram(this.pointProgram.program);
        this.gl.deleteProgram(this.textureProgram.program);
        this.gl.deleteProgram(this.blurProgram.program);
        this.gl.deleteProgram(this.postFxProgram.program);
    }

    syncLayers(configs: LayerConfig[]) {
        this.layers = configs;
        const ids = new Set(configs.map((layer) => layer.id));
        for (const key of this.circularStates.keys()) {
            if (!ids.has(key)) this.circularStates.delete(key);
        }
        for (const key of this.linearStates.keys()) {
            if (!ids.has(key)) this.linearStates.delete(key);
        }
        for (const key of this.particleStates.keys()) {
            if (!ids.has(key)) this.particleStates.delete(key);
        }
    }

    /**
     * Multi-FBO Pulse-inspired Render Graph:
     * Pass 1: Render glowing audio-reactive layers into `elementsFbo` (alpha-preserved).
     * Pass 2: Separable multi-pass Gaussian blur stack into `blurPingFbo` / `blurPongFbo`.
     * Pass 3: Composite Background + 3 UV-scaled Colored Halos + Crisp Elements + Center Logo into `sceneFbo`.
     * Pass 4: Final Post-FX (Mirror, Radial Motion Blur, RGB Split, FXAA) to screen.
     */
    renderFrame(frame: AudioFrame) {
        const gl = this.gl;
        const delta = frame.deltaTime > 0 ? frame.deltaTime : 1 / 60;
        this.time = frame.time > 0 ? frame.time : this.time + delta;

        this.ensureRenderTargets(this.pixelWidth, this.pixelHeight);
        if (!this.elementsFbo || !this.blurPingFbo || !this.blurPongFbo || !this.sceneFbo) return;

        // Refresh live video texture if background is an HTMLVideoElement
        if (this.bgMediaSource && this.bgMediaSource instanceof HTMLVideoElement) {
            if (this.bgMediaSource.readyState >= 2) {
                this.backgroundTexture = this.uploadTexture(this.bgMediaSource, this.backgroundTexture);
            }
        }

        // --- PASS 1: Render Visualizer Elements into elementsFbo ---
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.elementsFbo.fbo);
        gl.viewport(0, 0, this.elementsFbo.width, this.elementsFbo.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        const logoRadius = this.getLogoRadius(frame);
        for (const layer of this.layers) {
            if (!layer.visible) continue;
            const layerFrame = this.getDelayedAudioFrame(layer, frame);
            switch (layer.type) {
                case 'circular-bars':
                    this.drawCircularBarsLayer(layer as CircularBarLayerConfig, layerFrame, logoRadius);
                    break;
                case 'linear-bars':
                    this.drawLinearBarsLayer(layer as LinearBarLayerConfig, layerFrame);
                    break;
                case 'fluid':
                    this.drawFluidLayer(layer as FluidLayerConfig, layerFrame, logoRadius);
                    break;
                case 'bars':
                    this.drawClassicBarsLayer(layer as ComponentLayerConfig, layerFrame, logoRadius);
                    break;
                case 'particles':
                    this.drawParticleLayer(layer as ParticleLayerConfig, layerFrame, delta);
                    break;
                case 'disc':
                    this.drawDiscLayer(layer as DiscLayerConfig, layerFrame);
                    break;
                case 'image':
                    this.drawCustomImageLayer(layer as ImageLayerConfig, layerFrame);
                    break;
                default:
                    break;
            }
        }

        // --- PASS 2: Separable Gaussian Blur Stack (2 ping-pong iterations) ---
        const bloomActive = this.postFx.bloomEnabled && this.postFx.bloomIntensity > 0.01;
        if (bloomActive) {
            const radiusScale = Math.max(0.5, this.postFx.bloomRadius || 6) * 0.35;
            // Iteration 1: elementsFbo -> Horizontal -> blurPingFbo -> Vertical -> blurPongFbo
            this.runBlurPass(this.elementsFbo.texture, this.blurPingFbo, radiusScale / this.blurPingFbo.width, 0);
            this.runBlurPass(this.blurPingFbo.texture, this.blurPongFbo, 0, radiusScale / this.blurPongFbo.height);
            // Iteration 2 (wider soft aura): blurPongFbo -> Horizontal -> blurPingFbo -> Vertical -> blurPongFbo
            const wideScale = radiusScale * 1.85;
            this.runBlurPass(this.blurPongFbo.texture, this.blurPingFbo, wideScale / this.blurPingFbo.width, 0);
            this.runBlurPass(this.blurPingFbo.texture, this.blurPongFbo, 0, wideScale / this.blurPongFbo.height);
        }

        // --- PASS 3: Scene Composite into sceneFbo ---
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo.fbo);
        gl.viewport(0, 0, this.sceneFbo.width, this.sceneFbo.height);
        gl.clearColor(0.025, 0.028, 0.045, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        const bgFrame = this.getDelayedAudioFrame(this.backgroundLayer.config, frame);
        this.drawBackground(bgFrame);

        // Pulse 3-Halo UV-Scaled Volumetric Bloom (3layer -> 2layer -> 1layer)
        if (bloomActive) {
            const beatBoost = 1.0 + frame.bass * 0.32;
            const baseIntensity = this.clamp(this.postFx.bloomIntensity * beatBoost, 0, 3.0);
            const halos: Array<{ scale: number; color: string; weight: number }> = [
                { scale: this.postFx.halo3Scale || 1.18, color: this.postFx.halo3Color || '#9333ea', weight: 0.48 },
                { scale: this.postFx.halo2Scale || 1.07, color: this.postFx.halo2Color || '#3b82f6', weight: 0.68 },
                { scale: this.postFx.halo1Scale || 1.0, color: this.postFx.halo1Color || '#00f2fe', weight: 0.92 },
            ];

            for (const halo of halos) {
                if (halo.scale <= 0.05) continue;
                const halfSpan = 0.5 / halo.scale;
                const u0 = 0.5 - halfSpan;
                const u1 = 0.5 + halfSpan;
                // FBO textures in WebGL have v=1 at top and v=0 at bottom when rendered via clip-space flip
                const vTop = 0.5 + halfSpan;
                const vBot = 0.5 - halfSpan;
                const quad = [
                    0, 0, u0, vTop,
                    this.width, 0, u1, vTop,
                    0, this.height, u0, vBot,
                    0, this.height, u0, vBot,
                    this.width, 0, u1, vTop,
                    this.width, this.height, u1, vBot,
                ];
                const tint = this.parseColor(halo.color, Math.min(1.5, baseIntensity * halo.weight));
                this.drawTexturedTriangles(
                    this.blurPongFbo.texture,
                    quad,
                    this.postFx.bloomBlendMode || 'add',
                    tint,
                    0,
                    0,
                    1,
                    0
                );
            }
        }

        // Crisp Unblurred Elements Layer on top
        if (this.postFx.showCrispContent !== false || !bloomActive) {
            const fullFboQuad = [
                0, 0, 0, 1,
                this.width, 0, 1, 1,
                0, this.height, 0, 0,
                0, this.height, 0, 0,
                this.width, 0, 1, 1,
                this.width, this.height, 1, 0,
            ];
            this.drawTexturedTriangles(
                this.elementsFbo.texture,
                fullFboQuad,
                'normal',
                [1, 1, 1, 1],
                0,
                0,
                1,
                0
            );
        }

        // Center Logo Crisp Overlay
        const logoFrame = this.getDelayedAudioFrame(this.logoLayer.config, frame);
        this.drawLogo(logoFrame);

        // --- PASS 4: Post-FX (Mirror + Motion Blur + RGB Split + FXAA) -> Screen ---
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
        gl.disable(gl.BLEND);
        this.runPostFxPass(this.sceneFbo.texture, frame);
        gl.enable(gl.BLEND);
    }

    private runBlurPass(sourceTex: WebGLTexture, target: FboTarget, stepX: number, stepY: number) {
        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.viewport(0, 0, target.width, target.height);
        gl.disable(gl.BLEND);

        gl.useProgram(this.blurProgram.program);
        this.disableAllAttribArrays();

        gl.bindBuffer(gl.ARRAY_BUFFER, this.fullscreenQuadBuffer);
        gl.enableVertexAttribArray(this.blurProgram.aClipPos);
        gl.vertexAttribPointer(this.blurProgram.aClipPos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(this.blurProgram.aUv);
        gl.vertexAttribPointer(this.blurProgram.aUv, 2, gl.FLOAT, false, 16, 8);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sourceTex);
        gl.uniform1i(this.blurProgram.uTexture, 0);
        gl.uniform2f(this.blurProgram.uTexelStep, stepX, stepY);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.enable(gl.BLEND);
    }

    private runPostFxPass(sceneTex: WebGLTexture, frame: AudioFrame) {
        const gl = this.gl;
        gl.useProgram(this.postFxProgram.program);
        this.disableAllAttribArrays();

        gl.bindBuffer(gl.ARRAY_BUFFER, this.fullscreenQuadBuffer);
        gl.enableVertexAttribArray(this.postFxProgram.aClipPos);
        gl.vertexAttribPointer(this.postFxProgram.aClipPos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(this.postFxProgram.aUv);
        gl.vertexAttribPointer(this.postFxProgram.aUv, 2, gl.FLOAT, false, 16, 8);

        const beatDrive = frame.measures?.beat ?? frame.bass;
        const motionBlur = this.postFx.motionBlurEnabled
            ? (this.postFx.motionBlurAmount || 0) * (this.postFx.motionBlurBeatReactive ? Math.max(0.08, beatDrive) : 0.65)
            : 0;
        const rgbSplit = this.postFx.rgbSplitEnabled
            ? (this.postFx.rgbSplitAmount || 0) * (this.postFx.rgbSplitBeatReactive ? Math.max(0.1, beatDrive) : 0.65)
            : 0;

        let mirrorCode = 0;
        if (this.postFx.mirrorMode === 'horizontal') mirrorCode = 1;
        else if (this.postFx.mirrorMode === 'vertical') mirrorCode = 2;
        else if (this.postFx.mirrorMode === 'quad') mirrorCode = 3;

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sceneTex);
        gl.uniform1i(this.postFxProgram.uTexture, 0);
        gl.uniform2f(this.postFxProgram.uResolution, this.pixelWidth, this.pixelHeight);
        gl.uniform1f(this.postFxProgram.uMotionBlur, motionBlur);
        gl.uniform1f(this.postFxProgram.uRgbSplit, rgbSplit);
        gl.uniform1f(this.postFxProgram.uMirrorMode, mirrorCode);
        gl.uniform1f(this.postFxProgram.uMirrorFlip, this.postFx.mirrorFlip ? 1 : 0);
        gl.uniform1f(this.postFxProgram.uFxaa, this.postFx.fxaaEnabled !== false ? 1 : 0);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    private loop = () => {
        if (!this.isRunning) return;
        if (this.audioEngine) {
            const frame = this.audioEngine.computeFrame();
            this.renderFrame(frame);
        }
        this.rafId = requestAnimationFrame(this.loop);
    };

    private getDelayedAudioFrame(layerConfig: { audioDelayMs?: number } | null, currentFrame: AudioFrame): AudioFrame {
        if (!this.audioEngine || !layerConfig) return currentFrame;
        const delayMs = Math.max(0, Number(layerConfig.audioDelayMs || 0));
        if (delayMs <= 0) return currentFrame;
        const frameMs = currentFrame.deltaTime > 0 ? currentFrame.deltaTime * 1000 : 1000 / 60;
        const framesBack = Math.max(1, Math.round(delayMs / frameMs));
        return this.audioEngine.getDelayedFrame(framesBack) || currentFrame;
    }

    private setBackgroundImage(img: HTMLImageElement | HTMLVideoElement | null) {
        this.bgMediaSource = img;
        if (!img) {
            if (this.backgroundTexture) this.gl.deleteTexture(this.backgroundTexture);
            this.backgroundTexture = null;
            return;
        }
        if (img instanceof HTMLVideoElement && img.readyState < 2) {
            return;
        }
        this.backgroundTexture = this.uploadTexture(img, this.backgroundTexture);
    }

    private setLogoImage(img: HTMLImageElement | null) {
        this.logoImage = img;
        if (!img) {
            if (this.logoTexture) this.gl.deleteTexture(this.logoTexture);
            this.logoTexture = null;
            return;
        }
        this.logoTexture = this.uploadTexture(img, this.logoTexture);
    }

    private drawBackground(audioData: AudioFrame) {
        const cfg = this.backgroundLayer.config;
        if (!cfg.visible) return;

        // Studio ambient radial aura when no custom image/video is loaded
        if (!this.backgroundTexture) {
            const cx = this.width * 0.5;
            const cy = this.height * 0.5;
            const maxDim = Math.max(this.width, this.height) * 0.95;
            const pulse = 1 + audioData.bass * 0.14;
            const points: number[] = [];
            this.pushPointVertex(points, cx, cy, maxDim * pulse, [0.05, 0.11, 0.22, 0.55]);
            this.pushPointVertex(points, cx, cy, maxDim * 0.52 * pulse, [0.04, 0.2, 0.32, 0.35]);
            this.drawPoints(points, 'add', 1);
            return;
        }

        const opacity = this.clamp(cfg.opacity ?? 1, 0, 1);
        if (opacity <= 0) return;

        const beatPulse = (cfg.pulseAmount || 0) * audioData.bass * 0.12;
        const animZoom = cfg.animationMode === 'zoom' ? Math.sin(this.time * (cfg.speed || 0.2)) * (cfg.amplitude || 0.3) * 0.06 : 0;
        const baseScale = Math.max(0.4, cfg.scale || 1.05);
        const effectiveScale = Math.max(0.4, baseScale + beatPulse + animZoom);
        const halfUv = 0.5 / effectiveScale;

        const amp = cfg.amplitude || 0;
        const speed = cfg.speed || 0.15;
        let panX = 0;
        let panY = 0;
        if (cfg.animationMode === 'pan') {
            const dir = cfg.direction || 'right';
            const pan = Math.sin(this.time * speed) * amp * 0.07;
            if (dir === 'left' || dir === 'right') panX = dir === 'left' ? -pan : pan;
            if (dir === 'up' || dir === 'down') panY = dir === 'up' ? -pan : pan;
        }

        // Deterministic Pulse BeatCamShake (identical in preview and MP4 export!)
        const shakeAmt = cfg.animationMode === 'shake' ? Math.max(0.5, cfg.shakeAmount || 0.6) : (cfg.shakeAmount || 0);
        if (shakeAmt > 0.001 && audioData.measures) {
            panX += audioData.measures.camShakeX * shakeAmt * 0.014;
            panY += audioData.measures.camShakeY * shakeAmt * 0.014;
        }

        const u0 = this.clamp(0.5 - halfUv + panX, 0, 1);
        const u1 = this.clamp(0.5 + halfUv + panX, 0, 1);
        const v0 = this.clamp(0.5 - halfUv + panY, 0, 1);
        const v1 = this.clamp(0.5 + halfUv + panY, 0, 1);

        let srcAspect = 16 / 9;
        if (this.bgMediaSource instanceof HTMLImageElement && this.bgMediaSource.width > 0) {
            srcAspect = this.bgMediaSource.width / this.bgMediaSource.height;
        } else if (this.bgMediaSource instanceof HTMLVideoElement && this.bgMediaSource.videoWidth > 0) {
            srcAspect = this.bgMediaSource.videoWidth / this.bgMediaSource.videoHeight;
        }
        const canvasAspect = this.width / Math.max(1, this.height);
        const relAspect = srcAspect / canvasAspect;

        const vertices = [
            0, 0, u0, v0,
            this.width, 0, u1, v0,
            0, this.height, u0, v1,
            0, this.height, u0, v1,
            this.width, 0, u1, v0,
            this.width, this.height, u1, v1,
        ];

        this.drawTexturedTriangles(
            this.backgroundTexture,
            vertices,
            cfg.blendMode,
            [1, 1, 1, opacity],
            0,
            1, // cover aspect-ratio fit
            relAspect,
            this.clamp(cfg.vignette ?? 0.3, 0, 1)
        );
    }

    private drawCustomImageLayer(config: ImageLayerConfig, audioData: AudioFrame) {
        if (!config.imageUrl) return;
        let entry = this.layerImageTextures.get(config.id);
        if (!entry || entry.url !== config.imageUrl) {
            if (entry) this.gl.deleteTexture(entry.tex);
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = config.imageUrl;
            const tex = this.mustCreateTexture();
            entry = { url: config.imageUrl, tex, img };
            this.layerImageTextures.set(config.id, entry);
            img.onload = () => {
                this.uploadTexture(img, tex);
            };
        }
        if (!entry.img.complete || entry.img.naturalWidth === 0) return;

        const pulse = 1 + (config.pulseAmount || 0) * audioData.bass * 0.15;
        const scale = Math.max(0.1, (config.scale || 1) * pulse);
        const w = this.width * 0.35 * scale;
        const h = (w / Math.max(0.1, entry.img.naturalWidth / entry.img.naturalHeight));
        const cx = this.width * 0.5;
        const cy = this.height * 0.5;
        const x0 = cx - w * 0.5;
        const y0 = cy - h * 0.5;
        const x1 = cx + w * 0.5;
        const y1 = cy + h * 0.5;

        const verts = [
            x0, y0, 0, 0,
            x1, y0, 1, 0,
            x0, y1, 0, 1,
            x0, y1, 0, 1,
            x1, y0, 1, 0,
            x1, y1, 1, 1,
        ];
        this.drawTexturedTriangles(
            entry.tex,
            verts,
            config.blendMode,
            [1, 1, 1, this.clamp(config.opacity ?? 1, 0, 1)],
            0,
            0,
            1,
            this.clamp(config.vignette ?? 0, 0, 1)
        );
    }

    private drawCircularBarsLayer(config: CircularBarLayerConfig, audioData: AudioFrame, minRadius: number) {
        const style = config.barStyle || 'bars';
        if (style === 'liquid' || style === 'line') {
            this.drawLiquidOrLineRing(config, audioData, minRadius, style === 'line');
            if (config.dualBarsOverlay) {
                this.drawCircularBars(
                    {
                        ...config,
                        id: `${config.id}__dual`,
                        barStyle: 'round-bars',
                        maxHeight: (config.maxHeight || 120) * (config.dualBarsHeightRatio ?? 0.65),
                    },
                    audioData,
                    minRadius
                );
            }
            return;
        }
        this.drawCircularBars(config, audioData, minRadius);
    }

    private drawCircularBars(config: CircularBarLayerConfig, audioData: AudioFrame, minRadius: number) {
        const count = Math.max(8, Math.floor(config.barCount || 72));
        const state = this.getCircularState(config.id, count);
        const frequencies = this.getFrequencyData(audioData.spectrum, count, config.frequencyStart ?? 0, config.frequencyEnd ?? 1);
        const mapped = config.mirror ? this.mirrorArray(frequencies) : frequencies;

        const dt = this.clamp(audioData.deltaTime || 1 / 60, 1 / 240, 0.1);
        const maxHeight = Math.max(1, config.maxHeight || 130);
        const minHeight = Math.max(0, config.minHeight || 2);

        for (let i = 0; i < count; i++) {
            const safeInput = this.clamp(mapped[i], 0, 2.5);
            const target = safeInput * maxHeight;
            const current = state.barHeights[i];

            if (config.physics) {
                const gravity = (config.gravity || 2) * dt * 60;
                if (target > current) {
                    const riseSpeed = 1 - Math.pow(config.smoothUp ?? 0.35, dt * 60);
                    state.barHeights[i] += (target - current) * riseSpeed;
                    state.barVelocities[i] = 0;
                } else {
                    state.barVelocities[i] += gravity;
                    state.barHeights[i] -= state.barVelocities[i];
                    if (state.barHeights[i] < target) {
                        state.barHeights[i] = target;
                        state.barVelocities[i] = 0;
                    }
                }
            } else {
                const sUp = config.smoothUp ?? (config.smoothing ?? 0.45);
                const sDown = config.smoothDown ?? (config.smoothing ?? 0.45);
                const s = target > current ? sUp : sDown;
                const k = 1 - Math.pow(this.clamp(s, 0.01, 0.98), dt * 60);
                state.barHeights[i] += (target - current) * k;
            }
            state.barHeights[i] = this.clamp(state.barHeights[i], 0, maxHeight * 1.5);
        }

        const logoLockedRadius = config.lockAroundLogo !== false ? minRadius : 0;
        const margin = Math.max(0, config.margin ?? 4);
        const radius = Math.max(config.radius || 120, logoLockedRadius + margin, 4);
        const angleStep = (Math.PI * 2) / count;
        const rotation = this.time * (config.rotationSpeed || 0);
        const barWidth = Math.max(1.2, config.barWidth || 3.5);
        const style = config.barStyle || 'bars';
        const verts: number[] = [];
        const tipPoints: number[] = [];

        const cx = this.width * 0.5;
        const cy = this.height * 0.5;

        for (let i = 0; i < count; i++) {
            const height = Math.max(minHeight, state.barHeights[i]);
            const angle = i * angleStep + rotation - Math.PI / 2;
            const dirX = Math.cos(angle);
            const dirY = Math.sin(angle);
            const tanX = -dirY;
            const tanY = dirX;
            const halfW = barWidth * 0.5;
            const outerHalfW = style === 'sharp-bars' ? halfW * 0.22 : halfW;
            const inner = radius;
            const outer = radius + height;

            const p1x = cx + dirX * inner + tanX * halfW;
            const p1y = cy + dirY * inner + tanY * halfW;
            const p2x = cx + dirX * inner - tanX * halfW;
            const p2y = cy + dirY * inner - tanY * halfW;
            const p3x = cx + dirX * outer + tanX * outerHalfW;
            const p3y = cy + dirY * outer + tanY * outerHalfW;
            const p4x = cx + dirX * outer - tanX * outerHalfW;
            const p4y = cy + dirY * outer - tanY * outerHalfW;

            const c = this.getLayerGradientColor(config, i / Math.max(1, count - 1));
            const baseC: [number, number, number, number] = [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85, c[3]];

            this.pushColorVertex(verts, p1x, p1y, baseC);
            this.pushColorVertex(verts, p2x, p2y, baseC);
            this.pushColorVertex(verts, p3x, p3y, c);

            this.pushColorVertex(verts, p3x, p3y, c);
            this.pushColorVertex(verts, p2x, p2y, baseC);
            this.pushColorVertex(verts, p4x, p4y, c);

            if (style === 'round-bars') {
                this.pushPointVertex(tipPoints, cx + dirX * outer, cy + dirY * outer, barWidth * 1.15, c);
                this.pushPointVertex(tipPoints, cx + dirX * inner, cy + dirY * inner, barWidth * 1.05, baseC);
            }
        }

        const opacity = this.clamp(config.opacity ?? 1, 0, 1);
        this.drawColored(this.gl.TRIANGLES, verts, config.blendMode, opacity);
        if (tipPoints.length > 0) {
            this.drawPoints(tipPoints, config.blendMode, opacity);
        }
    }

    /**
     * Clean Outward-Only Liquid & Smooth Line Ring Renderer:
     * - Eliminates the polygonal inner/outer feather seam completely.
     * - Guarantees outward-only excursion >= baseRadius (never penetrates Center Logo).
     * - Supports explicit crisp strokeWidth + strokeColor AND/OR smooth radial gradient fill.
     */
    private drawLiquidOrLineRing(
        config: CircularBarLayerConfig,
        audioData: AudioFrame,
        minRadius: number,
        lineOnlyDefault: boolean
    ) {
        const pointCount = Math.max(128, Math.floor(config.pointCount || 192));
        const state = this.getCircularState(config.id, pointCount);
        if (state.springs.length !== pointCount) {
            state.springs = Array.from({ length: pointCount }, () => ({ height: 0, velocity: 0 }));
        }

        const frequencies = this.getFrequencyData(audioData.spectrum, pointCount, config.frequencyStart ?? 0, config.frequencyEnd ?? 1);
        const mapped = config.mirror ? this.mirrorArray(frequencies) : frequencies;
        const deltaTime = this.clamp(audioData.deltaTime || 1 / 60, 1 / 240, 0.1);
        const rotationOffsetPerSecond = (config.rotationSpeed || 0.2) * (pointCount / (Math.PI * 2));
        state.rotationOffset = (state.rotationOffset + rotationOffsetPerSecond * deltaTime + pointCount) % pointCount;

        const maxHeight = Math.max(2, config.maxHeight || 120);
        const sensitivity = Math.max(0.05, config.sensitivity ?? 1);
        const beatEnergy = this.clamp(audioData.beat ?? 0, 0, 1.2);
        const velocityLimit = maxHeight * (0.85 + beatEnergy * 0.2);
        const tension = this.clamp((config.tension ?? 0.5) * 0.7, 0.02, 0.75);
        const friction = Math.pow(this.clamp(config.friction ?? 0.92, 0.82, 0.992), deltaTime * 60);
        const elasticity = this.clamp((config.elasticity ?? 0.12) * 0.55, 0.01, 0.45);
        const bassEnergy = audioData.bass;
        const globalDrive = Math.max(0, audioData.volume * 0.35 + bassEnergy * 0.38 + audioData.mid * 0.18);
        const driveToTarget = (0.11 + bassEnergy * 0.07) * (deltaTime * 60);

        const bassDelta = Math.max(0, bassEnergy - state.prevBass);
        const kickStrength = this.clamp(audioData.beat * 0.6 + bassDelta * 3.0, 0, 1.25);
        if (kickStrength > 0.35) {
            state.lobeEnergy = Math.max(state.lobeEnergy, 0.25 + kickStrength * 0.9);
            state.lobeCount = kickStrength > 0.88 ? 3 : 2;
            // Deterministic phase seeded by time (identical in preview and export!)
            state.lobePhase = this.time * 1.35;
        }
        state.prevBass = bassEnergy;
        state.lobeTime += deltaTime * (1.8 + bassEnergy * 2.2);
        state.lobeEnergy *= Math.pow(0.86, deltaTime * 60);

        const smoothedInput = new Float32Array(pointCount);
        const blurRadius = bassEnergy > 0.55 ? 2 : 3;
        for (let i = 0; i < pointCount; i++) {
            let sum = 0;
            let weightSum = 0;
            for (let k = -blurRadius; k <= blurRadius; k++) {
                const idx = (i + k + pointCount) % pointCount;
                const w = 1 - Math.abs(k) / (blurRadius + 1);
                sum += mapped[idx] * w;
                weightSum += w;
            }
            smoothedInput[i] = weightSum > 0 ? sum / weightSum : mapped[i];
        }

        for (let i = 0; i < pointCount; i++) {
            const samplePos = i + state.rotationOffset;
            const raw = this.clamp(this.sampleWrapped(smoothedInput, samplePos), 0, 2.0);
            const shaped = Math.pow(raw, 1.28);
            const target = Math.max(0, (shaped * 0.78 + globalDrive * 0.22) * maxHeight * sensitivity);
            const spring = state.springs[i];

            const angleN = i / pointCount;
            const phase = angleN * Math.PI * 2 * Math.max(2, state.lobeCount) + state.lobePhase;
            const lobeShape = Math.pow(Math.max(0, Math.cos(phase)), 1.9);
            const lobeBoost = lobeShape * state.lobeEnergy * maxHeight * (0.14 + bassEnergy * 0.2);

            spring.velocity += (target + lobeBoost - spring.height) * driveToTarget;
            spring.velocity = this.clamp(spring.velocity, -velocityLimit, velocityLimit);
        }

        for (let pass = 0; pass < 3; pass++) {
            const heights = state.springs.map((p) => p.height);
            for (let i = 0; i < pointCount; i++) {
                const spring = state.springs[i];
                const prev = heights[(i - 1 + pointCount) % pointCount];
                const next = heights[(i + 1) % pointCount];
                const forceTension = (prev + next - 2 * spring.height) * tension;
                const forceElasticity = -spring.height * elasticity;
                spring.velocity += forceTension + forceElasticity;
                spring.velocity *= friction;
                spring.height += spring.velocity;
                // Strictly outward >= 0! Never collapses inside the base radius or logo!
                if (spring.height < 0) {
                    spring.height = 0;
                    if (spring.velocity < 0) spring.velocity = 0;
                } else if (spring.height > maxHeight * 1.35) {
                    spring.height = maxHeight * 1.35;
                }
            }
        }

        // Smooth circular contour filter
        let contour = new Float32Array(pointCount);
        for (let i = 0; i < pointCount; i++) contour[i] = state.springs[i].height;
        for (let pass = 0; pass < 2; pass++) {
            const nextContour = new Float32Array(pointCount);
            for (let i = 0; i < pointCount; i++) {
                const prev = contour[(i - 1 + pointCount) % pointCount];
                const curr = contour[i];
                const next = contour[(i + 1) % pointCount];
                nextContour[i] = (prev + curr * 2 + next) * 0.25;
            }
            contour = nextContour;
        }

        const logoLockedRadius = config.lockAroundLogo !== false ? minRadius : 0;
        const margin = Math.max(0, config.margin ?? 4);
        const maxViewportOuter = Math.max(40, Math.min(this.width, this.height) * 0.5 - 10);
        const innerR = this.softLimitRadius(
            Math.max(config.radius || 120, logoLockedRadius + margin, 8),
            maxViewportOuter - 12,
            32
        );
        const breathing = 14 * Math.min(1.5, sensitivity) * bassEnergy;
        const baseOuterR = innerR + (config.minHeight || 0) + breathing;
        const rotation = this.time * (config.rotationSpeed || 0);

        const cx = this.width * 0.5;
        const cy = this.height * 0.5;
        const outerPtsX = new Float32Array(pointCount);
        const outerPtsY = new Float32Array(pointCount);
        const innerPtsX = new Float32Array(pointCount);
        const innerPtsY = new Float32Array(pointCount);
        const colors: Array<[number, number, number, number]> = new Array(pointCount);

        for (let i = 0; i < pointCount; i++) {
            const angle = (i / pointCount) * Math.PI * 2 - Math.PI / 2 + rotation;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const outerR = this.softLimitRadius(baseOuterR + Math.max(0, contour[i]), maxViewportOuter, 26);

            outerPtsX[i] = cx + cos * outerR;
            outerPtsY[i] = cy + sin * outerR;
            innerPtsX[i] = cx + cos * innerR;
            innerPtsY[i] = cy + sin * innerR;
            colors[i] = this.getLiquidCyclicColor(config, i / pointCount, audioData, rotation);
        }

        const opacity = this.clamp(config.opacity ?? 1, 0, 1);
        const isFilled = config.filled ?? !lineOnlyDefault;
        const strokeWidth = Math.max(0, config.strokeWidth ?? (lineOnlyDefault ? Math.max(2.5, config.barWidth || 3) : 2.5));

        if (isFilled) {
            const fillVerts: number[] = [];
            for (let i = 0; i <= pointCount; i++) {
                const idx = i % pointCount;
                const col = colors[idx];
                // Smooth inner-to-outer alpha gradient with zero abrupt seam
                const innerCol: [number, number, number, number] = [col[0] * 0.72, col[1] * 0.72, col[2] * 0.72, col[3] * 0.38];
                const outerCol: [number, number, number, number] = [col[0], col[1], col[2], col[3] * 0.94];
                this.pushColorVertex(fillVerts, outerPtsX[idx], outerPtsY[idx], outerCol);
                this.pushColorVertex(fillVerts, innerPtsX[idx], innerPtsY[idx], innerCol);
            }
            this.drawColored(this.gl.TRIANGLE_STRIP, fillVerts, config.blendMode, opacity);
        }

        if (strokeWidth > 0.1) {
            const strokeVerts: number[] = [];
            const halfStroke = strokeWidth * 0.5;
            const customStroke = config.strokeColor ? this.parseColor(config.strokeColor, 1) : null;

            for (let i = 0; i <= pointCount; i++) {
                const idx = i % pointCount;
                const prev = (idx - 1 + pointCount) % pointCount;
                const next = (idx + 1) % pointCount;

                const tx = outerPtsX[next] - outerPtsX[prev];
                const ty = outerPtsY[next] - outerPtsY[prev];
                const tLen = Math.max(1e-4, Math.hypot(tx, ty));
                // Outward normal perpendicular to closed CW contour
                let nx = ty / tLen;
                let ny = -tx / tLen;
                const radX = outerPtsX[idx] - cx;
                const radY = outerPtsY[idx] - cy;
                if (nx * radX + ny * radY < 0) {
                    nx = -nx;
                    ny = -ny;
                }

                const baseCol = customStroke || colors[idx];
                const brightStroke: [number, number, number, number] = [
                    Math.min(1, baseCol[0] * 1.15 + 0.12),
                    Math.min(1, baseCol[1] * 1.15 + 0.12),
                    Math.min(1, baseCol[2] * 1.15 + 0.12),
                    1.0,
                ];

                // Keep stroke centered -> outward from outerPts so it never bleeds inward
                this.pushColorVertex(
                    strokeVerts,
                    outerPtsX[idx] + nx * strokeWidth,
                    outerPtsY[idx] + ny * strokeWidth,
                    brightStroke
                );
                this.pushColorVertex(
                    strokeVerts,
                    outerPtsX[idx] - nx * (halfStroke * 0.25),
                    outerPtsY[idx] - ny * (halfStroke * 0.25),
                    brightStroke
                );
            }
            this.drawColored(this.gl.TRIANGLE_STRIP, strokeVerts, config.blendMode, opacity);
        }
    }

    private drawFluidLayer(config: FluidLayerConfig, audioData: AudioFrame, minRadius: number) {
        const asCircular: CircularBarLayerConfig = {
            id: config.id,
            type: 'circular-bars',
            name: config.name,
            visible: config.visible,
            opacity: config.opacity,
            blendMode: config.blendMode,
            audioDelayMs: config.audioDelayMs,
            barStyle: 'liquid',
            barCount: Math.max(64, (config.pointCount || 16) * 8),
            pointCount: Math.max(128, (config.pointCount || 16) * 12),
            barWidth: config.strokeWidth || 3,
            minHeight: 4,
            maxHeight: 90 * (config.reactivity || 1.2),
            smoothing: config.smoothness ?? 0.7,
            frequencyStart: config.band === 'treble' ? 0.55 : config.band === 'mid' ? 0.18 : 0.0,
            frequencyEnd: config.band === 'bass' ? 0.25 : config.band === 'mid' ? 0.65 : 1.0,
            color: config.color || '#00d4ff',
            colorSecondary: config.colorEnd,
            useGradient: Boolean(config.colorEnd),
            gradientColors: config.colorEnd ? [config.color, config.colorEnd, config.color] : undefined,
            glow: config.glow ?? 1.5,
            filled: config.filled,
            strokeWidth: config.strokeWidth ?? 2.5,
            radius: config.radius || 160,
            rotationSpeed: config.rotationSpeed ?? 0.2,
            mirror: true,
            lockAroundLogo: config.lockAroundLogo ?? true,
            tension: config.splineTension ?? 0.5,
            friction: 0.92,
            elasticity: 0.12,
            sensitivity: (config.reactivity || 1.2) * 0.8,
            margin: 4,
        };
        this.drawLiquidOrLineRing(asCircular, audioData, minRadius, !config.filled);
    }

    private drawClassicBarsLayer(config: ComponentLayerConfig, audioData: AudioFrame, minRadius: number) {
        if (config.mode === 'circle') {
            this.drawCircularBars(
                {
                    id: config.id,
                    type: 'circular-bars',
                    name: config.name,
                    visible: config.visible,
                    opacity: config.opacity,
                    blendMode: config.blendMode,
                    audioDelayMs: config.audioDelayMs,
                    barStyle: 'round-bars',
                    barCount: config.barCount || 64,
                    barWidth: config.barWidth || 4,
                    minHeight: config.minHeight || 6,
                    maxHeight: config.maxHeight || 140,
                    smoothing: config.smoothing ?? 0.55,
                    frequencyStart: 0,
                    frequencyEnd: 0.85,
                    color: config.color || '#39ff14',
                    colorSecondary: config.colorSecondary,
                    useGradient: Boolean(config.colorSecondary),
                    gradientColors: config.colorSecondary ? [config.color, config.colorSecondary] : undefined,
                    glow: config.glow ?? 1,
                    radius: config.radius || 200,
                    rotationSpeed: config.rotationSpeed || 0,
                    mirror: true,
                    lockAroundLogo: true,
                },
                audioData,
                minRadius
            );
            return;
        }

        this.drawLinearBarsLayer(
            {
                id: config.id,
                type: 'linear-bars',
                name: config.name,
                visible: config.visible,
                opacity: config.opacity,
                blendMode: config.blendMode,
                audioDelayMs: config.audioDelayMs,
                variant: config.mode === 'mirror' ? 'both' : 'up',
                barStyle: 'round-bars',
                barCount: config.barCount || 64,
                barWidth: config.barWidth || 6,
                gap: 3,
                minHeight: config.minHeight || 4,
                maxHeight: config.maxHeight || 180,
                smoothing: config.smoothing ?? 0.55,
                frequencyStart: 0,
                frequencyEnd: 0.9,
                color: config.color || '#00ffff',
                colorSecondary: config.colorSecondary,
                useGradient: Boolean(config.colorSecondary),
                gradientColors: config.colorSecondary ? [config.color, config.colorSecondary] : undefined,
                glow: config.glow ?? 1,
                offsetY: config.offsetY || 0,
                alignment: 'center',
                autoFit: true,
            },
            audioData
        );
    }

    private drawLinearBarsLayer(config: LinearBarLayerConfig, audioData: AudioFrame) {
        const count = Math.max(8, Math.floor(config.barCount || 64));
        let state = this.linearStates.get(config.id);
        if (!state || state.barHeights.length !== count) {
            state = {
                barHeights: new Float32Array(count),
                barVelocities: new Float32Array(count),
            };
            this.linearStates.set(config.id, state);
        }

        const freqs = this.getFrequencyData(audioData.spectrum, count, config.frequencyStart ?? 0, config.frequencyEnd ?? 1);
        const dt = this.clamp(audioData.deltaTime || 1 / 60, 1 / 240, 0.1);
        const maxH = Math.max(4, config.maxHeight || 240);
        const minH = Math.max(0, config.minHeight || 3);

        for (let i = 0; i < count; i++) {
            const target = this.clamp(freqs[i], 0, 2.2) * maxH;
            const curr = state.barHeights[i];
            const s = target > curr ? (config.smoothUp ?? config.smoothing ?? 0.4) : (config.smoothDown ?? config.smoothing ?? 0.5);
            const k = 1 - Math.pow(this.clamp(s, 0.01, 0.98), dt * 60);
            state.barHeights[i] = this.clamp(curr + (target - curr) * k, 0, maxH * 1.4);
        }

        const gap = Math.max(0, config.gap ?? 3);
        const usableWidth = this.width * 0.86;
        const barW = config.autoFit
            ? Math.max(1.5, (usableWidth - gap * (count - 1)) / count)
            : Math.max(1.5, config.barWidth || 8);
        const totalW = count * barW + (count - 1) * gap;

        let startX = (this.width - totalW) * 0.5;
        if (config.alignment === 'left') startX = this.width * 0.07;
        else if (config.alignment === 'right') startX = this.width * 0.93 - totalW;

        const baseY = this.height * 0.5 + (config.offsetY ?? this.height * 0.28);
        const style = config.barStyle || 'bars';
        const opacity = this.clamp(config.opacity ?? 1, 0, 1);

        if (style === 'line' || style === 'liquid') {
            const fillVerts: number[] = [];
            const strokeVerts: number[] = [];
            const strokeW = Math.max(2, config.strokeWidth ?? 3);
            for (let i = 0; i < count; i++) {
                const h = Math.max(minH, state.barHeights[i]);
                const x = startX + i * (barW + gap) + barW * 0.5;
                const yTop = config.variant === 'down' ? baseY : baseY - h;
                const yBot = config.variant === 'down' ? baseY + h : config.variant === 'both' ? baseY + h : baseY;
                const c = this.getGradientColorGeneric(config.color, config.colorSecondary, config.useGradient, config.gradientColors, i / Math.max(1, count - 1));
                if (style === 'liquid') {
                    this.pushColorVertex(fillVerts, x, yTop, c);
                    this.pushColorVertex(fillVerts, x, yBot, [c[0], c[1], c[2], c[3] * 0.2]);
                }
                this.pushColorVertex(strokeVerts, x, yTop - strokeW * 0.5, c);
                this.pushColorVertex(strokeVerts, x, yTop + strokeW * 0.5, c);
            }
            if (fillVerts.length > 0) this.drawColored(this.gl.TRIANGLE_STRIP, fillVerts, config.blendMode, opacity);
            this.drawColored(this.gl.TRIANGLE_STRIP, strokeVerts, config.blendMode, opacity);
            return;
        }

        const verts: number[] = [];
        for (let i = 0; i < count; i++) {
            const h = Math.max(minH, state.barHeights[i]);
            const x0 = startX + i * (barW + gap);
            const x1 = x0 + barW;
            const yTop = config.variant === 'down' ? baseY : baseY - h;
            const yBot = config.variant === 'down' ? baseY + h : config.variant === 'both' ? baseY + h : baseY;
            const c = this.getGradientColorGeneric(config.color, config.colorSecondary, config.useGradient, config.gradientColors, i / Math.max(1, count - 1));

            this.pushColorVertex(verts, x0, yBot, [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, c[3]]);
            this.pushColorVertex(verts, x1, yBot, [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, c[3]]);
            this.pushColorVertex(verts, x0, yTop, c);

            this.pushColorVertex(verts, x0, yTop, c);
            this.pushColorVertex(verts, x1, yBot, [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, c[3]]);
            this.pushColorVertex(verts, x1, yTop, c);
        }
        this.drawColored(this.gl.TRIANGLES, verts, config.blendMode, opacity);
    }

    /**
     * Deterministic 2D / Orbit / 3D-Perspective Particle Field (Pulse ParticlesElement inspired).
     */
    private drawParticleLayer(config: ParticleLayerConfig, audioData: AudioFrame, dt: number) {
        let particles = this.particleStates.get(config.id);
        if (!particles) {
            particles = [];
            this.particleStates.set(config.id, particles);
        }

        const mode = config.mode || ((config.perspectiveDepth || 0) > 0 ? 'tunnel-3d' : 'free');
        const beat = audioData.beat ?? 0;
        const energy = config.reactToBeat !== false ? Math.max(beat, audioData.bass * 1.2) : 0.35;
        const targetCount = Math.max(4, Math.min(800, Math.floor(config.count || 120)));

        // Deterministic spawn rate
        let spawnIdx = particles.length;
        while (particles.length < targetCount) {
            particles.push(this.spawnParticle(config, mode, spawnIdx++));
        }
        while (particles.length > targetCount) {
            particles.pop();
        }

        const c1 = this.parseColor(config.color || '#ffffff', 1);
        const c2 = config.colorSecondary ? this.parseColor(config.colorSecondary, 1) : c1;
        const depthMax = Math.max(200, config.perspectiveDepth || 900);
        const fovRad = ((config.perspectiveFov || 75) * Math.PI) / 180;
        const focal = (Math.min(this.width, this.height) * 0.5) / Math.tan(fovRad * 0.5);
        const sineFreq = config.sideSineWaveFreq ?? 1.8;
        const sineMag = config.sideSineWaveMag ?? (config.drift || 0.5) * 18;
        const speedMul = (config.speed || 1) * (1 + (config.reactToBeat !== false ? energy * 1.85 : 0)) * (dt * 60);

        const pointVerts: number[] = [];
        const cx = this.width * 0.5;
        const cy = this.height * 0.5;

        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.life += dt * 60;

            if (mode === 'tunnel-3d') {
                p.z -= p.vz * speedMul * 5.5;
                if (p.z <= 12 || p.life >= p.maxLife) {
                    Object.assign(p, this.spawnParticle(config, mode, i + Math.floor(this.time * 60)));
                    p.z = depthMax;
                }
                const proj = focal / Math.max(12, p.z);
                const waveX = Math.sin(this.time * sineFreq + p.seed * 6.28) * sineMag;
                const waveY = Math.cos(this.time * sineFreq * 0.85 + p.seed * 6.28) * sineMag * 0.6;
                const sx = cx + (p.x + waveX) * proj;
                const sy = cy + (p.y + waveY) * proj;

                if (sx < -60 || sx > this.width + 60 || sy < -60 || sy > this.height + 60) {
                    Object.assign(p, this.spawnParticle(config, mode, i + Math.floor(this.time * 31)));
                    p.z = depthMax;
                    continue;
                }

                const depthFade = this.clamp(1 - p.z / depthMax, 0.08, 1);
                const nearFade = this.clamp((p.z - 12) / 90, 0, 1);
                const alpha = p.alpha * depthFade * nearFade * this.clamp(config.opacity ?? 1, 0, 1);
                const pSize = this.clamp(p.size * proj * 1.8 + (config.blur || 0) * 0.4, 1.5, 42);
                const col = this.lerpColor(c1, c2, p.colorMix);
                this.pushPointVertex(pointVerts, sx, sy, pSize, [col[0], col[1], col[2], alpha]);
            } else if (mode === 'orbit') {
                const drift = (config.drift || 0.5) * 4;
                const radialWave = Math.sin(this.time * 1.6 + p.seed * 12) * drift;
                const dynR = Math.max(4, p.radius + radialWave + audioData.bass * 14);
                p.angle += p.angularVelocity * (1 + energy * 1.3) * (dt * 60);
                const sx = cx + Math.cos(p.angle) * dynR;
                const sy = cy + Math.sin(p.angle) * dynR;
                const col = this.lerpColor(c1, c2, p.colorMix);
                const alpha = p.alpha * this.clamp(config.opacity ?? 1, 0, 1);
                this.pushPointVertex(pointVerts, sx, sy, p.size * 2.4, [col[0], col[1], col[2], alpha]);
            } else {
                const lifePct = p.life / p.maxLife;
                if (lifePct >= 1 || p.x < -60 || p.x > this.width + 60 || p.y < -60 || p.y > this.height + 60) {
                    Object.assign(p, this.spawnParticle(config, mode, i + Math.floor(this.time * 47)));
                    continue;
                }
                const lateral = Math.sin(this.time * sineFreq + p.seed * 10) * (config.drift || 0.4) * 0.8;
                p.x += (p.vx + lateral) * speedMul;
                p.y += p.vy * speedMul;
                const fade = Math.sin(Math.min(1, lifePct) * Math.PI);
                const alpha = p.alpha * fade * this.clamp(config.opacity ?? 1, 0, 1);
                const col = this.lerpColor(c1, c2, p.colorMix);
                this.pushPointVertex(pointVerts, p.x, p.y, p.size * 2.3 + (config.blur || 0) * 0.3, [col[0], col[1], col[2], alpha]);
            }
        }

        this.drawPoints(pointVerts, config.blendMode, 1);
    }

    private pseudoRand(seed: number): number {
        const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
        return x - Math.floor(x);
    }

    private spawnParticle(config: ParticleLayerConfig, mode: 'free' | 'orbit' | 'tunnel-3d', seedIdx: number): Particle {
        const r1 = this.pseudoRand(seedIdx * 1.13 + 0.1);
        const r2 = this.pseudoRand(seedIdx * 2.71 + 0.3);
        const r3 = this.pseudoRand(seedIdx * 3.97 + 0.7);
        const r4 = this.pseudoRand(seedIdx * 5.31 + 1.1);

        if (mode === 'tunnel-3d') {
            const depthMax = Math.max(200, config.perspectiveDepth || 900);
            const spread = Math.max(this.width, this.height) * 0.75;
            const angle = r1 * Math.PI * 2;
            const rad = (0.12 + r2 * 0.88) * spread;
            return {
                x: Math.cos(angle) * rad,
                y: Math.sin(angle) * rad,
                z: 30 + r3 * depthMax,
                vx: 0,
                vy: 0,
                vz: 0.7 + r4 * 1.1,
                size: (config.size || 2.5) * (0.65 + r2 * 0.9),
                life: 0,
                maxLife: 240 + r3 * 180,
                alpha: 0.55 + r4 * 0.45,
                seed: r1,
                colorMix: r3,
                mode: 'tunnel-3d',
                angle,
                radius: rad,
                angularVelocity: 0,
            };
        }

        if (mode === 'orbit') {
            const baseRadius = config.orbitRadius ?? 190;
            const spread = config.orbitSpread ?? 45;
            const angle = r1 * Math.PI * 2;
            const direction = (config.orbitDirection || 'cw') === 'cw' ? 1 : -1;
            const angularVelocity = (config.orbitSpeed ?? 0.025) * (0.55 + r2) * direction;
            const radius = Math.max(8, baseRadius + (r3 - 0.5) * spread * 2);
            return {
                x: this.width * 0.5 + Math.cos(angle) * radius,
                y: this.height * 0.5 + Math.sin(angle) * radius,
                z: 0,
                vx: 0,
                vy: 0,
                vz: 0,
                size: (config.size || 2.2) * (0.6 + r4 * 0.8),
                life: 0,
                maxLife: 360,
                alpha: 0.45 + r2 * 0.5,
                seed: r1,
                colorMix: r3,
                mode: 'orbit',
                angle,
                radius,
                angularVelocity,
            };
        }

        const cx = this.width * 0.5;
        const cy = this.height * 0.5;
        if (config.radialOutward) {
            const angle = r1 * Math.PI * 2;
            const startR = 60 + r2 * 80;
            const vel = 0.7 + r3 * 1.4;
            return {
                x: cx + Math.cos(angle) * startR,
                y: cy + Math.sin(angle) * startR,
                z: 0,
                vx: Math.cos(angle) * vel,
                vy: Math.sin(angle) * vel,
                vz: 0,
                size: (config.size || 2.2) * (0.6 + r4 * 0.85),
                life: r2 * 40,
                maxLife: 110 + r3 * 110,
                alpha: 0.55 + r4 * 0.45,
                seed: r1,
                colorMix: r3,
                mode: 'free',
                angle,
                radius: startR,
                angularVelocity: 0,
            };
        }

        const dirRad = ((config.spawnDirectionDeg ?? -90) * Math.PI) / 180 + (r3 - 0.5) * 0.7;
        const vel = 0.6 + r4 * 1.2;
        return {
            x: r1 * this.width,
            y: r2 * this.height,
            z: 0,
            vx: Math.cos(dirRad) * vel,
            vy: Math.sin(dirRad) * vel,
            vz: 0,
            size: (config.size || 2.2) * (0.55 + r3 * 0.9),
            life: r4 * 50,
            maxLife: 130 + r2 * 120,
            alpha: 0.5 + r3 * 0.45,
            seed: r1,
            colorMix: r2,
            mode: 'free',
            angle: 0,
            radius: 0,
            angularVelocity: 0,
        };
    }

    private drawDiscLayer(config: DiscLayerConfig, audioData: AudioFrame) {
        // Skip black fallback disc if Center Logo is visible so it never creates an unwanted dark ring behind the logo
        if (this.logoLayer.config.visible && this.logoTexture && config.id === 'disc-center') {
            return;
        }

        const pulse = Math.pow(audioData.bass, 1.8) * (config.scalePulse || 0) * 0.32;
        const radius = Math.max(4, (config.radius || 90) * (1 + pulse));
        const opacity = this.clamp(config.opacity ?? 1, 0, 1);
        if (opacity <= 0) return;

        const cx = this.width * 0.5;
        const cy = this.height * 0.5;
        const color = this.parseColor(config.color || '#0a0e17', opacity);
        const border = this.parseColor(config.borderColor || '#00f2fe', opacity);

        // Draw smooth polygon disc so it scales cleanly above WebGL gl_PointSize hardware limits (often capped at 64-255px on Windows ANGLE!)
        this.drawSmoothCircle(cx, cy, radius, color, config.borderWidth || 0, border, config.blendMode);
    }

    private drawLogo(audioData: AudioFrame) {
        const cfg = this.logoLayer.config;
        if (!cfg.visible) return;
        if (!this.logoTexture || !this.logoImage) return;

        const opacity = this.clamp(cfg.opacity ?? 1, 0, 1);
        if (opacity <= 0) return;

        const bass = audioData.bass;
        const pulseEnabled = cfg.pulseEnabled !== false;
        const pulseAmount = pulseEnabled ? Math.pow(bass, 1.75) * (cfg.pulse ?? 0.25) * 0.28 : 0;
        const baseSize = Math.min(this.width, this.height) * 0.28 * (cfg.size || 0.65);
        const finalSize = Math.max(8, baseSize * (1 + pulseAmount));
        const half = finalSize * 0.5;
        const centerX = this.width * 0.5;
        const centerY = this.height * 0.5;

        const isCircular = cfg.circularMask !== false;
        const borderW = cfg.borderWidth ?? 0;
        const borderCol = this.parseColor(cfg.borderColor || '#00f2fe', opacity);

        if (isCircular && ((cfg.glow || 0) > 0.05 || borderW > 0.2)) {
            if ((cfg.glow || 0) > 0.05) {
                const haloR = half + borderW + (cfg.glow || 1) * 14;
                this.drawSmoothRing(centerX, centerY, half * 0.96, haloR, [borderCol[0], borderCol[1], borderCol[2], opacity * 0.24], [borderCol[0], borderCol[1], borderCol[2], 0], 'add');
            }
            if (borderW > 0.2) {
                this.drawSmoothCircle(centerX, centerY, half + borderW, [0.03, 0.04, 0.06, opacity * 0.92], borderW, borderCol, 'normal');
            }
        }

        const band = cfg.reactiveRotationBand || 'mid';
        const bandEnergy = band === 'bass' ? audioData.bass : band === 'treble' ? audioData.treble : audioData.mid;
        if (cfg.reactiveRotationEnabled) {
            const maxDeg = cfg.reactiveRotationMaxDeg ?? 10;
            const speed = cfg.reactiveRotationSpeed ?? 2;
            const maxRad = (Math.PI / 180) * maxDeg;
            const target = Math.sin(this.time * speed) * maxRad * Math.min(1, bandEnergy * 1.4);
            this.logoReactiveRotation += (target - this.logoReactiveRotation) * 0.2;
        } else {
            this.logoReactiveRotation *= 0.85;
        }

        const cos = Math.cos(this.logoReactiveRotation);
        const sin = Math.sin(this.logoReactiveRotation);
        const rotate = (x: number, y: number) => ({
            x: centerX + (x * cos - y * sin),
            y: centerY + (x * sin + y * cos),
        });
        const p1 = rotate(-half, -half);
        const p2 = rotate(half, -half);
        const p3 = rotate(-half, half);
        const p4 = rotate(half, half);
        const verts = [
            p1.x, p1.y, 0, 0,
            p2.x, p2.y, 1, 0,
            p3.x, p3.y, 0, 1,
            p3.x, p3.y, 0, 1,
            p2.x, p2.y, 1, 0,
            p4.x, p4.y, 1, 1,
        ];
        const fitMode = (cfg.objectFit || 'cover') === 'cover' ? 1 : 2;
        const imageAspect = this.logoImage.width > 0 && this.logoImage.height > 0
            ? this.logoImage.width / this.logoImage.height
            : 1;
        this.drawTexturedTriangles(
            this.logoTexture,
            verts,
            cfg.blendMode,
            [1, 1, 1, opacity],
            isCircular ? 1 : 0,
            fitMode,
            imageAspect,
            0
        );
    }

    private drawSmoothCircle(
        cx: number,
        cy: number,
        radius: number,
        fillColor: [number, number, number, number],
        borderWidth: number,
        borderColor: [number, number, number, number],
        blendMode: BlendMode
    ) {
        const segs = 96;
        const innerR = Math.max(0, radius - Math.max(0, borderWidth));
        const fillVerts: number[] = [];

        if (innerR > 0.5) {
            for (let i = 0; i < segs; i++) {
                const a0 = (i / segs) * Math.PI * 2;
                const a1 = ((i + 1) / segs) * Math.PI * 2;
                this.pushColorVertex(fillVerts, cx, cy, fillColor);
                this.pushColorVertex(fillVerts, cx + Math.cos(a0) * innerR, cy + Math.sin(a0) * innerR, fillColor);
                this.pushColorVertex(fillVerts, cx + Math.cos(a1) * innerR, cy + Math.sin(a1) * innerR, fillColor);
            }
            this.drawColored(this.gl.TRIANGLES, fillVerts, blendMode, 1);
        }

        if (borderWidth > 0.2) {
            this.drawSmoothRing(cx, cy, innerR, radius, borderColor, borderColor, blendMode);
        }
    }

    private drawSmoothRing(
        cx: number,
        cy: number,
        innerR: number,
        outerR: number,
        innerCol: [number, number, number, number],
        outerCol: [number, number, number, number],
        blendMode: BlendMode
    ) {
        const segs = 96;
        const verts: number[] = [];
        for (let i = 0; i <= segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            const c = Math.cos(a);
            const s = Math.sin(a);
            this.pushColorVertex(verts, cx + c * outerR, cy + s * outerR, outerCol);
            this.pushColorVertex(verts, cx + c * innerR, cy + s * innerR, innerCol);
        }
        this.drawColored(this.gl.TRIANGLE_STRIP, verts, blendMode, 1);
    }

    private getLogoRadius(audioData: AudioFrame): number {
        const cfg = this.logoLayer.config;
        if (!cfg.visible || !this.logoTexture) return 0;
        const pulseEnabled = cfg.pulseEnabled !== false;
        const pulseAmount = pulseEnabled ? Math.pow(audioData.bass, 1.75) * (cfg.pulse ?? 0.25) * 0.28 : 0;
        const baseSize = Math.min(this.width, this.height) * 0.28 * (cfg.size || 0.65);
        const finalSize = baseSize * (1 + pulseAmount);
        return finalSize * 0.5 + (cfg.borderWidth || 0);
    }

    private getCircularState(id: string, count: number): CircularLayerState {
        const existing = this.circularStates.get(id);
        if (existing && existing.barHeights.length === count) return existing;
        const state: CircularLayerState = {
            barHeights: new Float32Array(count),
            barVelocities: new Float32Array(count),
            springs: Array.from({ length: count }, () => ({ height: 0, velocity: 0 })),
            rotationOffset: 0,
            prevBass: 0,
            lobePhase: 0,
            lobeEnergy: 0,
            lobeCount: 2,
            lobeTime: 0,
        };
        this.circularStates.set(id, state);
        return state;
    }

    private getFrequencyData(spectrum: Uint8Array, count: number, start: number, end: number): Float32Array {
        if (this.audioEngine) {
            return this.audioEngine.computeFrequencyData(spectrum, count, start, end);
        }
        const result = new Float32Array(count);
        if (!spectrum || spectrum.length === 0) return result;
        for (let i = 0; i < count; i++) {
            const idx = Math.floor((i / Math.max(1, count - 1)) * (spectrum.length - 1));
            result[i] = (spectrum[idx] || 0) / 255;
        }
        return result;
    }

    private mirrorArray(data: Float32Array): Float32Array {
        const out = new Float32Array(data.length);
        const half = Math.floor(data.length / 2);
        for (let i = 0; i < half; i++) {
            out[i] = data[i];
            out[data.length - 1 - i] = data[i];
        }
        if (data.length % 2 === 1) {
            out[half] = data[half];
        }
        return out;
    }

    private sampleWrapped(data: Float32Array, index: number): number {
        const len = data.length;
        if (len === 0) return 0;
        let i0 = Math.floor(index);
        const frac = index - i0;
        i0 = ((i0 % len) + len) % len;
        const i1 = (i0 + 1) % len;
        return data[i0] + (data[i1] - data[i0]) * frac;
    }

    private softLimitRadius(value: number, limit: number, softness: number): number {
        if (value <= limit) return value;
        const safeSoft = Math.max(1, softness);
        const over = value - limit;
        return limit + safeSoft * (1 - Math.exp(-over / safeSoft));
    }

    private drawColored(mode: number, vertices: number[], blendMode: BlendMode, layerOpacity: number) {
        if (vertices.length === 0) return;
        const gl = this.gl;
        gl.useProgram(this.colorProgram.program);
        this.applyBlendMode(blendMode);
        this.disableAllAttribArrays();

        const data = new Float32Array(vertices);
        if (layerOpacity < 0.999) {
            for (let i = 5; i < data.length; i += 6) {
                data[i] *= layerOpacity;
            }
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);

        gl.enableVertexAttribArray(this.colorProgram.aPosition);
        gl.vertexAttribPointer(this.colorProgram.aPosition, 2, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(this.colorProgram.aColor);
        gl.vertexAttribPointer(this.colorProgram.aColor, 4, gl.FLOAT, false, 24, 8);
        gl.uniform2f(this.colorProgram.uResolution, this.width, this.height);
        gl.drawArrays(mode, 0, data.length / 6);
    }

    private drawPoints(vertices: number[], blendMode: BlendMode, layerOpacity: number) {
        if (vertices.length === 0) return;
        const gl = this.gl;
        gl.useProgram(this.pointProgram.program);
        this.applyBlendMode(blendMode);
        this.disableAllAttribArrays();

        const data = new Float32Array(vertices);
        if (layerOpacity < 0.999) {
            for (let i = 6; i < data.length; i += 7) {
                data[i] *= layerOpacity;
            }
        }

        gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(this.pointProgram.aPosition);
        gl.vertexAttribPointer(this.pointProgram.aPosition, 2, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(this.pointProgram.aSize);
        gl.vertexAttribPointer(this.pointProgram.aSize, 1, gl.FLOAT, false, 28, 8);
        gl.enableVertexAttribArray(this.pointProgram.aColor);
        gl.vertexAttribPointer(this.pointProgram.aColor, 4, gl.FLOAT, false, 28, 12);
        gl.uniform2f(this.pointProgram.uResolution, this.width, this.height);
        gl.drawArrays(gl.POINTS, 0, data.length / 7);
    }

    private drawTexturedTriangles(
        texture: WebGLTexture,
        vertices: number[],
        blendMode: BlendMode,
        tint: [number, number, number, number],
        circleMask: 0 | 1,
        fitMode: 0 | 1 | 2,
        imageAspect: number,
        vignette: number
    ) {
        if (vertices.length === 0) return;
        const gl = this.gl;
        gl.useProgram(this.textureProgram.program);
        this.applyBlendMode(blendMode);
        this.disableAllAttribArrays();

        gl.bindBuffer(gl.ARRAY_BUFFER, this.textureBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(this.textureProgram.aPosition);
        gl.vertexAttribPointer(this.textureProgram.aPosition, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(this.textureProgram.aUv);
        gl.vertexAttribPointer(this.textureProgram.aUv, 2, gl.FLOAT, false, 16, 8);

        gl.uniform2f(this.textureProgram.uResolution, this.width, this.height);
        gl.uniform4f(this.textureProgram.uTint, tint[0], tint[1], tint[2], tint[3]);
        gl.uniform1f(this.textureProgram.uCircleMask, circleMask);
        gl.uniform1f(this.textureProgram.uFitMode, fitMode);
        gl.uniform1f(this.textureProgram.uImageAspect, Math.max(0.01, imageAspect));
        gl.uniform1f(this.textureProgram.uVignette, vignette);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(this.textureProgram.uTexture, 0);
        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    }

    private applyBlendMode(mode: BlendMode) {
        const gl = this.gl;
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        if (mode === 'add') {
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
            return;
        }
        if (mode === 'screen') {
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
            return;
        }
        // Standard alpha blend preserving destination alpha in offscreen FBOs
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    private disableAllAttribArrays() {
        const gl = this.gl;
        const maxAttribs = gl.getParameter(gl.MAX_VERTEX_ATTRIBS) as number;
        for (let i = 0; i < maxAttribs; i++) {
            gl.disableVertexAttribArray(i);
        }
    }

    private getGradientColorGeneric(
        primary: string,
        secondary: string | undefined,
        useGradient: boolean | undefined,
        gradientColors: string[] | undefined,
        t: number
    ): [number, number, number, number] {
        if (useGradient && gradientColors && gradientColors.length >= 2) {
            const stops = gradientColors.map((c) => this.parseColor(c, 1));
            const seg = 1 / Math.max(1, stops.length - 1);
            const idx = Math.min(stops.length - 2, Math.floor(t / seg));
            const localT = this.clamp((t - idx * seg) / seg, 0, 1);
            return this.lerpColor(stops[idx], stops[idx + 1], localT);
        }
        if (secondary) {
            return this.lerpColor(this.parseColor(primary || '#ffffff', 1), this.parseColor(secondary, 1), t);
        }
        return this.parseColor(primary || '#ffffff', 1);
    }

    private getLayerGradientColor(layer: CircularBarLayerConfig, t: number): [number, number, number, number] {
        return this.getGradientColorGeneric(layer.color, layer.colorSecondary, layer.useGradient, layer.gradientColors, t);
    }

    private getLiquidCyclicColor(
        config: CircularBarLayerConfig,
        angle01: number,
        audioData: AudioFrame,
        rotationOffset: number
    ): [number, number, number, number] {
        const glow = this.clamp(config.glow || 0, 0, 3);
        const intensity = this.clamp(0.75 + audioData.bass * 0.28 + audioData.volume * 0.18 + glow * 0.04, 0.55, 1.35);

        if (config.useGradient && config.gradientColors && config.gradientColors.length >= 2) {
            const stops = config.gradientColors.map((c) => this.parseColor(c, 1));
            const count = stops.length;
            const phase = (((angle01 + rotationOffset * 0.02) % 1) + 1) % 1;
            const cursor = phase * count;
            const idx = Math.floor(cursor) % count;
            const next = (idx + 1) % count;
            const localT = cursor - Math.floor(cursor);
            const c = this.lerpColor(stops[idx], stops[next], localT);
            return [
                this.clamp(c[0] * intensity, 0, 1),
                this.clamp(c[1] * intensity, 0, 1),
                this.clamp(c[2] * intensity, 0, 1),
                c[3],
            ];
        }

        if (config.colorSecondary) {
            const waveT = 0.5 + 0.5 * Math.sin(angle01 * Math.PI * 2);
            const c = this.lerpColor(this.parseColor(config.color || '#00f2fe', 1), this.parseColor(config.colorSecondary, 1), waveT);
            return [this.clamp(c[0] * intensity, 0, 1), this.clamp(c[1] * intensity, 0, 1), this.clamp(c[2] * intensity, 0, 1), c[3]];
        }

        const base = this.parseColor(config.color || '#00f2fe', 1);
        return [
            this.clamp(base[0] * intensity, 0, 1),
            this.clamp(base[1] * intensity, 0, 1),
            this.clamp(base[2] * intensity, 0, 1),
            base[3],
        ];
    }

    private pushColorVertex(out: number[], x: number, y: number, color: [number, number, number, number]) {
        out.push(x, y, color[0], color[1], color[2], color[3]);
    }

    private pushPointVertex(out: number[], x: number, y: number, size: number, color: [number, number, number, number]) {
        const dprScale = this.pixelWidth / Math.max(1, this.width);
        out.push(x, y, size * dprScale, color[0], color[1], color[2], color[3]);
    }

    private parseColor(input: string, alpha = 1): [number, number, number, number] {
        const safe = (input || '').trim();
        if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(safe)) {
            let hex = safe.slice(1);
            if (hex.length === 3) {
                hex = hex.split('').map((c) => c + c).join('');
            }
            if (hex.length === 6) {
                const r = parseInt(hex.slice(0, 2), 16) / 255;
                const g = parseInt(hex.slice(2, 4), 16) / 255;
                const b = parseInt(hex.slice(4, 6), 16) / 255;
                return [r, g, b, Math.max(0, alpha)];
            }
            if (hex.length === 8) {
                const r = parseInt(hex.slice(0, 2), 16) / 255;
                const g = parseInt(hex.slice(2, 4), 16) / 255;
                const b = parseInt(hex.slice(4, 6), 16) / 255;
                const a = parseInt(hex.slice(6, 8), 16) / 255;
                return [r, g, b, Math.max(0, alpha * a)];
            }
        }
        return [1, 1, 1, Math.max(0, alpha)];
    }

    private lerpColor(
        a: [number, number, number, number],
        b: [number, number, number, number],
        t: number
    ): [number, number, number, number] {
        const x = this.clamp(t, 0, 1);
        return [
            a[0] + (b[0] - a[0]) * x,
            a[1] + (b[1] - a[1]) * x,
            a[2] + (b[2] - a[2]) * x,
            a[3] + (b[3] - a[3]) * x,
        ];
    }

    private clamp(value: number, min: number, max: number): number {
        return Math.max(min, Math.min(max, value));
    }

    private uploadTexture(image: HTMLImageElement | HTMLVideoElement, reuse: WebGLTexture | null): WebGLTexture {
        const tex = reuse || this.mustCreateTexture();
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        return tex;
    }

    private createFullscreenQuadBuffer(): WebGLBuffer {
        const buf = this.mustCreateBuffer();
        const verts = new Float32Array([
            -1, -1, 0, 0,
             1, -1, 1, 0,
            -1,  1, 0, 1,
            -1,  1, 0, 1,
             1, -1, 1, 0,
             1,  1, 1, 1,
        ]);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buf);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, verts, this.gl.STATIC_DRAW);
        return buf;
    }

    private createColorProgram(): ColorProgramInfo {
        const vertex = `
attribute vec2 aPosition;
attribute vec4 aColor;
uniform vec2 uResolution;
varying vec4 vColor;
void main() {
    vec2 zeroToOne = aPosition / uResolution;
    vec2 clip = zeroToOne * 2.0 - 1.0;
    gl_Position = vec4(clip * vec2(1.0, -1.0), 0.0, 1.0);
    vColor = aColor;
}`;
        const fragment = `
precision mediump float;
varying vec4 vColor;
void main() {
    gl_FragColor = vColor;
}`;
        const program = this.createProgram(vertex, fragment);
        return {
            program,
            aPosition: this.mustGetAttrib(program, 'aPosition'),
            aColor: this.mustGetAttrib(program, 'aColor'),
            uResolution: this.mustGetUniform(program, 'uResolution'),
        };
    }

    private createPointProgram(): PointProgramInfo {
        const vertex = `
attribute vec2 aPosition;
attribute float aSize;
attribute vec4 aColor;
uniform vec2 uResolution;
varying vec4 vColor;
void main() {
    vec2 zeroToOne = aPosition / uResolution;
    vec2 clip = zeroToOne * 2.0 - 1.0;
    gl_Position = vec4(clip * vec2(1.0, -1.0), 0.0, 1.0);
    gl_PointSize = aSize;
    vColor = aColor;
}`;
        const fragment = `
precision mediump float;
varying vec4 vColor;
void main() {
    vec2 coord = gl_PointCoord * 2.0 - 1.0;
    float d = dot(coord, coord);
    if (d > 1.0) discard;
    float core = exp(-d * 2.8);
    float edge = smoothstep(1.0, 0.15, d);
    gl_FragColor = vec4(vColor.rgb * (0.85 + 0.35 * core), vColor.a * edge);
}`;
        const program = this.createProgram(vertex, fragment);
        return {
            program,
            aPosition: this.mustGetAttrib(program, 'aPosition'),
            aSize: this.mustGetAttrib(program, 'aSize'),
            aColor: this.mustGetAttrib(program, 'aColor'),
            uResolution: this.mustGetUniform(program, 'uResolution'),
        };
    }

    private createTextureProgram(): TextureProgramInfo {
        const vertex = `
attribute vec2 aPosition;
attribute vec2 aUv;
uniform vec2 uResolution;
varying vec2 vUv;
void main() {
    vec2 zeroToOne = aPosition / uResolution;
    vec2 clip = zeroToOne * 2.0 - 1.0;
    gl_Position = vec4(clip * vec2(1.0, -1.0), 0.0, 1.0);
    vUv = aUv;
}`;
        const fragment = `
precision mediump float;
uniform sampler2D uTexture;
uniform vec4 uTint;
uniform float uCircleMask;
uniform float uFitMode;
uniform float uImageAspect;
uniform float uVignette;
varying vec2 vUv;
void main() {
    vec2 uv = vUv;
    vec4 col;

    if (uFitMode < 0.5) {
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            col = vec4(0.0);
        } else {
            col = texture2D(uTexture, uv);
        }
    } else if (uFitMode < 1.5) {
        if (uImageAspect > 1.0) {
            float span = 1.0 / uImageAspect;
            uv.x = (uv.x - 0.5) * span + 0.5;
        } else {
            float span = uImageAspect;
            uv.y = (uv.y - 0.5) * span + 0.5;
        }
        col = texture2D(uTexture, clamp(uv, 0.0, 1.0));
    } else {
        bool outside = false;
        if (uImageAspect > 1.0) {
            float used = 1.0 / uImageAspect;
            float yMin = 0.5 - used * 0.5;
            float yMax = 0.5 + used * 0.5;
            if (uv.y < yMin || uv.y > yMax) outside = true;
            else uv.y = (uv.y - yMin) / used;
        } else {
            float used = uImageAspect;
            float xMin = 0.5 - used * 0.5;
            float xMax = 0.5 + used * 0.5;
            if (uv.x < xMin || uv.x > xMax) outside = true;
            else uv.x = (uv.x - xMin) / used;
        }
        col = outside ? vec4(0.0) : texture2D(uTexture, uv);
    }

    if (uVignette > 0.001) {
        vec2 centered = vUv - vec2(0.5);
        float dist = length(centered) * 1.42;
        float vig = 1.0 - smoothstep(0.35, 1.08, dist) * uVignette;
        col.rgb *= vig;
    }

    if (uCircleMask > 0.5) {
        vec2 d = vUv - vec2(0.5, 0.5);
        float dist = length(d);
        float mask = 1.0 - smoothstep(0.482, 0.5, dist);
        col.a *= mask;
    }

    gl_FragColor = vec4(col.rgb * uTint.rgb, clamp(col.a * uTint.a, 0.0, 1.0));
}`;
        const program = this.createProgram(vertex, fragment);
        return {
            program,
            aPosition: this.mustGetAttrib(program, 'aPosition'),
            aUv: this.mustGetAttrib(program, 'aUv'),
            uResolution: this.mustGetUniform(program, 'uResolution'),
            uTexture: this.mustGetUniform(program, 'uTexture'),
            uTint: this.mustGetUniform(program, 'uTint'),
            uCircleMask: this.mustGetUniform(program, 'uCircleMask'),
            uFitMode: this.mustGetUniform(program, 'uFitMode'),
            uImageAspect: this.mustGetUniform(program, 'uImageAspect'),
            uVignette: this.mustGetUniform(program, 'uVignette'),
        };
    }

    /**
     * 9-tap Separable Gaussian Blur Shader for Multi-FBO Bloom Stack.
     */
    private createBlurProgram(): BlurProgramInfo {
        const vertex = `
attribute vec2 aClipPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
    gl_Position = vec4(aClipPos, 0.0, 1.0);
    vUv = aUv;
}`;
        const fragment = `
precision mediump float;
uniform sampler2D uTexture;
uniform vec2 uTexelStep;
varying vec2 vUv;
void main() {
    vec4 sum = texture2D(uTexture, vUv) * 0.227027;
    sum += texture2D(uTexture, vUv + uTexelStep * 1.384615) * 0.316216;
    sum += texture2D(uTexture, vUv - uTexelStep * 1.384615) * 0.316216;
    sum += texture2D(uTexture, vUv + uTexelStep * 3.230769) * 0.070270;
    sum += texture2D(uTexture, vUv - uTexelStep * 3.230769) * 0.070270;
    gl_FragColor = sum;
}`;
        const program = this.createProgram(vertex, fragment);
        return {
            program,
            aClipPos: this.mustGetAttrib(program, 'aClipPos'),
            aUv: this.mustGetAttrib(program, 'aUv'),
            uTexture: this.mustGetUniform(program, 'uTexture'),
            uTexelStep: this.mustGetUniform(program, 'uTexelStep'),
        };
    }

    /**
     * Post-FX + FXAA Shader:
     * - Mirror modes (Horizontal, Vertical, Quad)
     * - Radial Zoom Motion Blur
     * - Chromatic Aberration (RGB Split)
     * - Sub-pixel FXAA Anti-Aliasing
     */
    private createPostFxProgram(): PostFxProgramInfo {
        const vertex = `
attribute vec2 aClipPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
    gl_Position = vec4(aClipPos, 0.0, 1.0);
    vUv = aUv;
}`;
        const fragment = `
precision mediump float;
uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform float uMotionBlur;
uniform float uRgbSplit;
uniform float uMirrorMode;
uniform float uMirrorFlip;
uniform float uFxaa;
varying vec2 vUv;

vec2 applyMirror(vec2 uv) {
    vec2 m = uv;
    if (uMirrorMode > 0.5 && uMirrorMode < 1.5) {
        m.x = uMirrorFlip > 0.5 ? max(uv.x, 1.0 - uv.x) : min(uv.x, 1.0 - uv.x);
    } else if (uMirrorMode > 1.5 && uMirrorMode < 2.5) {
        m.y = uMirrorFlip > 0.5 ? max(uv.y, 1.0 - uv.y) : min(uv.y, 1.0 - uv.y);
    } else if (uMirrorMode > 2.5) {
        m.x = uMirrorFlip > 0.5 ? max(uv.x, 1.0 - uv.x) : min(uv.x, 1.0 - uv.x);
        m.y = uMirrorFlip > 0.5 ? max(uv.y, 1.0 - uv.y) : min(uv.y, 1.0 - uv.y);
    }
    return clamp(m, 0.0, 1.0);
}

vec3 sampleFXAA(vec2 uv) {
    if (uFxaa < 0.5) {
        return texture2D(uTexture, uv).rgb;
    }
    vec2 invRes = 1.0 / max(uResolution, vec2(1.0));
    vec3 rgbNW = texture2D(uTexture, clamp(uv + vec2(-1.0, -1.0) * invRes, 0.0, 1.0)).rgb;
    vec3 rgbNE = texture2D(uTexture, clamp(uv + vec2( 1.0, -1.0) * invRes, 0.0, 1.0)).rgb;
    vec3 rgbSW = texture2D(uTexture, clamp(uv + vec2(-1.0,  1.0) * invRes, 0.0, 1.0)).rgb;
    vec3 rgbSE = texture2D(uTexture, clamp(uv + vec2( 1.0,  1.0) * invRes, 0.0, 1.0)).rgb;
    vec3 rgbM  = texture2D(uTexture, uv).rgb;

    vec3 lumaW = vec3(0.299, 0.587, 0.114);
    float lumaNW = dot(rgbNW, lumaW);
    float lumaNE = dot(rgbNE, lumaW);
    float lumaSW = dot(rgbSW, lumaW);
    float lumaSE = dot(rgbSE, lumaW);
    float lumaM  = dot(rgbM,  lumaW);

    float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
    float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
    float range = lumaMax - lumaMin;
    if (range < max(0.0312, lumaMax * 0.125)) {
        return rgbM;
    }

    vec2 dir;
    dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
    dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

    float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * 0.25), 0.0078125);
    float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
    dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * invRes;

    vec3 rgbA = 0.5 * (
        texture2D(uTexture, clamp(uv + dir * (1.0 / 3.0 - 0.5), 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(uv + dir * (2.0 / 3.0 - 0.5), 0.0, 1.0)).rgb
    );
    vec3 rgbB = rgbA * 0.5 + 0.25 * (
        texture2D(uTexture, clamp(uv + dir * -0.5, 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(uv + dir *  0.5, 0.0, 1.0)).rgb
    );
    float lumaB = dot(rgbB, lumaW);
    if (lumaB < lumaMin || lumaB > lumaMax) {
        return rgbA;
    }
    return rgbB;
}

vec3 sampleScene(vec2 rawUv) {
    vec2 uv = applyMirror(rawUv);
    if (uRgbSplit > 0.001) {
        vec2 toCenter = uv - vec2(0.5);
        vec2 shift = toCenter * (uRgbSplit * 0.022);
        float r = sampleFXAA(clamp(uv + shift, 0.0, 1.0)).r;
        float g = sampleFXAA(uv).g;
        float b = sampleFXAA(clamp(uv - shift, 0.0, 1.0)).b;
        return vec3(r, g, b);
    }
    return sampleFXAA(uv);
}

void main() {
    vec2 uv = vUv;
    if (uMotionBlur > 0.002) {
        vec2 dir = vec2(0.5) - uv;
        vec3 acc = vec3(0.0);
        float totalW = 0.0;
        for (int i = 0; i < 6; i++) {
            float t = float(i) / 5.0;
            float w = 1.0 - t * 0.65;
            vec2 sampleUv = clamp(uv + dir * (t * uMotionBlur * 0.085), 0.0, 1.0);
            acc += sampleScene(sampleUv) * w;
            totalW += w;
        }
        gl_FragColor = vec4(acc / totalW, 1.0);
        return;
    }

    gl_FragColor = vec4(sampleScene(uv), 1.0);
}`;
        const program = this.createProgram(vertex, fragment);
        return {
            program,
            aClipPos: this.mustGetAttrib(program, 'aClipPos'),
            aUv: this.mustGetAttrib(program, 'aUv'),
            uTexture: this.mustGetUniform(program, 'uTexture'),
            uResolution: this.mustGetUniform(program, 'uResolution'),
            uMotionBlur: this.mustGetUniform(program, 'uMotionBlur'),
            uRgbSplit: this.mustGetUniform(program, 'uRgbSplit'),
            uMirrorMode: this.mustGetUniform(program, 'uMirrorMode'),
            uMirrorFlip: this.mustGetUniform(program, 'uMirrorFlip'),
            uFxaa: this.mustGetUniform(program, 'uFxaa'),
        };
    }

    private createProgram(vertexSource: string, fragmentSource: string): WebGLProgram {
        const gl = this.gl;
        const vs = this.mustCreateShader(gl.VERTEX_SHADER, vertexSource);
        const fs = this.mustCreateShader(gl.FRAGMENT_SHADER, fragmentSource);
        const program = gl.createProgram();
        if (!program) throw new Error('Failed to create GL program');
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!linked) {
            const msg = gl.getProgramInfoLog(program) || 'Unknown link error';
            gl.deleteProgram(program);
            throw new Error(`Program link failed: ${msg}`);
        }
        return program;
    }

    private mustCreateShader(type: number, source: string): WebGLShader {
        const shader = this.gl.createShader(type);
        if (!shader) throw new Error('Failed to create shader');
        this.gl.shaderSource(shader, source);
        this.gl.compileShader(shader);
        const ok = this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS);
        if (!ok) {
            const msg = this.gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
            this.gl.deleteShader(shader);
            throw new Error(`Shader compile failed: ${msg}`);
        }
        return shader;
    }

    private mustGetAttrib(program: WebGLProgram, name: string): number {
        const loc = this.gl.getAttribLocation(program, name);
        if (loc < 0) throw new Error(`Missing attribute: ${name}`);
        return loc;
    }

    private mustGetUniform(program: WebGLProgram, name: string): WebGLUniformLocation {
        const loc = this.gl.getUniformLocation(program, name);
        if (!loc) throw new Error(`Missing uniform: ${name}`);
        return loc;
    }

    private mustCreateBuffer(): WebGLBuffer {
        const b = this.gl.createBuffer();
        if (!b) throw new Error('Failed to create GL buffer');
        return b;
    }

    private mustCreateTexture(): WebGLTexture {
        const t = this.gl.createTexture();
        if (!t) throw new Error('Failed to create GL texture');
        return t;
    }
}
