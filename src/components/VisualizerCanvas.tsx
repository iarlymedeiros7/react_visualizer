import { useRef, useLayoutEffect, useEffect } from 'react';
import type { AudioEngine, AudioFrame } from '../engine/audio/AudioEngine';
import { PulseWebGLEngine } from '../engine/pulse/PulseWebGLEngine';
import type { PulseScene } from '../engine/pulse/PulseSceneParser';

interface VisualizerCanvasProps {
    audioEngine: AudioEngine;
    pulseScene: PulseScene;
    bgImage: string | null;
    bgVideoElement?: HTMLVideoElement | null;
    logoImage: string | null;
    isPlaying?: boolean;
    duration?: number;
    isHeadless?: boolean;
    onFrameTick?: (frame: AudioFrame) => void;
}

export const VisualizerCanvas = ({
    audioEngine,
    pulseScene,
    bgImage,
    bgVideoElement,
    logoImage,
    isPlaying = false,
    duration = 180,
    isHeadless = false,
    onFrameTick,
}: VisualizerCanvasProps) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const engineRef = useRef<PulseWebGLEngine | null>(null);
    const onFrameTickRef = useRef(onFrameTick);
    onFrameTickRef.current = onFrameTick;

    useLayoutEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const engine = new PulseWebGLEngine(canvas);
        engineRef.current = engine;
        (window as any).ANTIGRAVITY_PREVIEW_BACKEND = 'iamedeiros-pulse-webgl';

        engine.connectAudio(audioEngine);
        engine.setScene(pulseScene);
        engine.setPlaybackMeta(isPlaying, duration);

        const syncSize = () => {
            if (!canvasRef.current) return;
            if (isHeadless) {
                engine.resize(window.innerWidth, window.innerHeight, true);
            } else {
                const rect = canvasRef.current.getBoundingClientRect();
                const w = Math.max(2, Math.round(rect.width || window.innerWidth));
                const h = Math.max(2, Math.round(rect.height || window.innerHeight));
                engine.resize(w, h, false);
            }
        };

        const ro = new ResizeObserver(() => syncSize());
        ro.observe(canvas);
        window.addEventListener('resize', syncSize);
        syncSize();

        let rafId = 0;
        let active = true;
        if (!isHeadless) {
            const tick = () => {
                if (!active) return;
                const frame = audioEngine.computeFrame();
                engine.renderFrame(frame);
                onFrameTickRef.current?.(frame);
                rafId = requestAnimationFrame(tick);
            };
            rafId = requestAnimationFrame(tick);
        }

        (window as any).renderOneFrame = (frame: AudioFrame) => {
            engine.renderFrame(frame);
            onFrameTickRef.current?.(frame);
        };

        (window as any).resetVisualSimulation = () => {
            engine.resetSimulation();
        };

        (window as any).arePulseInternalTexturesReady = () => engine.areInternalTexturesReady();

        return () => {
            active = false;
            if (rafId) cancelAnimationFrame(rafId);
            ro.disconnect();
            window.removeEventListener('resize', syncSize);
            engine.stop();
            engine.destroy();
            engineRef.current = null;
            delete (window as any).renderOneFrame;
            delete (window as any).resetVisualSimulation;
            delete (window as any).arePulseInternalTexturesReady;
        };
    }, [audioEngine, isHeadless]);

    useEffect(() => {
        engineRef.current?.setScene(pulseScene);
    }, [pulseScene]);

    useEffect(() => {
        engineRef.current?.setPlaybackMeta(isPlaying, duration);
    }, [isPlaying, duration]);

    useEffect(() => {
        if (!engineRef.current) return;
        if (bgVideoElement) {
            engineRef.current.setBackgroundMedia(bgVideoElement);
            (window as any).__BG_ASSET_READY = true;
        } else if (bgImage) {
            (window as any).__BG_ASSET_READY = false;
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                engineRef.current?.setBackgroundMedia(img);
                (window as any).__BG_ASSET_READY = true;
            };
            img.onerror = () => {
                (window as any).__BG_ASSET_READY = true;
            };
            img.src = bgImage;
        } else {
            engineRef.current.setBackgroundMedia(null);
            (window as any).__BG_ASSET_READY = true;
        }
    }, [bgImage, bgVideoElement]);

    useEffect(() => {
        if (!engineRef.current) return;
        if (logoImage) {
            (window as any).__LOGO_ASSET_READY = false;
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                engineRef.current?.setLogoImage(img);
                (window as any).__LOGO_ASSET_READY = true;
            };
            img.onerror = () => {
                (window as any).__LOGO_ASSET_READY = true;
            };
            img.src = logoImage;
        } else {
            engineRef.current.setLogoImage(null);
            (window as any).__LOGO_ASSET_READY = true;
        }
    }, [logoImage]);

    return <canvas ref={canvasRef} className="w-full h-full block" />;
};
