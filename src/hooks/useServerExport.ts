import { useState } from 'react';

export interface RenderInfo {
    renderBackend: string;
    renderBackendType: 'gpu' | 'cpu';
    encoderCodec: string;
    encoderName: string;
    encoderType: 'gpu' | 'cpu';
    ffmpegDetected: boolean;
    hyperframesProtocol?: boolean;
    summary: string;
}

export interface ServerExportOptions {
    audioFile?: File | null;
    mediaPath?: string;
    config: any;
    width: number;
    height: number;
    fps: number;
    startTime?: number;
    duration: number;
    qualityProfile?: 'draft' | 'looks' | 'delivery';
    videoBitrate?: number;
    audioBitrate?: number;
    includeAudio?: boolean;
    filename?: string;
}

export const useServerExport = () => {
    const [isExporting, setIsExporting] = useState(false);
    const [progress, setProgress] = useState(0);
    const [status, setStatus] = useState<string>('');
    const [error, setError] = useState<string | null>(null);
    const [renderInfo, setRenderInfo] = useState<RenderInfo | null>(null);

    const loadRenderInfo = async () => {
        try {
            const response = await fetch('/render-capabilities');
            if (!response.ok) return;
            const info = await response.json();
            setRenderInfo(info);
        } catch {
            // Non-blocking
        }
    };

    const startServerExport = async (options: ServerExportOptions) => {
        setIsExporting(true);
        setProgress(0);
        setError(null);
        setStatus('uploading');

        try {
            const formData = new FormData();
            if (options.audioFile) {
                formData.append('audio', options.audioFile);
            }
            if (options.mediaPath) {
                formData.append('mediaPath', options.mediaPath);
            }

            const renderConfig = {
                width: options.width,
                height: options.height,
                fps: options.fps,
                startTime: Math.max(0, options.startTime ?? 0),
                duration: Math.max(0.5, options.duration),
                qualityProfile: options.qualityProfile ?? 'looks',
                videoBitrate: options.videoBitrate ?? 14,
                audioBitrate: options.audioBitrate ?? 192,
                includeAudio: options.includeAudio !== false,
                filename: options.filename,
                visualizerConfig: JSON.parse(JSON.stringify(options.config || {})),
            };

            formData.append('config', JSON.stringify(renderConfig));

            const res = await fetch('/render', {
                method: 'POST',
                body: formData,
            });

            if (!res.ok) {
                let serverError = '';
                try {
                    const payload = await res.json();
                    serverError = payload?.error || payload?.message || '';
                } catch {
                    try {
                        serverError = await res.text();
                    } catch {
                        // ignore
                    }
                }
                throw new Error(
                    serverError
                        ? `Falha ao iniciar renderização: ${serverError}`
                        : `Falha ao iniciar renderização (HTTP ${res.status})`
                );
            }

            const { jobId, rendererInfo } = await res.json();
            if (rendererInfo) setRenderInfo(rendererInfo);
            setStatus('rendering');

            const poll = setInterval(async () => {
                try {
                    const statusRes = await fetch(`/status/${jobId}`);
                    const job = await statusRes.json();
                    if (job.rendererInfo) {
                        setRenderInfo(job.rendererInfo);
                    }

                    if (job.status === 'completed') {
                        clearInterval(poll);
                        setProgress(100);
                        setStatus('downloading');

                        const a = document.createElement('a');
                        a.href = job.url;
                        a.download = options.filename ? `${options.filename}.mp4` : 'video.mp4';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);

                        setIsExporting(false);
                    } else if (job.status === 'failed') {
                        clearInterval(poll);
                        throw new Error(job.error || 'Render failed');
                    } else {
                        setProgress(job.progress || 0);
                    }
                } catch (e: any) {
                    clearInterval(poll);
                    setError(e.message);
                    setIsExporting(false);
                }
            }, 700);
        } catch (err: any) {
            console.error(err);
            setError(err.message);
            setIsExporting(false);
        }
    };

    return {
        isExporting,
        progress,
        status,
        error,
        renderInfo,
        loadRenderInfo,
        startServerExport,
    };
};
