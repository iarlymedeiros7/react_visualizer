import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { AudioEngine, type AudioFrame } from './engine/audio/AudioEngine';
import { createOfflineDemoGrooveWavBlob } from './engine/pulse/PulseAudioProvider';
import {
    clonePulseScene,
    hexToRgba,
    parsePulseVizScene,
    serializePulseScene,
    type PulseBarsElement,
    type PulseImageElement,
    type PulseMirrorEffectElement,
    type PulseMotionBlurEffectElement,
    type PulseParticlesElement,
    type PulseRgbSplitEffectElement,
    type PulseScene,
    type PulseTextElement,
} from './engine/pulse/PulseSceneParser';
import {
    PULSE_GALLERY_REVISION,
    PULSE_PRESET_GALLERY,
    createAdvancedParticleElement,
    createBoilingParticlesElement,
    createGooParticlesElement,
    createOrbitalParticlesElement,
    createOrganicFloatParticlesElement,
    type PulsePresetEntry,
} from './engine/pulse/pulseTemplates';
import {
    insertIndividualPresetComponent,
    mergePresetLayersIntoScene,
} from './engine/pulse/presetComponentCatalog';
import {
    DEFAULT_KARAOKE_CONFIG,
    type HyperFramesWidget,
} from './engine/hyperframes/hyperframesTypes';
import { useServerExport } from './hooks/useServerExport';
import { useBrowserWebCodecsExport } from './hooks/useBrowserWebCodecsExport';
import { VisualizerCanvas } from './components/VisualizerCanvas';
import { HyperFramesOverlayStage } from './components/HyperFramesOverlayStage';
import { PulseStudioPanel, type AspectPreset, type PulseStudioTab } from './components/PulseStudioPanel';
import { AddComponentModal, type QuickComponentType } from './components/AddComponentModal';
import { ExportSettingsModal, type ExportSettings } from './components/ExportSettingsModal';
import {
    Download,
    Maximize2,
    Minimize2,
    PanelRightClose,
    PanelRightOpen,
    Pause,
    Play,
    Plus,
    Repeat,
    RotateCcw,
    Volume2,
    VolumeX,
} from 'lucide-react';
import { clsx } from 'clsx';

