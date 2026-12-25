import { useRef, useState } from 'react';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { AudioEngine } from '../engine/audio/AudioEngine';
import { clonePulseScene, type PulseScene } from '../engine/pulse/PulseSceneParser';
import { PulseWebGLEngine } from '../engine/pulse/PulseWebGLEngine';

export interface BrowserExportOptions {
    audioFile: File | null;
    pulseScene: PulseScene;
    bgImage: string | null;
    logoImage: string | null;
    width: number;
    height: number;
    fps: number;
    startTime: number;
    duration: number;
    videoBitrate: number; // Mbps
    audioBitrate: number; // kbps
    includeAudio: boolean;
    filename: string;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = (e) => reject(e);
        img.src = src;
    });
}

function yieldMicroTask(): Promise<void> {
    return new Promise((resolve) => {
        if (typeof MessageChannel !== 'undefined') {
            const ch = new MessageChannel();
            ch.port1.onmessage = () => resolve();
            ch.port2.postMessage(null);
        } else {
            setTimeout(resolve, 0);
        }
    });
}

async function pickSupportedAvcConfig(
    width: number,
    height: number,
    bitrate: number,
    fps: number
): Promise<{ codec: string; hardwareAcceleration: HardwareAcceleration }> {
    const candidates = [
        'avc1.640034', // High@L5.2 (4K60)
        'avc1.640033', // High@L5.1 (4K30/60)
        'avc1.640032', // High@L5.0
        'avc1.64002a', // High@L4.2 (1080p60)
        'avc1.640028', // High@L4.0 (1080p30)
        'avc1.4d002a', // Main@L4.2
        'avc1.4d001f', // Main@L3.1
        'avc1.42001f', // Baseline@L3.1
    ];
    const accelModes: HardwareAcceleration[] = ['prefer-hardware', 'no-preference', 'prefer-software'];
    for (const hardwareAcceleration of accelModes) {
        for (const codec of candidates) {
            try {
                const res = await VideoEncoder.isConfigSupported({
                    codec,
                    width,
                    height,
                    bitrate,
                    framerate: fps,
                    hardwareAcceleration,
                });
                if (res.supported) {
                    return { codec, hardwareAcceleration };
                }
            } catch {
                // try next
            }
        }
    }
    throw new Error(
        `Nenhum perfil H.264 suportado pelo navegador para ${width}×${height} @ ${fps} FPS.`
    );
}

