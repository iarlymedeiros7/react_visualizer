import { useEffect, useState } from 'react';
import { Check, Cpu, Download, Film, Music, Scissors, Server, VolumeX, X } from 'lucide-react';
import { clsx } from 'clsx';
import type { RenderInfo } from '../hooks/useServerExport';

export interface ExportSettings {
    width: number;
    height: number;
    fps: number;
    startTime: number;
    duration: number;
    useCustomRange: boolean;
    qualityProfile: 'draft' | 'looks' | 'delivery';
    videoBitrate: number;
    audioBitrate: number;
    includeAudio: boolean;
    filename: string;
    exportEngine: 'browser' | 'server';
}

interface ExportSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
    onStartExport: (settings: ExportSettings) => void;
    onCancelExport?: () => void;
    browserExportSupported?: boolean;
    isExporting: boolean;
    progress: number;
    status: string;
    renderInfo?: RenderInfo | null;
    trackDuration: number;
    currentTime: number;
    aspectPreset: '16:9' | '9:16' | '1:1';
}

function fmtSec(sec: number): string {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
}

export function ExportSettingsModal({
    isOpen,
    onClose,
    onStartExport,
    onCancelExport,
    browserExportSupported = true,
    isExporting,
    progress,
    status,
    renderInfo,
    trackDuration,
    currentTime,
    aspectPreset,
}: ExportSettingsModalProps) {
    const safeTotal = Math.max(1, trackDuration || 16);

    const [settings, setSettings] = useState<ExportSettings>({
        width: 1920,
        height: 1080,
        fps: 60,
        startTime: 0,
        duration: Math.min(safeTotal, 60),
        useCustomRange: safeTotal > 600, // auto-suggest clip range on >10min mixes
        qualityProfile: 'looks',
        videoBitrate: 14,
        audioBitrate: 192,
        includeAudio: true,
        filename: `iamedeiros-pulse-${new Date().toISOString().slice(0, 10)}`,
        exportEngine: browserExportSupported ? 'browser' : 'server',
    });

    // Sync default resolution with stage aspect ratio when modal opens
    useEffect(() => {
        if (!isOpen) return;
        setSettings((prev) => {
            let width = 1920;
            let height = 1080;
            if (aspectPreset === '9:16') {
                width = 1080;
                height = 1920;
            } else if (aspectPreset === '1:1') {
                width = 1080;
                height = 1080;
            }
            const useCustomRange = safeTotal > 600 ? true : prev.useCustomRange;
            const startTime = useCustomRange ? Math.floor(Math.min(currentTime, Math.max(0, safeTotal - 15))) : 0;
            const duration = useCustomRange ? Math.min(60, Math.max(5, safeTotal - startTime)) : safeTotal;
            return { ...prev, width, height, useCustomRange, startTime, duration };
        });
    }, [isOpen, aspectPreset, safeTotal]);

    if (!isOpen) return null;

    const resolutions = [
        { label: 'Full HD 16:9 (1920×1080)', w: 1920, h: 1080 },
        { label: 'Reels / Shorts 9:16 (1080×1920)', w: 1080, h: 1920 },
        { label: 'Quadrado 1:1 (1080×1080)', w: 1080, h: 1080 },
        { label: '4K UHD 16:9 (3840×2160)', w: 3840, h: 2160 },
        { label: 'HD Rápido 16:9 (1280×720)', w: 1280, h: 720 },
    ];

    const qualityProfiles: Array<{ id: 'draft' | 'looks' | 'delivery'; label: string; sub: string; mbps: number }> = [
        { id: 'draft', label: 'Rascunho', sub: 'Mais rápido', mbps: 8 },
        { id: 'looks', label: 'Looks (CRF 16)', sub: 'Recomendado', mbps: 14 },
        { id: 'delivery', label: 'Master Final', sub: 'Máxima nitidez', mbps: 24 },
    ];

    const effectiveStart = settings.useCustomRange ? Math.max(0, settings.startTime) : 0;
    const effectiveDuration = settings.useCustomRange
        ? Math.max(1, Math.min(settings.duration, Math.max(1, safeTotal - effectiveStart)))
        : safeTotal;

    const handleSubmit = () => {
        onStartExport({
            ...settings,
            startTime: effectiveStart,
            duration: effectiveDuration,
        });
    };

    return (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="bg-[#0b101b] border border-white/12 rounded-2xl w-full max-w-lg shadow-[0_28px_90px_rgba(0,0,0,0.9)] overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/[0.02]">
                    <div>
                        <h2 className="text-base font-bold text-white flex items-center gap-2">
                            <Film className="text-cyan-400" size={18} />
                            Exportar Vídeo MP4 (Motor HyperFrames)
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                            Renderização determinística quadro a quadro (WebGL .viz + Karaokê sincronizado)
                        </p>
                    </div>
                    {!isExporting && (
                        <button
                            onClick={onClose}
                            className="p-1.5 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white transition-colors"
                            aria-label="Fechar"
                        >
                            <X size={18} />
                        </button>
                    )}
                </div>

                {/* Body */}
                <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto studio-scroll">
                    {isExporting ? (
                        <div className="py-6 space-y-5 text-center">
                            <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                                <div className="absolute inset-0 border-4 border-white/10 rounded-full" />
                                <div
                                    className="absolute inset-0 border-4 border-cyan-400 rounded-full border-t-transparent animate-spin"
                                    style={{ animationDuration: '1s' }}
                                />
                                <span className="text-2xl font-bold text-cyan-300 font-mono">
                                    {Math.round(progress)}%
                                </span>
                            </div>

                            <div className="space-y-1.5">
                                <h3 className="text-base font-bold text-white">
                                    {status === 'decoding' && 'Decodificando áudio no dispositivo...'}
                                    {status === 'uploading' && 'Preparando mídia local...'}
                                    {status === 'rendering' &&
                                        (settings.exportEngine === 'browser'
                                            ? 'Renderizando MP4 na sua GPU (WebCodecs)...'
                                            : 'Renderizando quadros via Servidor FFmpeg...')}
                                    {status === 'finalizing' && 'Finalizando arquivo MP4...'}
                                    {status === 'downloading' && 'Concluído! Salvando arquivo MP4...'}
                                    {!status && 'Processando...'}
                                </h3>
                                {renderInfo && (
                                    <p className="text-[11px] text-cyan-300 font-mono">{renderInfo.summary}</p>
                                )}
                                <p className="text-xs text-slate-400">
                                    {fmtSec(effectiveDuration)} de vídeo a {settings.fps} FPS ({settings.width}×{settings.height})
                                </p>
                            </div>

                            <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                                    style={{ width: `${progress}%` }}
                                />
                            </div>
                            {onCancelExport && settings.exportEngine === 'browser' && (
                                <button
                                    type="button"
                                    onClick={onCancelExport}
                                    className="px-4 py-1.5 rounded-xl bg-white/8 hover:bg-rose-500/20 border border-white/12 text-xs font-semibold text-slate-300 hover:text-rose-200 transition-colors"
                                >
                                    Cancelar Exportação
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Filename & Engine Summary */}
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                                    Nome do Arquivo
                                </label>
                                <div className="relative">
                                    <input
                                        type="text"
                                        value={settings.filename}
                                        onChange={(e) => setSettings({ ...settings, filename: e.target.value })}
                                        className="w-full bg-black/40 border border-white/12 rounded-xl px-3.5 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                                        placeholder="meu-video-musical"
                                    />
                                    <span className="absolute right-3.5 top-2.5 text-slate-500 text-xs font-mono">
                                        .mp4
                                    </span>
                                </div>
                            </div>

                            {/* Format & FPS */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="sm:col-span-2 space-y-1.5">
                                    <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                                        Formato e Resolução
                                    </label>
                                    <select
                                        className="w-full bg-black/40 border border-white/12 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:border-cyan-400 focus:outline-none"
                                        value={`${settings.width}x${settings.height}`}
                                        onChange={(e) => {
                                            const [w, h] = e.target.value.split('x').map(Number);
                                            setSettings({ ...settings, width: w, height: h });
                                        }}
                                    >
                                        {resolutions.map((r) => (
                                            <option key={r.label} value={`${r.w}x${r.h}`}>
                                                {r.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                                        Taxa de Quadros
                                    </label>
                                    <div className="grid grid-cols-3 bg-black/40 p-1 rounded-xl border border-white/12">
                                        {[24, 30, 60].map((fps) => (
                                            <button
                                                key={fps}
                                                onClick={() => setSettings({ ...settings, fps })}
                                                className={clsx(
                                                    'text-xs py-1 rounded-lg font-bold transition-all',
                                                    settings.fps === fps
                                                        ? 'bg-cyan-400 text-slate-950'
                                                        : 'text-slate-400 hover:text-white'
                                                )}
                                            >
                                                {fps}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* HyperFrames Quality Profile */}
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                                    Perfil de Qualidade HyperFrames
                                </label>
                                <div className="grid grid-cols-3 gap-2">
                                    {qualityProfiles.map((qp) => {
                                        const active = settings.qualityProfile === qp.id;
                                        return (
                                            <button
                                                key={qp.id}
                                                onClick={() =>
                                                    setSettings({
                                                        ...settings,
                                                        qualityProfile: qp.id,
                                                        videoBitrate: qp.mbps,
                                                    })
                                                }
                                                className={clsx(
                                                    'p-2.5 rounded-xl border text-left transition-all',
                                                    active
                                                        ? 'bg-cyan-500/15 border-cyan-400 text-white'
                                                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                                                )}
                                            >
                                                <div className="text-xs font-bold">{qp.label}</div>
                                                <div className="text-[10px] text-slate-400 mt-0.5">
                                                    {qp.sub} • {qp.mbps} Mbps
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Duration / Clip Range Selector (Crucial for long mixes!) */}
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                                        <Scissors size={14} className="text-cyan-400" />
                                        Intervalo de Tempo
                                    </span>
                                    <div className="flex bg-black/40 p-0.5 rounded-lg border border-white/10 text-[11px] font-semibold">
                                        <button
                                            onClick={() => setSettings({ ...settings, useCustomRange: false })}
                                            className={clsx(
                                                'px-2.5 py-1 rounded-md transition-colors',
                                                !settings.useCustomRange
                                                    ? 'bg-cyan-500/25 text-cyan-200'
                                                    : 'text-slate-400 hover:text-white'
                                            )}
                                        >
                                            Faixa Toda ({fmtSec(safeTotal)})
                                        </button>
                                        <button
                                            onClick={() =>
                                                setSettings({
                                                    ...settings,
                                                    useCustomRange: true,
                                                    startTime: Math.floor(currentTime),
                                                    duration: Math.min(60, Math.max(10, safeTotal - Math.floor(currentTime))),
                                                })
                                            }
                                            className={clsx(
                                                'px-2.5 py-1 rounded-md transition-colors',
                                                settings.useCustomRange
                                                    ? 'bg-cyan-500/25 text-cyan-200'
                                                    : 'text-slate-400 hover:text-white'
                                            )}
                                        >
                                            Recortar Trecho
                                        </button>
                                    </div>
                                </div>

                                {settings.useCustomRange && (
                                    <div className="grid grid-cols-2 gap-3 pt-1">
                                        <div className="space-y-1">
                                            <label className="text-[10px] text-slate-400 uppercase font-semibold">
                                                Início (segundos) — {fmtSec(settings.startTime)}
                                            </label>
                                            <input
                                                type="number"
                                                min={0}
                                                max={Math.max(0, Math.floor(safeTotal - 1))}
                                                value={settings.startTime}
                                                onChange={(e) =>
                                                    setSettings({
                                                        ...settings,
                                                        startTime: Math.max(0, Number(e.target.value)),
                                                    })
                                                }
                                                className="w-full bg-black/50 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-[10px] text-slate-400 uppercase font-semibold">
                                                Duração (segundos) — {fmtSec(settings.duration)}
                                            </label>
                                            <input
                                                type="number"
                                                min={1}
                                                max={Math.max(1, Math.ceil(safeTotal))}
                                                value={settings.duration}
                                                onChange={(e) =>
                                                    setSettings({
                                                        ...settings,
                                                        duration: Math.max(1, Number(e.target.value)),
                                                    })
                                                }
                                                className="w-full bg-black/50 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Audio Mode Selection (Clear Mutual Choice: With Audio vs Silent Video for Editors) */}
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setSettings({ ...settings, includeAudio: true })}
                                    className={clsx(
                                        'p-3 rounded-xl border text-left transition-all flex items-start gap-2.5',
                                        settings.includeAudio
                                            ? 'bg-emerald-500/15 border-emerald-400 text-white'
                                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                                    )}
                                >
                                    <Music size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                                    <div>
                                        <div className="text-xs font-bold flex items-center gap-1">
                                            MP4 Com Áudio
                                            {settings.includeAudio && <Check size={12} className="text-emerald-300" />}
                                        </div>
                                        <div className="text-[10px] text-slate-400 mt-0.5">
                                            Pronto para postar direto
                                        </div>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setSettings({ ...settings, includeAudio: false })}
                                    className={clsx(
                                        'p-3 rounded-xl border text-left transition-all flex items-start gap-2.5',
                                        !settings.includeAudio
                                            ? 'bg-amber-500/15 border-amber-400 text-white'
                                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                                    )}
                                >
                                    <VolumeX size={16} className="text-amber-400 shrink-0 mt-0.5" />
                                    <div>
                                        <div className="text-xs font-bold flex items-center gap-1">
                                            Apenas Vídeo (Mudo)
                                            {!settings.includeAudio && <Check size={12} className="text-amber-300" />}
                                        </div>
                                        <div className="text-[10px] text-slate-400 mt-0.5">
                                            100% sincronizado p/ Editor
                                        </div>
                                    </div>
                                </button>
                            </div>

                            {/* Motor de Exportação: Navegador (WebCodecs GPU do Usuário) vs Servidor */}
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    disabled={!browserExportSupported}
                                    onClick={() => setSettings({ ...settings, exportEngine: 'browser' })}
                                    className={clsx(
                                        'p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 disabled:opacity-40',
                                        settings.exportEngine === 'browser'
                                            ? 'bg-cyan-500/15 border-cyan-400 text-white'
                                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                                    )}
                                >
                                    <Cpu size={16} className="text-cyan-400 shrink-0 mt-0.5" />
                                    <div>
                                        <div className="text-xs font-bold flex items-center gap-1">
                                            Hardware do Usuário (WebCodecs)
                                            {settings.exportEngine === 'browser' && (
                                                <Check size={12} className="text-cyan-300" />
                                            )}
                                        </div>
                                        <div className="text-[10px] text-slate-400 mt-0.5">
                                            Mais rápido • 100% no navegador
                                        </div>
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setSettings({ ...settings, exportEngine: 'server' })}
                                    className={clsx(
                                        'p-3 rounded-xl border text-left transition-all flex items-start gap-2.5',
                                        settings.exportEngine === 'server'
                                            ? 'bg-emerald-500/15 border-emerald-400 text-white'
                                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                                    )}
                                >
                                    <Server size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                                    <div>
                                        <div className="text-xs font-bold flex items-center gap-1">
                                            Servidor Local (FFmpeg)
                                            {settings.exportEngine === 'server' && (
                                                <Check size={12} className="text-emerald-300" />
                                            )}
                                        </div>
                                        <div className="text-[10px] text-slate-400 mt-0.5">
                                            {renderInfo ? renderInfo.encoderName : 'Fallback via backend'}
                                        </div>
                                    </div>
                                </button>
                            </div>
                        </>
                    )}
                </div>

                {/* Footer — Consistent Primary / Secondary Action Hierarchy (Nielsen & Norman #3) */}
                {!isExporting && (
                    <div className="px-6 py-4 bg-black/45 border-t border-white/10 flex items-center justify-end gap-2.5">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/8 transition-colors"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            className="px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 shadow-lg shadow-cyan-500/20 transition-all"
                        >
                            <Download size={15} />
                            Renderizar MP4
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