function formatTime(sec: number): string {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (h > 0) {
        return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
}

const DEFAULT_IAMEDEIROS_BG = '/defaults/iamedeiros-bg.jpg';
const DEFAULT_IAMEDEIROS_LOGO = '/defaults/iamedeiros-logo.png';
const REMOVED_SENTINEL = '__removed__';

function App() {
    const initialPreset =
        PULSE_PRESET_GALLERY.find((p) => p.id === 'orb-vortex-particles-multi') || PULSE_PRESET_GALLERY[0];
    const audioEngine = useMemo(() => new AudioEngine(), []);
    const audioRef = useRef<HTMLAudioElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const stageBoxRef = useRef<HTMLDivElement>(null);
    const activePreviewBlobUrlRef = useRef<string | null>(null);
    const mediaLoadSeqRef = useRef<number>(0);

    // Playback & Media State
    const [isPlaying, setIsPlaying] = useState(false);
    const [bgVideo, setBgVideo] = useState<HTMLVideoElement | null>(null);
    const [bgLoopVideo, setBgLoopVideo] = useState<HTMLVideoElement | null>(null);
    const [bgLoopVideoUrl, setBgLoopVideoUrl] = useState<string | null>(null);
    const bgLoopVideoUrlRef = useRef<string | null>(null);
    const [mediaType, setMediaType] = useState<'video' | 'audio'>('audio');
    const [fileName, setFileName] = useState<string | null>(null);
    const [audioFile, setAudioFile] = useState<File | null>(null);
    const [isLooping, setIsLooping] = useState(true);
    const [isMuted, setIsMuted] = useState(false);
    const [volume, setVolume] = useState(0.9);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [liveBeat, setLiveBeat] = useState(0);
    const [stageHeight, setStageHeight] = useState(720);

    // Native 1:1 Pulse `.viz` Scene + Per-Aspect Background Media State
    const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
    const [pulseScene, setPulseScene] = useState<PulseScene>(() => {
        const sc = initialPreset.buildScene();
        sc.overrides.bgDimOpacity = 0.85;
        sc.overrides.bgBlurAmount = 2.5;
        return sc;
    });
    const [aspectPreset, setAspectPreset] = useState<AspectPreset>('16:9');
    const [bgImagesByAspect, setBgImagesByAspect] = useState<Record<AspectPreset, string | null>>({
        '16:9': DEFAULT_IAMEDEIROS_BG,
        '9:16': null,
        '1:1': null,
    });
    const bgTransformsRef = useRef<
        Record<
            AspectPreset,
            {
                bgZoom: number;
                bgOffsetX: number;
                bgOffsetY: number;
                bgRotationDeg: number;
                bgFitMode: 'cover' | 'contain' | 'stretch';
            }
        >
    >({
        '16:9': { bgZoom: 1, bgOffsetX: 0, bgOffsetY: 0, bgRotationDeg: 0, bgFitMode: 'cover' },
        '9:16': { bgZoom: 1, bgOffsetX: 0, bgOffsetY: 0, bgRotationDeg: 0, bgFitMode: 'cover' },
        '1:1': { bgZoom: 1, bgOffsetX: 0, bgOffsetY: 0, bgRotationDeg: 0, bgFitMode: 'cover' },
    });
    const prevAspectRef = useRef<AspectPreset>('16:9');
    const [logoImage, setLogoImage] = useState<string | null>(DEFAULT_IAMEDEIROS_LOGO);
    const [headlessBgImage, setHeadlessBgImage] = useState<string | null>(null);

    const isHeadless = new URLSearchParams(window.location.search).get('mode') === 'headless';

    const activeBgImage = isHeadless
        ? headlessBgImage
        : bgImagesByAspect[aspectPreset] ??
          bgImagesByAspect['16:9'] ??
          bgImagesByAspect['9:16'] ??
          bgImagesByAspect['1:1'] ??
          null;
    const hasDedicatedBgForAspect = Boolean(bgImagesByAspect[aspectPreset]);

    // Extra Visual Widgets State (Karaoke disabled)
    const disabledKaraoke = useMemo(() => ({ ...DEFAULT_KARAOKE_CONFIG, enabled: false }), []);
    const [widgets, setWidgets] = useState<HyperFramesWidget[]>([]);

    // Studio Layout & Fullscreen State
    const [showStudioPanel, setShowStudioPanel] = useState(true);
    const [studioTab, setStudioTab] = useState<PulseStudioTab>('media');
    const [expandedElemId, setExpandedElemId] = useState<string | null>(null);
    const [showAddComponentModal, setShowAddComponentModal] = useState(false);
    const [showExportModal, setShowExportModal] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [fsHudVisible, setFsHudVisible] = useState(true);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const [stageFlash, setStageFlash] = useState<'play' | 'pause' | 'restart' | null>(null);
    const fsTimerRef = useRef<number>(0);
    const stageFlashTimerRef = useRef<number>(0);

    const {
        startServerExport,
        isExporting: isServerExporting,
        progress: serverExportProgress,
        status: serverExportStatus,
        error: serverExportError,
        renderInfo,
        loadRenderInfo,
    } = useServerExport();

    const {
        isSupported: browserExportSupported,
        startBrowserExport,
        cancelExport: cancelBrowserExport,
        isExporting: isBrowserExporting,
        progress: browserExportProgress,
        status: browserExportStatus,
        error: browserExportError,
    } = useBrowserWebCodecsExport();

    const isExporting = isBrowserExporting || isServerExporting;
    const exportProgress = isBrowserExporting ? browserExportProgress : serverExportProgress;
    const exportStatus = isBrowserExporting ? browserExportStatus : serverExportStatus;
    const exportError = browserExportError || serverExportError;

    const showToast = useCallback((msg: string) => {
        setToastMessage(msg);
        window.setTimeout(() => {
            setToastMessage((curr) => (curr === msg ? null : curr));
        }, 3200);
    }, []);

    useEffect(() => {
        if (!isHeadless) {
            loadRenderInfo();
        }
    }, [isHeadless]);

    // Auto-sync built-in preset tuning across Vite HMR reloads
    useEffect(() => {
        if (isHeadless) return;
        const found = PULSE_PRESET_GALLERY.find((p) => p.id === activePresetId);
        if (found) {
            setPulseScene((prev) => {
                const next = found.buildScene();
                next.overrides = { ...next.overrides, ...prev.overrides };
                return next;
            });
        }
    }, [PULSE_GALLERY_REVISION]);

    // Restore user's Per-Aspect Backgrounds & Center Logo (falling back to IAmedeiros defaults on first visit)
    useEffect(() => {
        if (isHeadless) return;
        const legacyBg = localStorage.getItem('viz_bg_image');
        const raw169 = localStorage.getItem('viz_bg_image_16_9') ?? legacyBg;
        const raw916 = localStorage.getItem('viz_bg_image_9_16');
        const raw11 = localStorage.getItem('viz_bg_image_1_1');
        setBgImagesByAspect({
            '16:9': raw169 === REMOVED_SENTINEL ? null : raw169 || DEFAULT_IAMEDEIROS_BG,
            '9:16': raw916 === REMOVED_SENTINEL ? null : raw916 || null,
            '1:1': raw11 === REMOVED_SENTINEL ? null : raw11 || null,
        });
        const rawLogo = localStorage.getItem('viz_logo_image');
        setLogoImage(rawLogo === REMOVED_SENTINEL ? null : rawLogo || DEFAULT_IAMEDEIROS_LOGO);
    }, [isHeadless]);

    // Save & restore per-aspect background framing whenever user switches 16:9 / 9:16 / 1:1
    const handleChangeAspectPreset = useCallback((nextAspect: AspectPreset) => {
        const curr = prevAspectRef.current;
        if (curr === nextAspect) return;
        prevAspectRef.current = nextAspect;
        setAspectPreset(nextAspect);
        setPulseScene((prev) => {
            bgTransformsRef.current[curr] = {
                bgZoom: prev.overrides.bgZoom,
                bgOffsetX: prev.overrides.bgOffsetX,
                bgOffsetY: prev.overrides.bgOffsetY,
                bgRotationDeg: prev.overrides.bgRotationDeg,
                bgFitMode: prev.overrides.bgFitMode,
            };
            const targetTf = bgTransformsRef.current[nextAspect];
            const next = clonePulseScene(prev);
            next.overrides.bgZoom = targetTf.bgZoom;
            next.overrides.bgOffsetX = targetTf.bgOffsetX;
            next.overrides.bgOffsetY = targetTf.bgOffsetY;
            next.overrides.bgRotationDeg = targetTf.bgRotationDeg;
            next.overrides.bgFitMode = targetTf.bgFitMode;
            return next;
        });
    }, []);

    // Measure stage box height for proportional HyperFrames Karaoke scaling
    useEffect(() => {
        if (isHeadless) {
            setStageHeight(window.innerHeight || 1080);
            return;
        }
        const el = stageBoxRef.current;
        if (!el) return;
        const ro = new ResizeObserver((entries) => {
            const h = entries[0]?.contentRect?.height;
            if (h && h > 40) setStageHeight(Math.round(h));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [isHeadless, aspectPreset, isFullscreen, showStudioPanel]);

    // Track browser Fullscreen state changes
    useEffect(() => {
        const onFsChange = () => {
            if (!document.fullscreenElement) {
                setIsFullscreen(false);
            }
        };
        document.addEventListener('fullscreenchange', onFsChange);
        return () => document.removeEventListener('fullscreenchange', onFsChange);
    }, []);

    useEffect(() => {
        if (exportError) {
            alert(`Falha na Exportação: ${exportError}`);
        }
    }, [exportError]);

    useEffect(() => {
        if (!isExporting && exportProgress === 100) {
            const t = setTimeout(() => setShowExportModal(false), 1600);
            return () => clearTimeout(t);
        }
    }, [isExporting, exportProgress]);

    // Sync volume & mute to active HTMLMediaElement
    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.volume = volume;
            audioRef.current.muted = isMuted;
        }
        if (videoRef.current) {
            videoRef.current.volume = volume;
            videoRef.current.muted = isMuted;
        }
    }, [volume, isMuted]);

    // 60 FPS live time sync for Karaoke & Timeline
    const handleLiveFrameTick = useCallback(
        (frame: AudioFrame) => {
            if (isHeadless) return;
            const media = mediaType === 'video' ? videoRef.current : audioRef.current;
            if (media && !media.paused) {
                setCurrentTime(media.currentTime || 0);
                if (Number.isFinite(media.duration) && media.duration > 0) {
                    setDuration((d) => (Math.abs(d - media.duration) > 0.1 ? media.duration : d));
                }
            }
            setLiveBeat(frame.beat || 0);
        },
        [isHeadless, mediaType]
    );

    // =========================================================================
    // HEADLESS HYPERFRAMES DETERMINISTIC `hf-seek` EXPORT BRIDGE
    // =========================================================================
    useEffect(() => {
        if (!isHeadless) return;

        const params = new URLSearchParams(window.location.search);
        const audioUrl = params.get('audio');
        const exportFps = Math.max(1, Number(params.get('fps') || 60));
        setStageHeight(window.innerHeight || 1080);

        (window as any).ANTIGRAVITY_READY = false;
        (window as any).ANTIGRAVITY_CONFIG_APPLIED = false;

        if (audioUrl) {
            fetch(audioUrl)
                .then((res) => {
                    if (!res.ok) throw new Error(`HTTP ${res.status} fetching audio`);
                    return res.arrayBuffer();
                })
                .then(async (arrayBuffer) => {
                    const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
                    const ctx = OfflineCtx
                        ? new OfflineCtx(1, 1, 44100)
                        : new (window.AudioContext || (window as any).webkitAudioContext)();
                    const decoded = await ctx.decodeAudioData(arrayBuffer);
                    audioEngine.prepareOfflineBuffer(decoded);
                    setDuration(decoded.duration || 180);
                    if ('close' in ctx && typeof (ctx as any).close === 'function') {
                        await (ctx as any).close().catch(() => {});
                    }
                    (window as any).ANTIGRAVITY_READY = true;
                })
                .catch((err) => {
                    console.error('[Headless] Audio decode failed:', err);
                    (window as any).ANTIGRAVITY_ERROR = String(err);
                });
        }

        (window as any).loadConfig = async (cfg: any) => {
            (window as any).ANTIGRAVITY_CONFIG_APPLIED = false;

            flushSync(() => {
                setStageHeight(window.innerHeight || 1080);
                if (cfg.pulseScene) {
                    setPulseScene(cfg.pulseScene);
                } else if (cfg.presetId) {
                    const found = PULSE_PRESET_GALLERY.find((p) => p.id === cfg.presetId);
                    if (found) setPulseScene(found.buildScene());
                }

                if (Array.isArray(cfg.widgets)) {
                    setWidgets(cfg.widgets);
                }

                if (cfg.bgImage) {
                    (window as any).__BG_ASSET_READY = false;
                    setHeadlessBgImage(cfg.bgImage);
                } else {
                    (window as any).__BG_ASSET_READY = true;
                    setHeadlessBgImage(null);
                }

                if (cfg.logoImage) {
                    (window as any).__LOGO_ASSET_READY = false;
                    setLogoImage(cfg.logoImage);
                } else {
                    (window as any).__LOGO_ASSET_READY = true;
                    setLogoImage(null);
                }
            });

            await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
            const deadline = Date.now() + 15000;
            while (Date.now() < deadline) {
                const bgOk = (window as any).__BG_ASSET_READY !== false;
                const logoOk = (window as any).__LOGO_ASSET_READY !== false;
                const internalOk = (window as any).arePulseInternalTexturesReady
                    ? (window as any).arePulseInternalTexturesReady()
                    : true;
                if (bgOk && logoOk && internalOk) break;
                await new Promise((r) => setTimeout(r, 25));
            }

            (window as any).resetVisualSimulation?.();
            audioEngine.resetState();
            (window as any).ANTIGRAVITY_CONFIG_APPLIED = true;
        };

        const deterministicStep = (timeSec: number, fpsArg?: number) => {
            const fps = fpsArg || exportFps;
            const frameData = audioEngine.stepOfflineFrame(timeSec, fps);
            flushSync(() => {
                setCurrentTime(timeSec);
                setLiveBeat(frameData.beat || 0);
            });
            (window as any).renderOneFrame?.(frameData);
            window.dispatchEvent(new CustomEvent('hf-seek', { detail: { time: timeSec, fps } }));
        };

        (window as any).seekTo = async (timeSec: number, fpsArg?: number) => {
            deterministicStep(timeSec, fpsArg);
        };
    }, [isHeadless, audioEngine]);

    // =========================================================================
    // MEDIA, QUICK COMPONENTS & FULLSCREEN HANDLERS
    // =========================================================================

    const readFileAsDataURL = (file: File): Promise<string> =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });

    const saveToStorage = (key: string, value: string | null) => {
        try {
            if (value) localStorage.setItem(key, value);
            else localStorage.removeItem(key);
        } catch {
            // quota notice
        }
    };

    const detachMediaElement = (el: HTMLMediaElement | null) => {
        if (!el) return;
        el.oncanplay = null;
        el.onerror = null;
        el.pause();
        if (el.hasAttribute('src')) {
            el.removeAttribute('src');
            el.load();
        }
    };

    const resolveSafePreviewUrl = async (file: File): Promise<{ url: string; isBlob: boolean }> => {
        // Primary path: Range-clamped HTTP 206 stream on local server (100% immune to Chromium blob: ERR_REQUEST_RANGE_NOT_SATISFIABLE)
        try {
            const form = new FormData();
            form.append('media', file, file.name || 'track.wav');
            const res = await fetch('/preview-media', { method: 'POST', body: form });
            if (res.ok) {
                const data = await res.json();
                if (data?.url) {
                    return { url: String(data.url), isBlob: false };
                }
            }
        } catch {
            // Fallback below when running static frontend without Express backend
        }

        // Offline static fallback: snapshot bytes into an in-memory Blob (detached from volatile OS disk File handle)
        const ab = await file.arrayBuffer();
        if (ab.byteLength <= 0) {
            throw new Error('Arquivo sem dados de áudio/vídeo (0 bytes).');
        }
        const mime =
            file.type ||
            (/\.mp3$/i.test(file.name)
                ? 'audio/mpeg'
                : /\.wav$/i.test(file.name)
                ? 'audio/wav'
                : /\.mp4$/i.test(file.name)
                ? 'video/mp4'
                : 'application/octet-stream');
        const memBlob = new Blob([ab], { type: mime });
        return { url: URL.createObjectURL(memBlob), isBlob: true };
    };

    const loadMediaFile = async (file: File) => {
        if (!file || file.size <= 0) {
            showToast('O arquivo selecionado está vazio (0 bytes) ou não está disponível localmente.');
            return;
        }

        const seq = ++mediaLoadSeqRef.current;
        setAudioFile(file);

        const isVideo =
            file.type.startsWith('video/') || /\.(mp4|webm|mkv|mov)$/i.test(file.name);

        // Detach previous media streams cleanly BEFORE revoking any old fallback blob URL
        detachMediaElement(audioRef.current);
        detachMediaElement(videoRef.current);
        if (activePreviewBlobUrlRef.current) {
            URL.revokeObjectURL(activePreviewBlobUrlRef.current);
            activePreviewBlobUrlRef.current = null;
        }

        void audioEngine.loadLiveAudioFile(file);

        let resolved: { url: string; isBlob: boolean };
        try {
            resolved = await resolveSafePreviewUrl(file);
        } catch (err: any) {
            showToast(err?.message || 'Não foi possível ler o arquivo selecionado.');
            return;
        }

        if (seq !== mediaLoadSeqRef.current) {
            if (resolved.isBlob) URL.revokeObjectURL(resolved.url);
            return;
        }
        if (resolved.isBlob) {
            activePreviewBlobUrlRef.current = resolved.url;
        }

        if (isVideo && videoRef.current) {
            const vEl = videoRef.current;
            setMediaType('video');
            audioEngine.bindLiveMediaElement(vEl);
            if (file.size > 120 * 1024 * 1024) {
                audioEngine.init(vEl);
                audioEngine.resume();
            }
            vEl.oncanplay = () => {
                if (seq !== mediaLoadSeqRef.current) return;
                vEl.oncanplay = null;
                setFileName(file.name);
                setDuration(vEl.duration || 0);
                setBgVideo(vEl);
                vEl.play().catch(() => {});
                setIsPlaying(true);
            };
            vEl.src = resolved.url;
        } else if (audioRef.current) {
            const aEl = audioRef.current;
            setMediaType('audio');
            setBgVideo(null);
            audioEngine.bindLiveMediaElement(aEl);
            if (file.size > 120 * 1024 * 1024) {
                audioEngine.init(aEl);
                audioEngine.resume();
            }
            aEl.oncanplay = () => {
                if (seq !== mediaLoadSeqRef.current) return;
                aEl.oncanplay = null;
                setFileName(file.name);
                setDuration(aEl.duration || 0);
                aEl.play().catch(() => {});
                setIsPlaying(true);
            };
            aEl.src = resolved.url;
        }
        showToast(`Música carregada: ${file.name}`);
    };

    const handlePlayOfflineDemo = () => {
        const wavBlob = createOfflineDemoGrooveWavBlob(16, 118);
        const demoFile = new File([wavBlob], 'batida_demo_offline_118bpm.wav', { type: 'audio/wav' });
        loadMediaFile(demoFile);
    };

    // Sync optional background looping video (MP4/WebM) with transport, loop & playbackRate
    useEffect(() => {
        if (!bgLoopVideo) return;
        bgLoopVideo.loop = pulseScene.overrides.bgVideoLoop ?? true;
        bgLoopVideo.playbackRate = Math.max(0.25, Math.min(2.0, pulseScene.overrides.bgVideoSpeed ?? 1.0));
        if (isPlaying) {
            bgLoopVideo.play().catch(() => {});
        } else {
            bgLoopVideo.pause();
        }
    }, [bgLoopVideo, isPlaying, pulseScene.overrides.bgVideoLoop, pulseScene.overrides.bgVideoSpeed]);

    useEffect(() => {
        return () => {
            if (bgLoopVideoUrlRef.current) {
                URL.revokeObjectURL(bgLoopVideoUrlRef.current);
                bgLoopVideoUrlRef.current = null;
            }
        };
    }, []);

    const onUploadBg = async (file: File) => {
        if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name)) {
            if (bgLoopVideoUrlRef.current) {
                URL.revokeObjectURL(bgLoopVideoUrlRef.current);
            }
            const url = URL.createObjectURL(file);
            bgLoopVideoUrlRef.current = url;
            const vEl = document.createElement('video');
            vEl.src = url;
            vEl.muted = true;
            vEl.loop = pulseScene.overrides.bgVideoLoop ?? true;
            vEl.playsInline = true;
            vEl.crossOrigin = 'anonymous';
            vEl.playbackRate = Math.max(0.25, Math.min(2.0, pulseScene.overrides.bgVideoSpeed ?? 1.0));
            vEl.onloadeddata = () => {
                setBgLoopVideo(vEl);
                setBgLoopVideoUrl(url);
                vEl.play().catch(() => {});
            };
            vEl.load();
            showToast(`Vídeo de fundo carregado: ${file.name}`);
            return;
        }
        // Replacing with an image clears any active looping background video
        if (bgLoopVideo) {
            bgLoopVideo.pause();
            setBgLoopVideo(null);
            setBgLoopVideoUrl(null);
        }
        if (bgLoopVideoUrlRef.current) {
            URL.revokeObjectURL(bgLoopVideoUrlRef.current);
            bgLoopVideoUrlRef.current = null;
        }
        const dataUrl = await readFileAsDataURL(file);
        const key = `viz_bg_image_${aspectPreset.replace(':', '_')}`;
        setBgImagesByAspect((prev) => ({ ...prev, [aspectPreset]: dataUrl }));
        saveToStorage(key, dataUrl);
        if (aspectPreset === '16:9') saveToStorage('viz_bg_image', dataUrl);
        showToast(`Plano de fundo (${aspectPreset}) atualizado`);
    };

    const onRemoveBg = () => {
        if (bgLoopVideo) {
            bgLoopVideo.pause();
            setBgLoopVideo(null);
            setBgLoopVideoUrl(null);
        }
        if (bgLoopVideoUrlRef.current) {
            URL.revokeObjectURL(bgLoopVideoUrlRef.current);
            bgLoopVideoUrlRef.current = null;
        }
        const key = `viz_bg_image_${aspectPreset.replace(':', '_')}`;
        setBgImagesByAspect((prev) => ({ ...prev, [aspectPreset]: null }));
        saveToStorage(key, REMOVED_SENTINEL);
        if (aspectPreset === '16:9') saveToStorage('viz_bg_image', REMOVED_SENTINEL);
        showToast(`Plano de fundo (${aspectPreset}) removido`);
    };

    const onCopyBgToAllAspects = () => {
        if (!activeBgImage) return;
        setBgImagesByAspect({
            '16:9': activeBgImage,
            '9:16': activeBgImage,
            '1:1': activeBgImage,
        });
        saveToStorage('viz_bg_image_16_9', activeBgImage);
        saveToStorage('viz_bg_image_9_16', activeBgImage);
        saveToStorage('viz_bg_image_1_1', activeBgImage);
        showToast('Plano de fundo copiado para 16:9, 9:16 e 1:1');
    };

    const onUploadLogo = async (file: File) => {
        const dataUrl = await readFileAsDataURL(file);
        setLogoImage(dataUrl);
        saveToStorage('viz_logo_image', dataUrl);
        showToast('Imagem central do Orbe atualizada');
    };

    const onRemoveLogo = () => {
        setLogoImage(null);
        saveToStorage('viz_logo_image', REMOVED_SENTINEL);
        showToast('Imagem central removida');
    };

    const handleSelectPreset = (entry: PulsePresetEntry) => {
        setActivePresetId(entry.id);
        setPulseScene((prev) => {
            const built = entry.buildScene();
            built.overrides.customArtist = prev.overrides.customArtist;
            built.overrides.customTitle = prev.overrides.customTitle;
            return built;
        });
        showToast(`Template aplicado: ${entry.name}`);
    };

    const handleImportVizFile = async (file: File) => {
        try {
            const text = await file.text();
            const cleanName = file.name.replace(/\.(viz|json)$/i, '');
            const parsed = parsePulseVizScene(text, cleanName, `custom-viz-${Date.now()}`);
            setActivePresetId(parsed.id);
            setPulseScene(parsed);
            showToast(`Template .viz importado: ${cleanName}`);
        } catch (err: any) {
            alert(`Não foi possível abrir ${file.name}: ${err?.message || err}`);
        }
    };

    const handleExportSceneJson = () => {
        const json = serializePulseScene(pulseScene);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${pulseScene.id || 'iamedeiros-pulse-scene'}-${new Date().toISOString().slice(0, 10)}.viz.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Projeto .viz salvo');
    };

    const handleAddQuickComponent = (kind: QuickComponentType) => {
        if (kind === 'title-card' || kind === 'progress-timer' || kind === 'social-badge') {
            const cleanTrack = (fileName || pulseScene.name).replace(/\.[^.]+$/, '');
            const newW: HyperFramesWidget =
                kind === 'title-card'
                    ? {
                          id: `hf-title-${Date.now()}`,
                          kind: 'title-card',
                          name: 'Cartão Artista & Música',
                          visible: true,
                          x: 20,
                          y: 13,
                          scale: 1,
                          accentColor: '#22d3ee',
                          primaryText: pulseScene.overrides.customTitle || cleanTrack,
                          secondaryText: pulseScene.overrides.customArtist || 'IAmedeiros Pulse',
                      }
                    : kind === 'progress-timer'
                    ? {
                          id: `hf-prog-${Date.now()}`,
                          kind: 'progress-timer',
                          name: 'Barra de Progresso & Timer',
                          visible: true,
                          x: 50,
                          y: 93,
                          scale: 1,
                          accentColor: '#34d399',
                          primaryText: '',
                          secondaryText: '',
                      }
                    : {
                          id: `hf-badge-${Date.now()}`,
                          kind: 'social-badge',
                          name: 'Selo @Canal',
                          visible: true,
                          x: 88,
                          y: 10,
                          scale: 1,
                          accentColor: '#fde047',
                          primaryText: '@seu.canal',
                          secondaryText: '',
                      };
            setWidgets((prev) => [newW, ...prev]);
            setShowStudioPanel(true);
            setStudioTab('elements');
            showToast(`${newW.name} adicionado ao palco`);
            return;
        }

        // WebGL Pulse `.viz` Components
        let createdId: string | null = null;
        setPulseScene((prev) => {
            const next = clonePulseScene(prev);
            const orbComp = next.compositions[1] || next.compositions[0];
            const rootComp = next.compositions[0];
            const centerIdx = rootComp.elements.findIndex((e) => e.objType === 'Image' && e.role === 'center');
            const insertBeforeCenter = (el: any) => {
                if (centerIdx >= 0) rootComp.elements.splice(centerIdx, 0, el);
                else rootComp.elements.push(el);
            };

            if (
                kind === 'fireworks-burst' ||
                kind === 'dna-helix' ||
                kind === 'matrix-rain' ||
                kind === 'aurora-ribbons'
            ) {
                const map = {
                    'fireworks-burst': 'FireworksBurst',
                    'dna-helix': 'DnaHelix',
                    'matrix-rain': 'MatrixRain',
                    'aurora-ribbons': 'AuroraRibbons',
                } as const;
                const advPart = createAdvancedParticleElement(map[kind], {
                    id: `comp-adv-part-${Date.now()}`,
                });
                createdId = advPart.id;
                insertBeforeCenter(advPart);
            } else if (kind === 'oscilloscope-circle' || kind === 'oscilloscope-line') {
                const isCircle = kind === 'oscilloscope-circle';
                const c1Hex = isCircle ? '#00f2fe' : '#34d399';
                const c2Hex = isCircle ? '#c084fc' : '#22d3ee';
                const osc: PulseBarsElement = {
                    objType: 'Bars',
                    id: `comp-osc-${Date.now()}`,
                    name: isCircle ? 'Osciloscópio Circular 360° (PCM)' : 'Osciloscópio Linear (PCM)',
                    visible: true,
                    blendMode: 'Add',
                    position: isCircle ? [0.5, 0.5] : [0.5, 0.84],
                    anchorX: 'unset',
                    anchorY: 'unset',
                    alignmentPosition: [0.5, 0.5],
                    scaleIsUniform: isCircle,
                    scale: isCircle ? [0.46, 0.46] : [0.84, 0.16],
                    rotation: 0,
                    measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureScale: [{ what: 'Beat', a: isCircle ? 0.05 : 0, b: isCircle ? 0.05 : 0 }],
                    measureRot: [{ what: 'TotalTime', a: isCircle ? 0.025 : 0, b: isCircle ? 0.025 : 0 }],
                    materialColorMode: 'palette',
                    materialPalette: isCircle ? ['#00f2fe', '#c084fc', '#ff2a85'] : ['#34d399', '#22d3ee', '#fef08a'],
                    materialGlow: 1.25,
                    materialOpacity: 0.96,
                    materialHueSpeed: 0.04,
                    audioBand: 'Beat',
                    flipInput: false,
                    heightScale: isCircle ? 3.2 : 4.2,
                    minHeightScale: 0.01,
                    maxHeightScale: 1.0,
                    shapePath: { type: isCircle ? 'Circle' : 'HorizontalLine', radius: 1, gap: 0, sides: 3 },
                    colorBlendOffset: [{ what: 'TotalTime', a: 0.06, b: 0 }],
                    softness: 1,
                    reactionDelay: 0,
                    reactionAccumulatedDelay: 0,
                    audioProviderIndex: 1,
                    segment1: {
                        type: 'Oscilloscope',
                        colorFrom: hexToRgba(c1Hex, 0.96),
                        colorTo: hexToRgba(c2Hex, 0.96),
                        colorFromHex: c1Hex,
                        colorToHex: c2Hex,
                        fixedHeight: 0,
                        barHeightMultiplier: 1,
                        barWidth: 0.62,
                        barWidthAffectedByShape: false,
                        mirror: false,
                        flipEveryOther: false,
                    },
                    segment2: {
                        type: 'None',
                        colorFrom: hexToRgba(c1Hex, 0.96),
                        colorTo: hexToRgba(c2Hex, 0.96),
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
                createdId = osc.id;
                if (isCircle) insertBeforeCenter(osc);
                else rootComp.elements.push(osc);
            } else if (
                kind === 'metaballs-goo' ||
                kind === 'amoeba-blob' ||
                kind === 'gooey-orbiters' ||
                kind === 'synapse-goo'
            ) {
                const gooMap = {
                    'metaballs-goo': 'MetaballsGoo',
                    'amoeba-blob': 'AmoebaBlob',
                    'gooey-orbiters': 'GooeyOrbiters',
                    'synapse-goo': 'SynapseGoo',
                } as const;
                const gooPart = createGooParticlesElement(gooMap[kind], {
                    id: `comp-goo-${Date.now()}`,
                });
                createdId = gooPart.id;
                insertBeforeCenter(gooPart);
            } else if (kind === 'organic-float-particles') {
                const orgPart = createOrganicFloatParticlesElement({
                    id: `comp-organic-float-${Date.now()}`,
                    name: 'Partículas Flutuantes Orgânicas (Névoa)',
                    colorMode: 'palette',
                    palette: ['#a5f3fc', '#6ee7b7', '#d8b4fe', '#f8fafc'],
                    countLimit: 135,
                    particleScale: 3.8,
                    texture: 'internalres:particle_blur01_more',
                    organicDriftStrength: 0.85,
                    organicBreathAmount: 0.7,
                    lifetime: 8.2,
                });
                createdId = orgPart.id;
                insertBeforeCenter(orgPart);
            } else if (kind === 'boiling-particles-ember' || kind === 'boiling-particles-multi') {
                const isEmber = kind === 'boiling-particles-ember';
                const boilPart = createBoilingParticlesElement({
                    id: `comp-boiling-part-${Date.now()}`,
                    name: isEmber
                        ? 'Partículas Fervendo (Brasas / Fogo)'
                        : 'Partículas Fervendo (Multi-Cores)',
                    colorMode: 'palette',
                    palette: isEmber
                        ? ['#fff3b0', '#ffbe0b', '#fb5607', '#ff006e']
                        : ['#00f2fe', '#38bdf8', '#c084fc', '#34d399', '#facc15'],
                    orbitAngularSpeed: isEmber ? 1.32 : -1.18,
                    orbitRiseSpeed: isEmber ? 0.5 : 0.44,
                    orbitRiseHeight: 1.85,
                    orbitSwirlJitter: isEmber ? 0.78 : 0.85,
                    countLimit: 280,
                    particleScale: 2.3,
                    texture: 'internalres:particle_blur01',
                });
                createdId = boilPart.id;
                insertBeforeCenter(boilPart);
            } else if (kind === 'orbit-particles-multi' || kind === 'orbit-particles-single') {
                const isSingle = kind === 'orbit-particles-single';
                const orbPart = createOrbitalParticlesElement({
                    id: `comp-orbit-part-${Date.now()}`,
                    name: isSingle
                        ? 'Partículas Orbe (Cor Única)'
                        : 'Partículas Orbe (Multi-Cores)',
                    colorMode: isSingle ? 'single' : 'palette',
                    palette: isSingle
                        ? ['#ffd60a']
                        : ['#22ff14', '#ffee00', '#ff2a5f', '#00f2fe', '#c084fc'],
                    orbitAngularSpeed: isSingle ? -1.28 : 1.42,
                    trailLength: 0.18,
                    countLimit: 200,
                });
                createdId = orbPart.id;
                insertBeforeCenter(orbPart);
            } else if (
                kind === 'capsule-ring-bars' ||
                kind === 'peak-hold-bars' ||
                kind === 'dual-mirror-bars'
            ) {
                const isCap = kind === 'capsule-ring-bars';
                const isPeak = kind === 'peak-hold-bars';
                const c1Hex = isCap ? '#00f2fe' : isPeak ? '#34d399' : '#38bdf8';
                const c2Hex = isCap ? '#e879f9' : isPeak ? '#facc15' : '#f472b6';
                const segType = isCap ? 'CapsuleBars' : isPeak ? 'PeakBars' : 'DualMirrorBars';
                const wave: PulseBarsElement = {
                    objType: 'Bars',
                    id: `comp-adv-bars-${Date.now()}`,
                    name: isCap
                        ? 'Anel Barras Cápsula 360°'
                        : isPeak
                        ? 'Barras Peak-Hold Flutuantes'
                        : 'Barras Espelhadas Duplas',
                    visible: true,
                    blendMode: 'Add',
                    position: [0.5, 0.5],
                    anchorX: 'unset',
                    anchorY: 'unset',
                    alignmentPosition: [0.5, 0.5],
                    scaleIsUniform: true,
                    scale: isCap || isPeak ? [0.402, 0.402] : [0.55, 0.55],
                    rotation: 0,
                    measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureScale: [{ what: 'Beat', a: 0.08, b: 0.08 }],
                    measureRot: [{ what: 'TotalTime', a: isPeak ? 0.02 : -0.022, b: isPeak ? 0.02 : -0.022 }],
                    materialColorMode: 'palette',
                    materialPalette: isCap
                        ? ['#00f2fe', '#a855f7', '#ff2a85', '#ffbe0b']
                        : isPeak
                        ? ['#34d399', '#22d3ee', '#facc15', '#c084fc']
                        : ['#38bdf8', '#f472b6', '#22d3ee'],
                    materialGlow: 1.15,
                    materialOpacity: 0.96,
                    materialHueSpeed: 0.03,
                    flipInput: false,
                    heightScale: isCap || isPeak ? 4.4 : 2.1,
                    minHeightScale: isCap ? 0.01 : 0.007,
                    maxHeightScale: 1.0,
                    shapePath: { type: 'Circle', radius: 1, gap: 0, sides: 3 },
                    colorBlendOffset: [{ what: 'TotalTime', a: 0.04, b: 0 }],
                    softness: 1,
                    reactionDelay: 0,
                    reactionAccumulatedDelay: 1,
                    audioProviderIndex: 1,
                    segment1: {
                        type: segType,
                        colorFrom: hexToRgba(c1Hex, 0.96),
                        colorTo: hexToRgba(c2Hex, 0.96),
                        colorFromHex: c1Hex,
                        colorToHex: c2Hex,
                        fixedHeight: 0,
                        barHeightMultiplier: 1,
                        barWidth: isCap ? 0.6 : isPeak ? 0.56 : 0.42,
                        barWidthAffectedByShape: true,
                        mirror: false,
                        flipEveryOther: false,
                    },
                    segment2: {
                        type: 'None',
                        colorFrom: hexToRgba(c1Hex, 0.96),
                        colorTo: hexToRgba(c2Hex, 0.96),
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
                createdId = wave.id;
                orbComp.elements.unshift(wave);
            } else if (kind === 'morph-wave' || kind === 'radial-bars' || kind === 'triangle-bars') {
                const isBars = kind === 'radial-bars';
                const isTri = kind === 'triangle-bars';
                const c1Hex = isTri ? '#34d399' : isBars ? '#22d3ee' : '#00f2fe';
                const c2Hex = isTri ? '#facc15' : isBars ? '#a855f7' : '#a3ff00';
                const c1 = hexToRgba(c1Hex, 0.95);
                const c2 = hexToRgba(c2Hex, 0.95);
                const wave: PulseBarsElement = {
                    objType: 'Bars',
                    id: `comp-bars-${Date.now()}`,
                    name: isTri
                        ? 'Triângulo Neon SharpBars'
                        : isBars
                        ? 'Anel de Barras Radiais'
                        : `Nova Onda Morph #${orbComp.elements.length + 1}`,
                    visible: true,
                    blendMode: 'Add',
                    position: [0.5, 0.5],
                    anchorX: 'unset',
                    anchorY: 'unset',
                    alignmentPosition: [0.5, 0.5],
                    scaleIsUniform: true,
                    scale: isTri ? [0.46, 0.46] : isBars ? [0.405, 0.405] : [0.376, 0.376],
                    rotation: ((orbComp.elements.length * 65) % 360) / 360,
                    measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureScale: [{ what: 'Beat', a: 0.085, b: 0.085 }],
                    measureRot: [{ what: 'TotalTime', a: isTri ? -0.02 : 0.03, b: isTri ? -0.02 : 0.03 }],
                    flipInput: false,
                    heightScale: isTri ? 3.5 : isBars ? 3.8 : 5.2,
                    minHeightScale: isBars || isTri ? 0.005 : 0.015,
                    maxHeightScale: 1.0,
                    shapePath: isTri
                        ? { type: 'SidedPolygon', radius: 1, gap: 0, sides: 3 }
                        : { type: 'Circle', radius: 1, gap: 0, sides: 3 },
                    colorBlendOffset: [{ what: 'TotalTime', a: 0.05, b: 0 }],
                    softness: isTri ? 1 : isBars ? 2 : 15,
                    reactionDelay: 1,
                    reactionAccumulatedDelay: isBars || isTri ? 0 : 3,
                    audioProviderIndex: 1,
                    segment1: {
                        type: isTri ? 'SharpBars' : isBars ? 'RoundBars' : 'Line',
                        colorFrom: c1,
                        colorTo: c2,
                        colorFromHex: c1Hex,
                        colorToHex: c2Hex,
                        fixedHeight: 0,
                        barHeightMultiplier: 1,
                        barWidth: 0.62,
                        barWidthAffectedByShape: true,
                        mirror: false,
                        flipEveryOther: false,
                    },
                    segment2: {
                        type: 'None',
                        colorFrom: c1,
                        colorTo: c2,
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
                createdId = wave.id;
                orbComp.elements.unshift(wave);
            } else if (kind === 'bottom-spectrum') {
                const c1 = hexToRgba('#22d3ee', 0.9);
                const c2 = hexToRgba('#34d399', 0.9);
                const spec: PulseBarsElement = {
                    objType: 'Bars',
                    id: `comp-bottom-spec-${Date.now()}`,
                    name: 'Espectro Linear de Rodapé',
                    visible: true,
                    blendMode: 'Add',
                    position: [0.5, 0.985],
                    anchorX: 'unset',
                    anchorY: 'unset',
                    alignmentPosition: [0.5, 0.5],
                    scaleIsUniform: false,
                    scale: [0.92, 0.12],
                    rotation: 0,
                    measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
                    flipInput: false,
                    heightScale: 3.4,
                    minHeightScale: 0.003,
                    maxHeightScale: 0.25,
                    shapePath: { type: 'HorizontalLine', radius: 1, gap: 0, sides: 3 },
                    colorBlendOffset: [{ what: 'Nothing', a: 0, b: 0 }],
                    softness: 2,
                    reactionDelay: 0,
                    reactionAccumulatedDelay: 1,
                    audioProviderIndex: 1,
                    segment1: {
                        type: 'RoundBars',
                        colorFrom: c1,
                        colorTo: c2,
                        colorFromHex: '#22d3ee',
                        colorToHex: '#34d399',
                        fixedHeight: 0,
                        barHeightMultiplier: 1,
                        barWidth: 0.58,
                        barWidthAffectedByShape: false,
                        mirror: false,
                        flipEveryOther: false,
                    },
                    segment2: {
                        type: 'None',
                        colorFrom: c1,
                        colorTo: c2,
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
                createdId = spec.id;
                rootComp.elements.push(spec);
            } else if (kind === 'particles-3d') {
                const part: PulseParticlesElement = {
                    objType: 'Particles',
                    id: `comp-particles-${Date.now()}`,
                    name: 'Partículas 3D Vórtice',
                    visible: true,
                    blendMode: 'Add',
                    position: [0.5, 0.5],
                    anchorX: 'unset',
                    anchorY: 'unset',
                    alignmentPosition: [0.5, 0.5],
                    scaleIsUniform: false,
                    scale: [0.75, 0.75],
                    rotation: 0,
                    measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureScale: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
                    customImage: 'internalres:particle_circle_blur4',
                    color: { r: 1, g: 1, b: 1, a: 0.9 },
                    countLimit: 320,
                    particleScale: 2.5,
                    spawnTime: 0.02,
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
                    measureOverallSpeed: [{ what: 'Beat', a: 1.6, b: 1.6 }],
                    speed: 95,
                    speedRandom: 50,
                    trailLength: 0,
                    colorFrom: hexToRgba('#fde047', 0.92),
                    colorTo: hexToRgba('#22d3ee', 0.45),
                    lifetime: 5.0,
                    fadeInAndOutTime: 0.35,
                    gravity: [0, 0],
                    velocityAngle: true,
                    sizeAspectRatio: 1,
                    startSize: 0.6,
                    fadeInSize: 1.8,
                    endSize: 0.9,
                    endSizeRandom: 1.5,
                    sideSineWaveFreq: 1.6,
                    sideSineWaveFreqRandom: 1.2,
                    sideSineWaveMag: 0.5,
                    sideSineWaveMagRandom: 0.3,
                    forceField: 'Vortex',
                    nearCameraFadeOutDistance: 45,
                };
                createdId = part.id;
                const blurIdx = rootComp.elements.findIndex((e) => e.objType === 'BlurEffect');
                if (blurIdx >= 0) rootComp.elements.splice(blurIdx, 0, part);
                else rootComp.elements.push(part);
            } else if (kind === 'beat-flare' || kind === 'custom-image-overlay') {
                const isFlare = kind === 'beat-flare';
                const imgLayer: PulseImageElement = {
                    objType: 'Image',
                    id: `comp-img-${Date.now()}`,
                    name: isFlare ? 'Lens Flare de Grave' : 'Camada de Imagem / Textura',
                    role: 'overlay',
                    visible: true,
                    blendMode: isFlare ? 'Add' : 'Screen',
                    position: [0.5, 0.5],
                    anchorX: 'unset',
                    anchorY: 'unset',
                    alignmentPosition: [0.5, 0.5],
                    scaleIsUniform: true,
                    scale: isFlare ? [0.65, 0.65] : [0.52, 0.52],
                    rotation: 0,
                    measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureScale: [{ what: 'Beat', a: isFlare ? 0.45 : 0.12, b: isFlare ? 0.45 : 0.12 }],
                    measureRot: [{ what: 'TotalTime', a: 0.02, b: 0.02 }],
                    customImage: isFlare ? 'internalres:lens_flare' : 'internalres:rainbow128',
                    color: isFlare
                        ? { r: 1, g: 0.85, b: 0.35, a: 0.55 }
                        : { r: 0.25, g: 0.95, b: 1, a: 0.45 },
                    colorTo: { r: 0.2, g: 1, b: 0.6, a: 0.85 },
                    measureColorBlend: [{ what: 'Beat', a: 1, b: 1 }],
                    saturation: [{ what: 'Constant', a: 1, b: 1 }],
                    keepAspectRatio: true,
                    keepAspectRatioAndCropToFit: false,
                    blurredBorder: false,
                    blurEnabled: false,
                    blurDivider: 4,
                    blurRadius: 4,
                    shape: isFlare
                        ? { type: 'None', radius: 1, gap: 0, sides: 3 }
                        : { type: 'Circle', radius: 1, gap: 0, sides: 3 },
                    maskImage: '',
                    maskMode: 'Transparency',
                    generatedAlbumArtHintForceGen: false,
                    generatedAlbumArtColor: { r: 0, g: 0, b: 0, a: 1 },
                };
                createdId = imgLayer.id;
                if (isFlare) rootComp.elements.push(imgLayer);
                else insertBeforeCenter(imgLayer);
            } else if (kind === 'rgb-split-fx') {
                const rgbFx: PulseRgbSplitEffectElement = {
                    objType: 'RgbSplitEffect',
                    id: `comp-rgbsplit-${Date.now()}`,
                    name: 'Aberração RGB Split no Grave',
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
                    color: { r: 1, g: 1, b: 1, a: 0.72 },
                    targetImage: 'composition:1',
                    showUnblurredContent: false,
                    showUnblurredContentUnder: false,
                    splitMultiplier: [{ what: 'Constant', a: 0.85, b: 0.85 }],
                    splitAmount: [{ what: 'BeatRandomShake', a: 0.45, b: 0.45 }],
                    splitColor0: hexToRgba('#ff0055', 1),
                    splitColor1: hexToRgba('#00ff88', 1),
                    splitColor2: hexToRgba('#00d2ff', 1),
                };
                createdId = rgbFx.id;
                insertBeforeCenter(rgbFx);
            } else if (kind === 'motion-blur-fx') {
                const mbFx: PulseMotionBlurEffectElement = {
                    objType: 'MotionBlurEffect',
                    id: `comp-mblur-${Date.now()}`,
                    name: 'Motion Blur Radial Zoom',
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
                    color: { r: 1, g: 0.92, b: 0.45, a: 0.65 },
                    targetImage: 'composition:1',
                    showUnblurredContent: false,
                    showUnblurredContentUnder: false,
                    blurAmountMultiplier: [{ what: 'Constant', a: 0.95, b: 0.95 }],
                    motionSource: 'Manual',
                    posBlurAmount: [{ what: 'Constant', a: 0.5, b: 0.5 }],
                    scaleBlurAmount: [{ what: 'Constant', a: 0.35, b: 0.35 }],
                    relativeMotionMode: true,
                };
                createdId = mbFx.id;
                insertBeforeCenter(mbFx);
            } else if (kind === 'mirror-kaleidoscope') {
                const mirFx: PulseMirrorEffectElement = {
                    objType: 'MirrorEffect',
                    id: `comp-mirror-${Date.now()}`,
                    name: 'Espelho Caleidoscópio 4x',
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
                    targetImage: 'composition:1',
                    mirrorMode: 'HorizontalAndVertical',
                    flipMirror: false,
                    color: { r: 1, g: 1, b: 1, a: 0.35 },
                };
                createdId = mirFx.id;
                insertBeforeCenter(mirFx);
            } else if (kind === 'dynamic-text-viz') {
                next.overrides.showTextElements = true;
                const txtEl: PulseTextElement = {
                    objType: 'Text',
                    id: `comp-text-${Date.now()}`,
                    name: 'Texto Dinâmico GPU',
                    visible: true,
                    blendMode: 'Alpha',
                    position: [0.5, 0.12],
                    anchorX: 'unset',
                    anchorY: 'unset',
                    alignmentPosition: [0.5, 0.5],
                    scaleIsUniform: true,
                    scale: [1, 1],
                    rotation: 0,
                    measurePos: [{ what: 'Nothing', a: 0, b: 0 }],
                    measureScale: [{ what: 'Beat', a: 0.06, b: 0.06 }],
                    measureRot: [{ what: 'Nothing', a: 0, b: 0 }],
                    text: next.overrides.customTitle || cleanTrackTitle || 'IAmedeiros Pulse',
                    color: hexToRgba('#fde047', 0.96),
                    fontSize: 34,
                };
                createdId = txtEl.id;
                rootComp.elements.push(txtEl);
            }

            return next;
        });

        setShowStudioPanel(true);
        setStudioTab('elements');
        if (createdId) setExpandedElemId(createdId);
        showToast('Componente individual adicionado e aberto em Camadas');
    };

    const handleInsertPresetComponent = (presetId: string, componentUid: string) => {
        setPulseScene((prev) => {
            const res = insertIndividualPresetComponent(prev, presetId, componentUid);
            if (!res) return prev;
            setExpandedElemId(res.insertedId);
            return res.scene;
        });
        setShowStudioPanel(true);
        setStudioTab('elements');
        showToast('Elemento extraído do preset e aberto para edição individual');
    };

    const handleMergePreset = (presetId: string) => {
        setPulseScene((prev) => {
            const res = mergePresetLayersIntoScene(prev, presetId);
            if (!res) return prev;
            return res.scene;
        });
        setShowStudioPanel(true);
        setStudioTab('elements');
        showToast('Camadas do preset mescladas na cena ativa');
    };

    const flashStageIcon = useCallback((kind: 'play' | 'pause' | 'restart') => {
        setStageFlash(kind);
        if (stageFlashTimerRef.current) window.clearTimeout(stageFlashTimerRef.current);
        stageFlashTimerRef.current = window.setTimeout(() => {
            setStageFlash(null);
        }, 550);
    }, []);

    const togglePlay = useCallback(
        (withFlash = false) => {
            if (isHeadless) return;
            audioEngine.resume();

            const media = mediaType === 'video' ? videoRef.current : audioRef.current;
            if (!media || !media.src) {
                if (withFlash) flashStageIcon('play');
                handlePlayOfflineDemo();
                return;
            }

            if (media.paused) {
                if (withFlash) flashStageIcon('play');
                media
                    .play()
                    .then(() => setIsPlaying(true))
                    .catch((err) => console.warn('Playback error:', err));
            } else {
                if (withFlash) flashStageIcon('pause');
                media.pause();
                setIsPlaying(false);
            }
        },
        [isHeadless, audioEngine, mediaType, flashStageIcon]
    );

    const restartTrack = useCallback(() => {
        if (isHeadless) return;
        const media = mediaType === 'video' ? videoRef.current : audioRef.current;
        if (media && media.src) {
            media.currentTime = 0;
        }
        setCurrentTime(0);
        audioEngine.resetState();
        (window as any).resetVisualSimulation?.();
        flashStageIcon('restart');
        showToast('Música reiniciada do início (0:00)');
    }, [isHeadless, mediaType, audioEngine, flashStageIcon, showToast]);

    const seekToTime = useCallback(
        (sec: number) => {
            const media = mediaType === 'video' ? videoRef.current : audioRef.current;
            if (media && Number.isFinite(sec)) {
                media.currentTime = Math.max(0, Math.min(media.duration || sec, sec));
                setCurrentTime(media.currentTime);
            }
        },
        [mediaType]
    );

    const toggleFullscreen = useCallback(async () => {
        if (!isFullscreen) {
            setIsFullscreen(true);
            setFsHudVisible(true);
            try {
                if (!document.fullscreenElement) {
                    await document.documentElement.requestFullscreen();
                }
            } catch {
                // Falls back gracefully to full-window immersive theater mode
            }
        } else {
            setIsFullscreen(false);
            try {
                if (document.fullscreenElement) {
                    await document.exitFullscreen();
                }
            } catch {
                // ignore
            }
        }
    }, [isFullscreen]);

    // Keyboard shortcuts: `Space` = Play/Pause, `R` = Restart, `F` = Fullscreen, `Esc` = Exit Fullscreen
    useEffect(() => {
        if (isHeadless) return;
        const onKey = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.code === 'Space') {
                e.preventDefault();
                togglePlay(true);
            } else if (e.key === 'r' || e.key === 'R') {
                e.preventDefault();
                restartTrack();
            } else if (e.key === 'f' || e.key === 'F') {
                e.preventDefault();
                void toggleFullscreen();
            } else if (e.key === 'Escape' && isFullscreen) {
                setIsFullscreen(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isHeadless, togglePlay, restartTrack, toggleFullscreen, isFullscreen]);

    const handleFullscreenMouseMove = () => {
        if (!isFullscreen) return;
        setFsHudVisible(true);
        if (fsTimerRef.current) window.clearTimeout(fsTimerRef.current);
        fsTimerRef.current = window.setTimeout(() => {
            setFsHudVisible(false);
        }, 2300);
    };

    const handleExportClick = () => {
        const hasMedia = !!audioFile || !!audioRef.current?.src || !!videoRef.current?.src;
        if (!hasMedia) {
            setShowStudioPanel(true);
            setStudioTab('media');
            showToast('Carregue sua música (ou clique em Batida Demo) antes de exportar');
            return;
        }
        setShowExportModal(true);
    };

    const onStartExport = async (settings: ExportSettings) => {
        if (settings.exportEngine === 'browser') {
            await startBrowserExport({
                audioFile,
                pulseScene,
                bgImage: activeBgImage,
                logoImage,
                width: settings.width,
                height: settings.height,
                fps: settings.fps,
                startTime: settings.startTime,
                duration: settings.duration,
                videoBitrate: settings.videoBitrate,
                audioBitrate: settings.audioBitrate,
                includeAudio: settings.includeAudio,
                filename: settings.filename || 'iamedeiros_pulse_export',
            });
            return;
        }

        startServerExport({
            audioFile,
            config: {
                pulseScene,
                bgImage: activeBgImage,
                logoImage,
                widgets,
            },
            width: settings.width,
            height: settings.height,
            fps: settings.fps,
            startTime: settings.startTime,
            duration: settings.duration,
            qualityProfile: settings.qualityProfile,
            videoBitrate: settings.videoBitrate,
            audioBitrate: settings.audioBitrate,
            includeAudio: settings.includeAudio,
            filename: settings.filename || 'iamedeiros_pulse_export',
        });
    };

    const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
    const cleanTrackTitle = (fileName || pulseScene.name).replace(/\.[^.]+$/, '');

    // HEADLESS RENDER VIEW: Pure Full-Bleed Composition Stage (WebGL + HyperFrames DOM)
    if (isHeadless) {
        return (
            <div
                data-composition-id="iamedeiros-pulse-headless-root"
                className="w-screen h-screen bg-black overflow-hidden relative"
            >
                <VisualizerCanvas
                    audioEngine={audioEngine}
                    pulseScene={pulseScene}
                    bgImage={activeBgImage}
                    bgVideoElement={bgVideo}
                    logoImage={logoImage}
                    isPlaying={true}
                    duration={duration || 180}
                    isHeadless={true}
                />
                <HyperFramesOverlayStage
                    currentTime={currentTime}
                    duration={duration || 180}
                    beat={liveBeat}
                    stageHeight={stageHeight}
                    karaoke={disabledKaraoke}
                    widgets={widgets}
                    trackTitle={pulseScene.overrides.customTitle || cleanTrackTitle}
                    trackArtist={pulseScene.overrides.customArtist || ''}
                />
            </div>
        );
    }

    return (
        <div
            onMouseMove={handleFullscreenMouseMove}
            className="w-screen h-screen bg-[#060911] text-slate-100 flex flex-col overflow-hidden font-sans selection:bg-cyan-500/30"
        >
            {/* =================================================================
                ZONE 1: TOP STUDIO HEADER BAR (Jakob's Law & Clear Action Hierarchy)
               ================================================================= */}
            {!isFullscreen && (
                <header className="h-13 shrink-0 px-4 bg-[#080c15] border-b border-white/10 flex items-center justify-between gap-3 z-40">
                    {/* Left: Brand & Project Status */}
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="flex items-center gap-2 shrink-0">
                            <img
                                src="/defaults/iamedeiros-logo.png"
                                alt="IAmedeiros Pulse"
                                className="w-6 h-6 rounded-md object-cover border border-emerald-400/35 shadow-[0_0_10px_rgba(52,211,153,0.3)]"
                            />
                            <span className="text-xs font-extrabold tracking-wider uppercase text-white">
                                IAmedeiros <span className="text-emerald-400">Pulse</span>
                            </span>
                            <span
                                className={clsx(
                                    'w-2 h-2 rounded-full transition-shadow',
                                    isPlaying
                                        ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]'
                                        : 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]'
                                )}
                                title={isPlaying ? 'Reproduzindo' : 'Pronto / Offline'}
                            />
                        </div>

                        <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-400 truncate border-l border-white/10 pl-3">
                            <span className="truncate max-w-[240px] text-slate-200 font-medium">
                                {pulseScene.name}
                            </span>
                        </div>
                    </div>

                    {/* Center: Stage Aspect Ratio, Quick Component Adder & Fullscreen */}
                    <div className="flex items-center gap-2">
                        <div
                            className="hidden md:flex items-center bg-black/45 p-0.5 rounded-xl border border-white/10"
                            title="Proporção do Palco"
                        >
                            {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
                                <button
                                    key={ratio}
                                    onClick={() => handleChangeAspectPreset(ratio)}
                                    className={clsx(
                                        'px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors',
                                        aspectPreset === ratio
                                            ? 'bg-white/15 text-white'
                                            : 'text-slate-400 hover:text-white'
                                    )}
                                >
                                    {ratio}
                                </button>
                            ))}
                        </div>

                        <button
                            onClick={() => setShowAddComponentModal(true)}
                            className="px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/12 text-xs font-bold text-white flex items-center gap-1.5 transition-all"
                            title="Adicionar nova onda, partículas ou componente ao preview"
                        >
                            <Plus size={14} className="text-cyan-400" />
                            <span>Adicionar Componente</span>
                        </button>

                        <button
                            onClick={toggleFullscreen}
                            className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-slate-300 hover:text-white transition-colors"
                            title="Modo Tela Cheia (Atalho: F)"
                        >
                            <Maximize2 size={15} />
                        </button>
                    </div>

                    {/* Right: Inspector Toggle & Primary Export CTA */}
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            onClick={() => setShowStudioPanel(!showStudioPanel)}
                            className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-slate-300 hover:text-white transition-colors"
                            title={showStudioPanel ? 'Ocultar Painel Lateral' : 'Mostrar Painel Lateral'}
                        >
                            {showStudioPanel ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
                        </button>

                        <button
                            onClick={handleExportClick}
                            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-lg shadow-cyan-500/20 transition-all"
                        >
                            <Download size={14} />
                            <span>{isExporting ? `${Math.round(exportProgress)}%` : 'Exportar Vídeo'}</span>
                        </button>
                    </div>
                </header>
            )}

            {/* Toast Notification */}
            {toastMessage && (
                <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[130] px-4 py-2 rounded-full bg-[#0b1322]/95 backdrop-blur-xl border border-cyan-400/35 text-cyan-100 text-xs font-semibold shadow-2xl">
                    {toastMessage}
                </div>
            )}

            {/* =================================================================
                ZONE 2: DEDICATED WORKSPACE (Centered Stage + Docked Right Inspector)
               ================================================================= */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
                {/* Left/Center Column: Preview Stage + Directly Coupled Transport Bar */}
                <main className="flex-1 min-w-0 flex flex-col bg-[#05070e] relative overflow-hidden">
                    {/* Stage Viewport */}
                    <div
                        className={clsx(
                            'flex-1 min-h-0 flex items-center justify-center overflow-hidden relative',
                            isFullscreen ? 'p-0 bg-black' : 'p-3 sm:p-5'
                        )}
                    >
                        <div
                            ref={stageBoxRef}
                            onClick={() => togglePlay(true)}
                            title={
                                isPlaying
                                    ? 'Clique na tela para Pausar (Espaço)'
                                    : 'Clique na tela para Reproduzir (Espaço)'
                            }
                            className={clsx(
                                'relative overflow-hidden bg-black transition-all duration-200 cursor-pointer group/stage',
                                isFullscreen
                                    ? 'w-full h-full'
                                    : aspectPreset === '16:9'
                                    ? 'w-full max-h-full aspect-video rounded-xl border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.85)]'
                                    : aspectPreset === '9:16'
                                    ? 'h-full max-w-full aspect-[9/16] rounded-xl border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.85)]'
                                    : 'h-full max-w-full aspect-square rounded-xl border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.85)]'
                            )}
                        >
                            <VisualizerCanvas
                                audioEngine={audioEngine}
                                pulseScene={pulseScene}
                                bgImage={activeBgImage}
                                bgVideoElement={bgLoopVideo || bgVideo}
                                logoImage={logoImage}
                                isPlaying={isPlaying}
                                duration={duration || 180}
                                isHeadless={false}
                                onFrameTick={handleLiveFrameTick}
                            />

                            <HyperFramesOverlayStage
                                currentTime={currentTime}
                                duration={duration || 180}
                                beat={liveBeat}
                                stageHeight={stageHeight}
                                karaoke={disabledKaraoke}
                                widgets={widgets}
                                trackTitle={pulseScene.overrides.customTitle || cleanTrackTitle}
                                trackArtist={pulseScene.overrides.customArtist || ''}
                            />

                            {/* Transient Center Play/Pause/Restart Ripple Badge on Click */}
                            {stageFlash && (
                                <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-30">
                                    <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-2xl animate-ping-once transition-transform scale-105">
                                        {stageFlash === 'play' ? (
                                            <Play size={28} fill="currentColor" className="ml-1 text-cyan-300" />
                                        ) : stageFlash === 'pause' ? (
                                            <Pause size={28} fill="currentColor" className="text-amber-200" />
                                        ) : (
                                            <RotateCcw size={26} className="text-emerald-300" />
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Subtle hint pill on hover when paused */}
                            {!isPlaying && !stageFlash && (
                                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[10.5px] font-semibold text-slate-200 opacity-0 group-hover/stage:opacity-100 transition-opacity z-20 flex items-center gap-1.5">
                                    <Play size={11} fill="currentColor" className="text-cyan-300" />
                                    Clique na tela para reproduzir
                                </div>
                            )}
                        </div>

                        {/* Floating Immersive HUD in Fullscreen Mode (Auto-hides when mouse stops) */}
                        {isFullscreen && (
                            <div
                                className={clsx(
                                    'fixed bottom-6 left-1/2 -translate-x-1/2 w-[min(780px,92vw)] px-4 py-3 rounded-2xl bg-[#080c16]/88 backdrop-blur-xl border border-white/15 shadow-2xl flex items-center gap-3 z-50 transition-opacity duration-300',
                                    fsHudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                                )}
                            >
                                <button
                                    onClick={restartTrack}
                                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center shrink-0 transition-colors"
                                    title="Reiniciar música (R)"
                                >
                                    <RotateCcw size={14} />
                                </button>
                                <button
                                    onClick={() => togglePlay(false)}
                                    className="w-9 h-9 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center shrink-0 hover:brightness-110"
                                >
                                    {isPlaying ? (
                                        <Pause size={16} fill="currentColor" />
                                    ) : (
                                        <Play size={16} fill="currentColor" className="ml-0.5" />
                                    )}
                                </button>
                                <span className="text-xs font-mono text-cyan-300 tabular-nums">
                                    {formatTime(currentTime)}
                                </span>
                                <div
                                    className="relative flex-1 h-2 bg-white/15 rounded-full cursor-pointer overflow-hidden"
                                    onClick={(e) => {
                                        if (!duration) return;
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                                        seekToTime(pct * duration);
                                    }}
                                >
                                    <div
                                        className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 rounded-full"
                                        style={{ width: `${progressPct}%` }}
                                    />
                                </div>
                                <span className="text-xs font-mono text-slate-400 tabular-nums">
                                    {formatTime(duration)}
                                </span>
                                <button
                                    onClick={toggleFullscreen}
                                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center gap-1.5 shrink-0"
                                >
                                    <Minimize2 size={14} />
                                    Sair (Esc)
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Directly Coupled Player Transport Bar (Norman #2: Proximity — Only Playback Controls Here!) */}
                    {!isFullscreen && (
                        <footer className="h-14 shrink-0 px-4 bg-[#080c15] border-t border-white/10 flex items-center gap-3">
                            {/* Play / Pause & Loop */}
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    onClick={() => togglePlay(false)}
                                    className="w-9 h-9 rounded-full bg-gradient-to-br from-cyan-400 to-emerald-400 text-slate-950 flex items-center justify-center hover:brightness-110 active:scale-95 transition-all shadow-md shadow-cyan-500/20"
                                    title={isPlaying ? 'Pausar (Espaço)' : 'Reproduzir (Espaço)'}
                                >
                                    {isPlaying ? (
                                        <Pause size={16} fill="currentColor" />
                                    ) : (
                                        <Play size={16} fill="currentColor" className="ml-0.5" />
                                    )}
                                </button>

                                <button
                                    onClick={restartTrack}
                                    className="p-2 rounded-lg border text-slate-300 bg-white/[0.04] border-white/8 hover:text-white hover:bg-white/10 transition-colors"
                                    title="Reiniciar música do início (R)"
                                >
                                    <RotateCcw size={14} />
                                </button>

                                <button
                                    onClick={() => setIsLooping(!isLooping)}
                                    className={clsx(
                                        'p-2 rounded-lg border transition-colors',
                                        isLooping
                                            ? 'text-cyan-300 bg-cyan-500/15 border-cyan-400/35'
                                            : 'text-slate-400 bg-white/[0.04] border-white/8 hover:text-white'
                                    )}
                                    title="Repetir faixa (Loop)"
                                >
                                    <Repeat size={14} />
                                </button>
                            </div>

                            {/* Time & Interactive Scrubber with Karaoke Markers */}
                            <span className="text-xs font-mono text-cyan-300 w-12 text-right tabular-nums shrink-0">
                                {formatTime(currentTime)}
                            </span>

                            <div
                                className="relative flex-1 h-2.5 bg-white/10 rounded-full cursor-pointer overflow-hidden group"
                                onClick={(e) => {
                                    if (!duration) return;
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                                    seekToTime(pct * duration);
                                }}
                            >
                                <div
                                    className="relative h-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300 rounded-full"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>

                            <span className="text-xs font-mono text-slate-400 w-12 tabular-nums shrink-0">
                                {formatTime(duration)}
                            </span>

                            {/* Volume & Fullscreen */}
                            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-white/10 shrink-0">
                                <button
                                    onClick={() => setIsMuted(!isMuted)}
                                    className="p-1.5 text-slate-300 hover:text-white rounded-lg"
                                    title={isMuted ? 'Ativar Som' : 'Silenciar Preview'}
                                >
                                    {isMuted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                                </button>
                                <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    value={isMuted ? 0 : volume}
                                    onChange={(e) => {
                                        setVolume(Number(e.target.value));
                                        setIsMuted(false);
                                    }}
                                    className="w-18 h-1 bg-white/15 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                                />
                                <button
                                    onClick={toggleFullscreen}
                                    className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10"
                                    title="Tela Cheia (F)"
                                >
                                    <Maximize2 size={15} />
                                </button>
                            </div>
                        </footer>
                    )}
                </main>

                {/* Right Docked Contextual Inspector (Never overlaps the video canvas!) */}
                {!isFullscreen && showStudioPanel && (
                    <PulseStudioPanel
                        activeTab={studioTab}
                        setActiveTab={setStudioTab}
                        scene={pulseScene}
                        setScene={setPulseScene}
                        activePresetId={activePresetId}
                        onSelectPreset={handleSelectPreset}
                        onMergePreset={handleMergePreset}
                        onQuickAddOrbitParticles={() => handleAddQuickComponent('orbit-particles-multi')}
                        onQuickAddBoilingParticles={() => handleAddQuickComponent('boiling-particles-ember')}
                        onQuickAddOrganicParticles={() => handleAddQuickComponent('organic-float-particles')}
                        expandedElemId={expandedElemId}
                        setExpandedElemId={setExpandedElemId}
                        onImportVizFile={handleImportVizFile}
                        onExportSceneJson={handleExportSceneJson}
                        onOpenAddComponent={() => setShowAddComponentModal(true)}
                        fileName={fileName}
                        aspectPreset={aspectPreset}
                        setAspectPreset={handleChangeAspectPreset}
                        bgImage={activeBgImage}
                        bgVideoUrl={bgLoopVideoUrl}
                        hasDedicatedBgForAspect={hasDedicatedBgForAspect}
                        onCopyBgToAllAspects={onCopyBgToAllAspects}
                        logoImage={logoImage}
                        onUploadAudio={loadMediaFile}
                        onPlayOfflineDemo={handlePlayOfflineDemo}
                        onUploadBg={onUploadBg}
                        onRemoveBg={onRemoveBg}
                        onUploadLogo={onUploadLogo}
                        onRemoveLogo={onRemoveLogo}
                        widgets={widgets}
                        setWidgets={setWidgets}
                    />
                )}
            </div>

            {/* Modals */}
            <AddComponentModal
                isOpen={showAddComponentModal}
                onClose={() => setShowAddComponentModal(false)}
                onAdd={handleAddQuickComponent}
                onInsertPresetComponent={handleInsertPresetComponent}
                onMergePreset={handleMergePreset}
            />

            <ExportSettingsModal
                isOpen={showExportModal}
                onClose={() => !isExporting && setShowExportModal(false)}
                onStartExport={onStartExport}
                onCancelExport={cancelBrowserExport}
                browserExportSupported={browserExportSupported}
                isExporting={isExporting}
                progress={exportProgress}
                status={exportStatus}
                renderInfo={renderInfo}
                trackDuration={duration}
                currentTime={currentTime}
                aspectPreset={aspectPreset}
            />

            {/* Hidden Media Elements — Manual loop in onEnded avoids Chromium EOF Range overshoot */}
            <video
                ref={videoRef}
                playsInline
                preload="auto"
                className="hidden"
                onPlay={() => {
                    audioEngine.bindLiveMediaElement(videoRef.current);
                    audioEngine.resume();
                    setIsPlaying(true);
                }}
                onEnded={() => {
                    if (isLooping && videoRef.current) {
                        videoRef.current.currentTime = 0;
                        videoRef.current.play().catch(() => {});
                    } else {
                        setIsPlaying(false);
                    }
                }}
            />
            <audio
                ref={audioRef}
                preload="auto"
                onPlay={() => {
                    audioEngine.bindLiveMediaElement(audioRef.current);
                    audioEngine.resume();
                    setIsPlaying(true);
                }}
                onEnded={() => {
                    if (isLooping && audioRef.current) {
                        audioRef.current.currentTime = 0;
                        audioRef.current.play().catch(() => {});
                    } else {
                        setIsPlaying(false);
                    }
                }}
            />
        </div>
    );
}

export default App;