export const useBrowserWebCodecsExport = () => {
    const [isExporting, setIsExporting] = useState(false);
    const [progress, setProgress] = useState(0);
    const [status, setStatus] = useState<string>('');
    const [error, setError] = useState<string | null>(null);
    const cancelledRef = useRef(false);

    const isSupported =
        typeof window !== 'undefined' &&
        typeof VideoEncoder !== 'undefined' &&
        typeof VideoFrame !== 'undefined';

    const cancelExport = () => {
        cancelledRef.current = true;
    };

    const startBrowserExport = async (opts: BrowserExportOptions) => {
        if (!isSupported) {
            setError('Seu navegador não suporta WebCodecs (VideoEncoder). Use Chrome, Edge ou Opera atualizados.');
            return;
        }
        if (!opts.audioFile) {
            setError('Carregue um arquivo de áudio/vídeo antes de exportar.');
            return;
        }

        cancelledRef.current = false;
        setIsExporting(true);
        setProgress(1);
        setError(null);
        setStatus('decoding');

        const width = Math.max(16, Math.round(opts.width / 2) * 2);
        const height = Math.max(16, Math.round(opts.height / 2) * 2);
        const fps = Math.max(1, Math.min(120, Math.round(opts.fps)));
        const startTime = Math.max(0, opts.startTime || 0);
        const duration = Math.max(0.2, opts.duration || 10);
        const totalFrames = Math.max(1, Math.ceil(duration * fps));
        const videoBitrateBps = Math.max(1, opts.videoBitrate || 14) * 1_000_000;
        const audioBitrateBps = Math.max(64, opts.audioBitrate || 192) * 1_000;

        let exportEngine: PulseWebGLEngine | null = null;
        let videoEncoder: VideoEncoder | null = null;
        let audioEncoder: AudioEncoder | null = null;

        try {
            // 1. Decode audio buffer on client hardware
            const rawBytes = await opts.audioFile.arrayBuffer();
            const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
            const decodeCtx = OfflineCtx
                ? new OfflineCtx(1, 1, 44100)
                : new (window.AudioContext || (window as any).webkitAudioContext)();
            const decoded = await decodeCtx.decodeAudioData(rawBytes);
            if ('close' in decodeCtx && typeof (decodeCtx as any).close === 'function') {
                await (decodeCtx as any).close().catch(() => {});
            }

            const offlineAudio = new AudioEngine();
            offlineAudio.prepareOfflineBuffer(decoded);

            // 2. Prepare offscreen WebGL Pulse Engine
            const offCanvas = document.createElement('canvas');
            offCanvas.width = width;
            offCanvas.height = height;
            exportEngine = new PulseWebGLEngine(offCanvas);
            exportEngine.resize(width, height, true);
            exportEngine.setScene(clonePulseScene(opts.pulseScene));
            exportEngine.setPlaybackMeta(true, decoded.duration || duration);

            if (opts.bgImage) {
                try {
                    const bgImg = await loadHtmlImage(opts.bgImage);
                    exportEngine.setBackgroundMedia(bgImg);
                } catch {
                    // ignore broken bg
                }
            }
            if (opts.logoImage) {
                try {
                    const logoImg = await loadHtmlImage(opts.logoImage);
                    exportEngine.setLogoImage(logoImg);
                } catch {
                    // ignore broken logo
                }
            }

            // Wait briefly for bundled internal Pulse textures (flares, particles) to finish uploading
            const texDeadline = Date.now() + 5000;
            while (!exportEngine.areInternalTexturesReady() && Date.now() < texDeadline) {
                await new Promise((r) => setTimeout(r, 20));
            }
            exportEngine.resetSimulation();

            // 3. Check AAC AudioEncoder support when includeAudio is requested
            let useAudioTrack = false;
            const numChannels = Math.min(2, Math.max(1, decoded.numberOfChannels || 2));
            const sampleRate = decoded.sampleRate || 44100;
            if (opts.includeAudio && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
                try {
                    const aacSupport = await AudioEncoder.isConfigSupported({
                        codec: 'mp4a.40.2',
                        numberOfChannels: numChannels,
                        sampleRate,
                        bitrate: audioBitrateBps,
                    });
                    useAudioTrack = Boolean(aacSupport.supported);
                } catch {
                    useAudioTrack = false;
                }
            }

            // 4. Create MP4 Muxer & Encoders
            const target = new ArrayBufferTarget();
            const muxer = new Muxer({
                target,
                video: {
                    codec: 'avc',
                    width,
                    height,
                    frameRate: fps,
                },
                ...(useAudioTrack
                    ? {
                          audio: {
                              codec: 'aac',
                              numberOfChannels: numChannels,
                              sampleRate,
                          },
                      }
                    : {}),
                fastStart: 'in-memory',
                firstTimestampBehavior: 'offset',
            });

            let encoderErr: Error | null = null;
            const avcCfg = await pickSupportedAvcConfig(width, height, videoBitrateBps, fps);

            videoEncoder = new VideoEncoder({
                output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
                error: (e) => {
                    encoderErr = e instanceof Error ? e : new Error(String(e));
                },
            });
            videoEncoder.configure({
                codec: avcCfg.codec,
                width,
                height,
                bitrate: videoBitrateBps,
                framerate: fps,
                hardwareAcceleration: avcCfg.hardwareAcceleration,
            });

            if (useAudioTrack) {
                audioEncoder = new AudioEncoder({
                    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
                    error: (e) => {
                        encoderErr = e instanceof Error ? e : new Error(String(e));
                    },
                });
                audioEncoder.configure({
                    codec: 'mp4a.40.2',
                    numberOfChannels: numChannels,
                    sampleRate,
                    bitrate: audioBitrateBps,
                });
            }

            setStatus('rendering');

            // 5. Encode Audio Track (fast direct PCM chunking)
            if (useAudioTrack && audioEncoder) {
                const startSample = Math.max(0, Math.floor(startTime * sampleRate));
                const totalSamples = Math.max(0, Math.min(decoded.length - startSample, Math.floor(duration * sampleRate)));
                const chunkFrames = 1024;
                const ch0 = decoded.getChannelData(0);
                const ch1 = numChannels > 1 ? decoded.getChannelData(Math.min(1, decoded.numberOfChannels - 1)) : null;

                for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
                    if (cancelledRef.current || encoderErr) break;
                    const count = Math.min(chunkFrames, totalSamples - offset);
                    const planar = new Float32Array(count * numChannels);
                    planar.set(ch0.subarray(startSample + offset, startSample + offset + count), 0);
                    if (ch1) {
                        planar.set(ch1.subarray(startSample + offset, startSample + offset + count), count);
                    }
                    const audioData = new AudioData({
                        format: 'f32-planar',
                        sampleRate,
                        numberOfFrames: count,
                        numberOfChannels: numChannels,
                        timestamp: Math.round((offset / sampleRate) * 1_000_000),
                        data: planar,
                    });
                    audioEncoder.encode(audioData);
                    audioData.close();
                    while (audioEncoder.encodeQueueSize > 16 && !cancelledRef.current && !encoderErr) {
                        await new Promise((r) => setTimeout(r, 2));
                    }
                }
                if (encoderErr) throw encoderErr;
            }

            // 6. Deterministic Frame-by-Frame GPU Video Encoding
            const frameDurUs = Math.round(1_000_000 / fps);
            const keyInterval = Math.max(1, fps * 2);

            for (let i = 0; i < totalFrames; i++) {
                if (cancelledRef.current) {
                    throw new Error('Exportação cancelada pelo usuário.');
                }
                if (encoderErr) throw encoderErr;

                const t = startTime + i / fps;
                const frameData = offlineAudio.stepOfflineFrame(t, fps);
                exportEngine.renderFrame(frameData);

                const timestampUs = Math.round((i / fps) * 1_000_000);
                const vf = new VideoFrame(offCanvas, {
                    timestamp: timestampUs,
                    duration: frameDurUs,
                });
                videoEncoder.encode(vf, { keyFrame: i % keyInterval === 0 });
                vf.close();

                while (videoEncoder.encodeQueueSize > 8 && !cancelledRef.current && !encoderErr) {
                    await new Promise((r) => setTimeout(r, 4));
                }

                if (i % 4 === 0 || i === totalFrames - 1) {
                    setProgress(Math.min(98, Math.round(((i + 1) / totalFrames) * 96)));
                    await yieldMicroTask();
                }
            }

            setStatus('finalizing');
            await videoEncoder.flush();
            if (encoderErr) throw encoderErr;
            if (audioEncoder) {
                await audioEncoder.flush();
                if (encoderErr) throw encoderErr;
            }
            muxer.finalize();

            const { buffer } = target;
            const mp4Blob = new Blob([buffer], { type: 'video/mp4' });
            const url = URL.createObjectURL(mp4Blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${(opts.filename || 'iamedeiros_pulse_export').replace(/\.mp4$/i, '')}.mp4`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 5000);

            setProgress(100);
            setStatus('completed');
        } catch (err: any) {
            console.error('[WebCodecs Export]', err);
            setError(err?.message || 'Falha na exportação WebCodecs.');
        } finally {
            try {
                if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
            } catch {
                // ignore
            }
            try {
                if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
            } catch {
                // ignore
            }
            exportEngine?.destroy();
            setIsExporting(false);
        }
    };

    return {
        isSupported,
        isExporting,
        progress,
        status,
        error,
        startBrowserExport,
        cancelExport,
    };
};
