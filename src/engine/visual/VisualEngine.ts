import { AudioEngine, type AudioFrame } from '../audio/AudioEngine';
import type { IRenderer, RenderContext, LayerConfig, ImageLayerConfig, VisualizerConfig, BackgroundConfig } from '../../renderer/types';
import { BackgroundRenderer } from '../../renderer/BackgroundRenderer';
import { FluidRingRenderer } from '../../renderer/FluidRingRenderer';
import { CentralDiscRenderer } from '../../renderer/CentralDiscRenderer';
import { BarVisualizer } from '../../renderer/BarVisualizer';
import { ParticleRenderer } from '../../renderer/ParticleRenderer';
import { LogoRenderer } from '../../renderer/LogoRenderer';
import { LinearBarVisualizer } from '../../renderer/LinearBarVisualizer';
import { CircularBarVisualizer } from '../../renderer/CircularBarVisualizer';

export class VisualEngine {
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private audioEngine: AudioEngine | null = null;

    // Renderers
    public backgroundLayer: BackgroundRenderer;
    public logoLayer: LogoRenderer;

    // Dynamic Layers
    public layerMap = new Map<string, IRenderer>();
    private layerOrder: string[] = [];

    // Config
    private width = 0;
    private height = 0;
    private isRunning = false;
    private rafId = 0;
    private time = 0;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error("Could not get 2D context");
        this.ctx = context;

        // Init Default Background (Will be overridden by config)
        this.backgroundLayer = new BackgroundRenderer({
            id: 'bg', type: 'image', name: 'Background', visible: true, opacity: 1, blendMode: 'normal',
            imageUrl: '', blur: 0, vignette: 0, scale: 1,
            pulseAmount: 0, shakeAmount: 0,
            animationMode: 'none', amplitude: 0, speed: 0.1
        });

        // Init Logo
        this.logoLayer = new LogoRenderer({
            id: 'logo-layer',
            type: 'logo',
            name: 'Logo',
            visible: true,
            opacity: 1.0,
            blendMode: 'normal',
            size: 0.6,
            pulse: 1.0,
            objectFit: 'contain',
            borderColor: '#fff',
            borderWidth: 0,
            glow: 0,
            pulseEnabled: true,
            reactiveRotationEnabled: true,
            reactiveRotationBand: 'mid',
            reactiveRotationMaxDeg: 12,
            reactiveRotationSpeed: 2
        });

        // Initial Resize
        this.resize(canvas.clientWidth, canvas.clientHeight);
    }

    connectAudio(engine: AudioEngine) {
        this.audioEngine = engine;
    }

    resize(w: number, h: number) {
        this.width = w;
        this.height = h;
        // Cap DPR for real-time preview to avoid excessive CPU usage on HiDPI displays.
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        this.canvas.width = w * dpr;
        this.canvas.height = h * dpr;
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.scale(dpr, dpr);
    }

    start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.loop();
    }

    stop() {
        this.isRunning = false;
        if (this.rafId) cancelAnimationFrame(this.rafId);
    }

    syncLayers(configs: VisualizerConfig[]) {
        const newIds = new Set(configs.map(c => c.id));

        // 1. Remove killed layers
        for (const [id] of this.layerMap) {
            if (!newIds.has(id)) {
                this.layerMap.delete(id);
            }
        }

        // 2. Create or Update
        this.layerOrder = [];
        for (const config of configs) {
            this.layerOrder.push(config.id);

            if (this.layerMap.has(config.id)) {
                // Update existing
                const renderer = this.layerMap.get(config.id);
                // Check if type matches. If not, recreate.
                if (renderer && renderer.config.type === config.type) {
                    (renderer as any).config = config;
                } else {
                    // Type changed, recreate
                    this.layerMap.set(config.id, this.createRenderer(config));
                }
            } else {
                // Create new
                this.layerMap.set(config.id, this.createRenderer(config));
            }
        }
    }

    // Legacy helper for Background prop updates
    updateBackground(config: BackgroundConfig) {
        const imgConfig: ImageLayerConfig = {
            id: 'bg-legacy',
            type: 'image',
            name: 'Background',
            visible: true,
            opacity: config.opacity || 0.5,
            blendMode: 'normal',
            imageUrl: '',
            blur: config.blur || 0,
            vignette: 0,
            scale: config.scale || 1.1,
            pulseAmount: 0,
            shakeAmount: 0,
            animationMode: config.animationMode || 'none',
            amplitude: config.amplitude || 1.0,
            speed: config.speed || 0.1,
            direction: config.direction
        };
        this.backgroundLayer.config = imgConfig;
    }

    private createRenderer(config: LayerConfig): IRenderer {
        switch (config.type) {
            case 'fluid':
                return new FluidRingRenderer(config as any);
            case 'bars':
                return new BarVisualizer(config as any);
            case 'disc':
                return new CentralDiscRenderer(config as any);
            case 'particles':
                return new ParticleRenderer(config as any);
            case 'image':
                return new BackgroundRenderer(config as any);
            case 'linear-bars':
                return new LinearBarVisualizer(config as any);
            case 'circular-bars':
                return new CircularBarVisualizer(config as any);
            default:
                if (config.type === 'logo') return new LogoRenderer(config as any);
                console.warn("Unknown layer type", config);
                return { draw: () => { }, config } as IRenderer;
        }
    }

    private getDelayedAudioFrame(layerConfig: { audioDelayMs?: number } | null, currentFrame: AudioFrame): AudioFrame {
        if (!this.audioEngine || !layerConfig) return currentFrame;

        const delayMs = Math.max(0, Number(layerConfig.audioDelayMs || 0));
        if (delayMs <= 0) return currentFrame;

        const frameMs = currentFrame.deltaTime > 0 ? currentFrame.deltaTime * 1000 : (1000 / 60);
        const framesBack = Math.max(1, Math.round(delayMs / frameMs));
        return this.audioEngine.getDelayedFrame(framesBack) || currentFrame;
    }

    renderFrame(frame: AudioFrame) {
        this.time += 0.016; // Increment time for animations

        const rc: RenderContext = {
            ctx: this.ctx,
            width: this.width,
            height: this.height,
            centerX: this.width / 2,
            centerY: this.height / 2,
            audioData: frame,
            time: this.time,
            deltaTime: 0.016,
            minLayerRadius: this.logoLayer.config.visible ? this.logoLayer.getCurrentRadius(this.width, this.height, frame) : 0,
            audioEngine: this.audioEngine!
        };

        // 0. Clear Screen
        this.ctx.fillStyle = '#0a0a0a';
        this.ctx.fillRect(0, 0, this.width, this.height);

        // A. Background
        const bgFrame = this.getDelayedAudioFrame(this.backgroundLayer.config, frame);
        this.backgroundLayer.draw({ ...rc, audioData: bgFrame });

        // B. Draw Dynamic Layers
        for (const id of this.layerOrder) {
            const renderer = this.layerMap.get(id);
            if (renderer) {
                const layerFrame = this.getDelayedAudioFrame(renderer.config, frame);
                renderer.draw({ ...rc, audioData: layerFrame });
            }
        }

        // C. Logo (Overlay)
        const logoFrame = this.getDelayedAudioFrame(this.logoLayer.config, frame);
        this.logoLayer.draw({ ...rc, audioData: logoFrame });
    }

    private loop = () => {
        if (!this.isRunning) return;

        // 1. Get Audio Data
        let frame: AudioFrame | null = null;
        if (this.audioEngine) {
            frame = this.audioEngine.computeFrame(0.016); // Ideal delta
        }

        // 2. Render
        if (frame) {
            this.renderFrame(frame);
        }

        this.rafId = requestAnimationFrame(this.loop);
    }
}
