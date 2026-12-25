import React, { useState, useRef } from 'react';
import type {
    AudioDspConfig,
    BackgroundConfig,
    ComponentLayerConfig,
    DiscLayerConfig,
    FluidLayerConfig,
    ImageLayerConfig,
    LayerConfig,
    LogoConfig,
    ParticleLayerConfig,
    PostFxConfig,
} from '../renderer/types';
import type { StudioPresetBundle } from '../presets/scenePresetConverter';
import { STUDIO_PRESETS } from '../presets/studioPresets';
import {
    ArrowDown,
    ArrowUp,
    ChevronDown,
    ChevronRight,
    Copy,
    Download,
    Eye,
    EyeOff,
    FolderOpen,
    Hexagon,
    Image as ImageIcon,
    Layers,
    Music,
    Plus,
    Settings,
    Sliders,
    Sparkles,
    Trash2,
    Upload,
    Wand2,
} from 'lucide-react';

export type StudioTab = 'media' | 'presets' | 'layers' | 'fx' | 'dsp';

interface ConfigPanelProps {
    activeTab: StudioTab;
    setActiveTab: (tab: StudioTab) => void;
    layers: LayerConfig[];
    setLayers: (c: LayerConfig[]) => void;
    bgImage: string | null;
    bgConfig: BackgroundConfig;
    setBgConfig: (c: BackgroundConfig) => void;
    logoImage: string | null;
    logoConfig: LogoConfig;
    setLogoConfig: (c: LogoConfig) => void;
    postFx: PostFxConfig;
    setPostFx: (c: PostFxConfig) => void;
    audioDsp: AudioDspConfig;
    setAudioDsp: (c: AudioDspConfig) => void;
    fileName: string | null;
    activePresetId: string | null;
    onApplyPreset: (preset: StudioPresetBundle) => void;
    onImportVizFile: (file: File) => void;
    onExportProjectJson: () => void;
    onUploadAudio: (file: File) => void;
    onUploadBg: (file: File) => void;
    onRemoveBg: () => void;
    onUploadLogo: (file: File) => void;
    onRemoveLogo: () => void;
    onEditLayer?: (id: string) => void;
}

const Section = ({
    title,
    children,
    defaultOpen = false,
}: {
    title: string;
    children: React.ReactNode;
    defaultOpen?: boolean;
}) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="border border-white/10 rounded-xl overflow-hidden bg-white/[0.02]">
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center justify-between w-full px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-gray-300 hover:text-white hover:bg-white/5 transition-colors"
            >
                {title}
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {isOpen && <div className="p-3.5 bg-black/30 space-y-3 border-t border-white/5">{children}</div>}
        </div>
    );
};

const ControlRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="space-y-1">
        <div className="flex justify-between items-center text-[10px] text-gray-400 uppercase font-semibold tracking-wider">
            <span>{label}</span>
        </div>
        {children}
    </div>
);

const Slider = ({
    value,
    min,
    max,
    step,
    onChange,
    format = (v: number) => v.toFixed(step < 1 ? 2 : 0),
}: {
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (v: number) => void;
    format?: (v: number) => string;
}) => (
    <div className="flex items-center gap-2.5">
        <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="flex-1 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-cyan-400 hover:accent-cyan-300"
        />
        <span className="text-[10px] font-mono text-cyan-200/90 w-10 text-right">{format(value)}</span>
    </div>
);

const ColorPicker = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <div className="flex gap-2 items-center">
        <div className="relative w-7 h-7 rounded-lg overflow-hidden border border-white/20 shrink-0">
            <input
                type="color"
                value={value || '#00f2fe'}
                onChange={(e) => onChange(e.target.value)}
                className="absolute inset-0 w-[160%] h-[160%] -top-[30%] -left-[30%] cursor-pointer p-0 border-none"
            />
        </div>
        <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1 text-[11px] font-mono text-gray-200 focus:border-cyan-400 outline-none uppercase"
        />
    </div>
);

const FluidEditor = ({
    config,
    update,
}: {
    config: FluidLayerConfig;
    update: (k: keyof FluidLayerConfig, v: any) => void;
}) => (
    <div className="space-y-3">
        <ControlRow label="Cor Inicial / Final">
            <div className="grid grid-cols-2 gap-2">
                <ColorPicker value={config.color} onChange={(v) => update('color', v)} />
                <ColorPicker value={config.colorEnd || config.color} onChange={(v) => update('colorEnd', v)} />
            </div>
        </ControlRow>
        <ControlRow label="Espessura da Borda">
            <Slider value={config.strokeWidth} min={0} max={14} step={0.5} onChange={(v) => update('strokeWidth', v)} />
        </ControlRow>
        <ControlRow label="Raio Base">
            <Slider value={config.radius} min={50} max={360} step={2} onChange={(v) => update('radius', v)} />
        </ControlRow>
        <ControlRow label="Reatividade">
            <Slider value={config.reactivity} min={0.1} max={4} step={0.1} onChange={(v) => update('reactivity', v)} />
        </ControlRow>
        <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
            <input
                type="checkbox"
                checked={config.filled}
                onChange={(e) => update('filled', e.target.checked)}
                className="accent-cyan-400"
            />
            Preencher Forma
        </label>
    </div>
);

const BarEditor = ({
    config,
    update,
}: {
    config: ComponentLayerConfig;
    update: (k: keyof ComponentLayerConfig, v: any) => void;
}) => (
    <div className="space-y-3">
        <ControlRow label="Formato">
            <div className="flex gap-1">
                {['circle', 'line', 'mirror'].map((m) => (
                    <button
                        key={m}
                        onClick={() => update('mode', m)}
                        className={`flex-1 py-1.5 rounded-md text-[10px] uppercase border ${
                            config.mode === m
                                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 font-bold'
                                : 'border-white/10 text-gray-400'
                        }`}
                    >
                        {m}
                    </button>
                ))}
            </div>
        </ControlRow>
        <ControlRow label="Cores">
            <div className="grid grid-cols-2 gap-2">
                <ColorPicker value={config.color} onChange={(v) => update('color', v)} />
                <ColorPicker value={config.colorSecondary || config.color} onChange={(v) => update('colorSecondary', v)} />
            </div>
        </ControlRow>
        <ControlRow label="Quantidade de Barras">
            <Slider value={config.barCount} min={16} max={220} step={4} onChange={(v) => update('barCount', v)} />
        </ControlRow>
        <ControlRow label="Altura Máxima">
            <Slider value={config.maxHeight} min={20} max={360} step={5} onChange={(v) => update('maxHeight', v)} />
        </ControlRow>
    </div>
);

const ParticlesEditor = ({
    config,
    update,
}: {
    config: ParticleLayerConfig;
    update: (k: keyof ParticleLayerConfig, v: any) => void;
}) => (
    <div className="space-y-3">
        <ControlRow label="Modo de Campo">
            <div className="flex gap-1">
                {[
                    { id: 'free', label: '2D Livre' },
                    { id: 'orbit', label: 'Órbita' },
                    { id: 'tunnel-3d', label: 'Túnel 3D' },
                ].map((m) => (
                    <button
                        key={m.id}
                        onClick={() => update('mode', m.id)}
                        className={`flex-1 py-1.5 rounded-md text-[10px] uppercase border ${
                            (config.mode || 'free') === m.id
                                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 font-bold'
                                : 'border-white/10 text-gray-400'
                        }`}
                    >
                        {m.label}
                    </button>
                ))}
            </div>
        </ControlRow>
        <ControlRow label="Cores (Primária / Secundária)">
            <div className="grid grid-cols-2 gap-2">
                <ColorPicker value={config.color} onChange={(v) => update('color', v)} />
                <ColorPicker value={config.colorSecondary || config.color} onChange={(v) => update('colorSecondary', v)} />
            </div>
        </ControlRow>
        <ControlRow label="Quantidade">
            <Slider value={config.count} min={10} max={500} step={10} onChange={(v) => update('count', v)} />
        </ControlRow>
        <ControlRow label="Tamanho">
            <Slider value={config.size} min={0.8} max={8} step={0.2} onChange={(v) => update('size', v)} />
        </ControlRow>
        <ControlRow label="Velocidade">
            <Slider value={config.speed} min={0.1} max={4} step={0.1} onChange={(v) => update('speed', v)} />
        </ControlRow>
        {(config.mode || 'free') === 'tunnel-3d' && (
            <div className="space-y-2.5 p-2.5 rounded-lg bg-cyan-500/5 border border-cyan-500/20">
                <ControlRow label="Profundidade 3D">
                    <Slider
                        value={config.perspectiveDepth ?? 900}
                        min={300}
                        max={1800}
                        step={50}
                        onChange={(v) => update('perspectiveDepth', v)}
                    />
                </ControlRow>
                <ControlRow label="FOV (Perspectiva)">
                    <Slider
                        value={config.perspectiveFov ?? 75}
                        min={40}
                        max={110}
                        step={1}
                        onChange={(v) => update('perspectiveFov', v)}
                        format={(v) => `${Math.round(v)}°`}
                    />
                </ControlRow>
                <ControlRow label="Ondulação Lateral (Sine)">
                    <Slider
                        value={config.sideSineWaveMag ?? 14}
                        min={0}
                        max={60}
                        step={1}
                        onChange={(v) => update('sideSineWaveMag', v)}
                    />
                </ControlRow>
            </div>
        )}
        <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer pt-1">
            <input
                type="checkbox"
                checked={config.reactToBeat}
                onChange={(e) => update('reactToBeat', e.target.checked)}
                className="accent-cyan-400"
            />
            Acelerar na Batida (Beat)
        </label>
    </div>
);

const DiscEditor = ({
    config,
    update,
}: {
    config: DiscLayerConfig;
    update: (k: keyof DiscLayerConfig, v: any) => void;
}) => (
    <div className="space-y-3">
        <ControlRow label="Cor Interna / Borda">
            <div className="grid grid-cols-2 gap-2">
                <ColorPicker value={config.color} onChange={(v) => update('color', v)} />
                <ColorPicker value={config.borderColor} onChange={(v) => update('borderColor', v)} />
            </div>
        </ControlRow>
        <ControlRow label="Raio">
            <Slider value={config.radius} min={30} max={280} step={2} onChange={(v) => update('radius', v)} />
        </ControlRow>
        <ControlRow label="Espessura da Borda">
            <Slider value={config.borderWidth} min={0} max={16} step={0.5} onChange={(v) => update('borderWidth', v)} />
        </ControlRow>
        <ControlRow label="Pulso no Grave">
            <Slider value={config.scalePulse} min={0} max={1.5} step={0.05} onChange={(v) => update('scalePulse', v)} />
        </ControlRow>
    </div>
);

const ImageEditor = ({
    config,
    update,
}: {
    config: ImageLayerConfig;
    update: (k: keyof ImageLayerConfig, v: any) => void;
}) => {
    const inputRef = useRef<HTMLInputElement>(null);
    return (
        <div className="space-y-3">
            <div
                onClick={() => inputRef.current?.click()}
                className="w-full aspect-video border border-dashed border-white/20 rounded-xl flex flex-col items-center justify-center hover:bg-white/5 cursor-pointer overflow-hidden"
            >
                {config.imageUrl ? (
                    <img src={config.imageUrl} className="w-full h-full object-contain" alt="Layer" />
                ) : (
                    <>
                        <ImageIcon size={20} className="text-gray-400 mb-1" />
                        <span className="text-[11px] text-gray-400">Enviar Imagem da Camada</span>
                    </>
                )}
                <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                            const reader = new FileReader();
                            reader.onload = (ev) => update('imageUrl', ev.target?.result as string);
                            reader.readAsDataURL(file);
                        }
                    }}
                />
            </div>
            <ControlRow label="Escala">
                <Slider value={config.scale} min={0.2} max={3} step={0.05} onChange={(v) => update('scale', v)} />
            </ControlRow>
            <ControlRow label="Pulso no Grave">
                <Slider value={config.pulseAmount} min={0} max={1.5} step={0.05} onChange={(v) => update('pulseAmount', v)} />
            </ControlRow>
        </div>
    );
};

export const ConfigPanel: React.FC<ConfigPanelProps> = ({
    activeTab,
    setActiveTab,
    layers,
    setLayers,
    bgImage,
    bgConfig,
    setBgConfig,
    logoImage,
    logoConfig,
    setLogoConfig,
    postFx,
    setPostFx,
    audioDsp,
    setAudioDsp,
    fileName,
    activePresetId,
    onApplyPreset,
    onImportVizFile,
    onExportProjectJson,
    onUploadAudio,
    onUploadBg,
    onRemoveBg,
    onUploadLogo,
    onRemoveLogo,
    onEditLayer,
}) => {
    const [collapsed, setCollapsed] = useState(false);
    const [expandedLayerId, setExpandedLayerId] = useState<string | null>(null);
    const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);

    const audioInputRef = useRef<HTMLInputElement>(null);
    const bgInputRef = useRef<HTMLInputElement>(null);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const vizInputRef = useRef<HTMLInputElement>(null);

    const addLayer = (type: LayerConfig['type'], styleOverride?: string) => {
        const id = `${type}-${Date.now()}`;
        const base = { id, visible: true, opacity: 1.0, blendMode: 'normal' as const, audioDelayMs: 0 };
        let newLayer: LayerConfig;

        switch (type) {
            case 'circular-bars':
                newLayer = {
                    ...base,
                    type: 'circular-bars',
                    name: styleOverride === 'sharp-bars' ? 'Anel Espectro' : 'Onda Líquida',
                    barStyle: (styleOverride as any) || 'liquid',
                    barCount: 128,
                    pointCount: 192,
                    barWidth: 3.2,
                    minHeight: 4,
                    maxHeight: 135,
                    radius: 148,
                    rotationSpeed: 0.18,
                    mirror: true,
                    lockAroundLogo: true,
                    tension: 0.5,
                    friction: 0.92,
                    elasticity: 0.12,
                    sensitivity: 1.05,
                    margin: 4,
                    filled: styleOverride !== 'sharp-bars',
                    strokeWidth: 2.8,
                    color: '#00f2fe',
                    useGradient: true,
                    gradientColors: ['#00f2fe', '#38bdf8', '#a855f7', '#00f2fe'],
                    smoothing: 0.5,
                    frequencyStart: 0,
                    frequencyEnd: 0.9,
                    glow: 1.4,
                };
                break;
            case 'linear-bars':
                newLayer = {
                    ...base,
                    type: 'linear-bars',
                    name: 'Barras Lineares',
                    barStyle: 'bars',
                    barCount: 80,
                    barWidth: 6,
                    gap: 3,
                    minHeight: 3,
                    maxHeight: 160,
                    color: '#00f2fe',
                    useGradient: true,
                    gradientColors: ['#00f2fe', '#a855f7', '#00f2fe'],
                    variant: 'up',
                    alignment: 'center',
                    smoothing: 0.48,
                    frequencyStart: 0,
                    frequencyEnd: 0.9,
                    glow: 1.2,
                    offsetY: 260,
                    autoFit: true,
                };
                break;
            case 'particles':
                newLayer = {
                    ...base,
                    type: 'particles',
                    name: 'Partículas 3D',
                    blendMode: 'screen',
                    color: '#7dd3fc',
                    colorSecondary: '#c084fc',
                    count: 150,
                    size: 2.5,
                    speed: 1.2,
                    reactToBeat: true,
                    drift: 0.5,
                    blur: 1.4,
                    mode: 'tunnel-3d',
                    perspectiveDepth: 900,
                    perspectiveFov: 75,
                    sideSineWaveFreq: 1.6,
                    sideSineWaveMag: 14,
                };
                break;
            case 'disc':
                newLayer = {
                    ...base,
                    type: 'disc',
                    name: 'Disco Central',
                    color: '#070b14',
                    radius: 118,
                    borderWidth: 3,
                    borderColor: '#00f2fe',
                    glow: 1.3,
                    scalePulse: 0.25,
                    rotationSpeed: 0,
                };
                break;
            case 'image':
                newLayer = {
                    ...base,
                    type: 'image',
                    name: 'Camada de Imagem',
                    imageUrl: '',
                    blur: 0,
                    vignette: 0,
                    scale: 1.0,
                    pulseAmount: 0.2,
                    shakeAmount: 0,
                    animationMode: 'none',
                    amplitude: 0.5,
                    speed: 0.1,
                };
                break;
            default:
                return;
        }
        setLayers([...layers, newLayer]);
        setExpandedLayerId(newLayer.id);
    };

    const removeLayer = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setLayers(layers.filter((l) => l.id !== id));
    };

    const updateLayer = (id: string, key: any, value: any) => {
        setLayers(layers.map((l) => (l.id === id ? { ...l, [key]: value } : l)));
    };

    const duplicateLayer = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const sourceIndex = layers.findIndex((l) => l.id === id);
        if (sourceIndex < 0) return;
        const source = layers[sourceIndex];
        const duplicated: LayerConfig = {
            ...JSON.parse(JSON.stringify(source)),
            id: `${source.type}-${Date.now()}`,
            name: `${source.name} (Cópia)`,
        };
        const next = [...layers];
        next.splice(sourceIndex + 1, 0, duplicated);
        setLayers(next);
        setExpandedLayerId(duplicated.id);
    };

    const moveLayer = (idx: number, dir: -1 | 1, e: React.MouseEvent) => {
        e.stopPropagation();
        const newLayers = [...layers];
        if (idx + dir >= 0 && idx + dir < newLayers.length) {
            [newLayers[idx], newLayers[idx + dir]] = [newLayers[idx + dir], newLayers[idx]];
            setLayers(newLayers);
        }
    };

    const reorderLayers = (draggedId: string, targetId: string) => {
        if (!draggedId || draggedId === targetId) return;
        const sourceIndex = layers.findIndex((l) => l.id === draggedId);
        const targetIndex = layers.findIndex((l) => l.id === targetId);
        if (sourceIndex < 0 || targetIndex < 0) return;
        const next = [...layers];
        const [moved] = next.splice(sourceIndex, 1);
        next.splice(targetIndex, 0, moved);
        setLayers(next);
    };

    const tabs: Array<{ id: StudioTab; icon: any; label: string }> = [
        { id: 'media', icon: ImageIcon, label: 'Mídia' },
        { id: 'presets', icon: Sparkles, label: 'Presets' },
        { id: 'layers', icon: Layers, label: 'Camadas' },
        { id: 'fx', icon: Wand2, label: 'Pós-FX' },
        { id: 'dsp', icon: Sliders, label: 'Áudio' },
    ];

    return (
        <aside
            className={`fixed top-4 right-4 bottom-32 z-[80] bg-[#080c14]/90 backdrop-blur-2xl border border-white/12 rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.75)] transition-all duration-300 flex flex-col overflow-hidden ${
                collapsed ? 'w-14' : 'w-[368px]'
            }`}
        >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 bg-gradient-to-r from-cyan-500/10 via-transparent to-purple-500/10 shrink-0">
                {!collapsed && (
                    <div className="flex items-center gap-2.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_12px_#22d3ee]" />
                        <div>
                            <div className="text-xs font-extrabold tracking-widest text-white uppercase">
                                Studio Control
                            </div>
                            <div className="text-[10px] text-cyan-300/75">Multi-FBO WebGL Engine</div>
                        </div>
                    </div>
                )}
                <button
                    onClick={() => setCollapsed(!collapsed)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-colors mx-auto sm:mx-0"
                    title={collapsed ? 'Expandir Painel' : 'Recolher Painel'}
                >
                    <ChevronRight className={`transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`} size={16} />
                </button>
            </div>

            {collapsed ? (
                <div className="flex flex-col items-center gap-2 py-4">
                    {tabs.map((t) => (
                        <button
                            key={t.id}
                            onClick={() => {
                                setActiveTab(t.id);
                                setCollapsed(false);
                            }}
                            className={`p-2.5 rounded-xl transition-all ${
                                activeTab === t.id
                                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                                    : 'text-gray-400 hover:text-white hover:bg-white/10'
                            }`}
                            title={t.label}
                        >
                            <t.icon size={17} />
                        </button>
                    ))}
                </div>
            ) : (
                <>
                    {/* Navigation Tabs */}
                    <div className="grid grid-cols-5 border-b border-white/10 bg-black/25 shrink-0">
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex flex-col items-center gap-1 py-2.5 text-[10px] font-bold uppercase tracking-wider transition-all border-b-2 ${
                                    activeTab === tab.id
                                        ? 'text-cyan-300 bg-cyan-500/10 border-cyan-400'
                                        : 'text-gray-400 hover:text-gray-200 border-transparent hover:bg-white/5'
                                }`}
                            >
                                <tab.icon size={15} />
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Tab Body */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4">
                        {/* 1. MEDIA TAB: AUDIO + BACKGROUND + CENTER LOGO ALL TOGETHER */}
                        {activeTab === 'media' && (
                            <div className="space-y-4">
                                {/* Audio Card */}
                                <div className="p-3.5 rounded-xl border border-white/10 bg-gradient-to-br from-cyan-500/10 via-white/[0.02] to-transparent space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                                            <Music size={14} /> 1. Áudio ou Vídeo Musical
                                        </span>
                                        {fileName && (
                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                                Carregado
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-xs text-gray-300 truncate bg-black/40 px-3 py-2 rounded-lg border border-white/5">
                                        {fileName || 'Nenhum arquivo selecionado'}
                                    </div>
                                    <button
                                        onClick={() => audioInputRef.current?.click()}
                                        className="w-full py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-cyan-500/20"
                                    >
                                        <Upload size={14} />
                                        Escolher Música (MP3 / WAV / MP4)
                                    </button>
                                    <input
                                        ref={audioInputRef}
                                        type="file"
                                        accept="audio/*,video/*"
                                        className="hidden"
                                        onChange={(e) => e.target.files?.[0] && onUploadAudio(e.target.files[0])}
                                    />
                                </div>

                                {/* Background Image Card */}
                                <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                                            <ImageIcon size={14} /> 2. Imagem de Fundo
                                        </span>
                                        {bgImage && (
                                            <button
                                                onClick={onRemoveBg}
                                                className="text-[10px] text-rose-400 hover:text-rose-300 underline"
                                            >
                                                Remover
                                            </button>
                                        )}
                                    </div>

                                    <div
                                        onClick={() => bgInputRef.current?.click()}
                                        className="relative w-full h-28 rounded-xl border border-dashed border-white/20 hover:border-purple-400/60 bg-black/40 flex flex-col items-center justify-center cursor-pointer overflow-hidden group transition-all"
                                    >
                                        {bgImage ? (
                                            <>
                                                <img src={bgImage} alt="Background" className="w-full h-full object-cover" />
                                                <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-semibold text-white transition-opacity">
                                                    Trocar Imagem de Fundo
                                                </div>
                                            </>
                                        ) : (
                                            <>
                                                <Upload size={18} className="text-purple-300 mb-1.5" />
                                                <span className="text-xs font-medium text-gray-300">Clique para enviar o Fundo</span>
                                                <span className="text-[10px] text-gray-500">JPG, PNG ou WebP (16:9 recomendado)</span>
                                            </>
                                        )}
                                        <input
                                            ref={bgInputRef}
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={(e) => e.target.files?.[0] && onUploadBg(e.target.files[0])}
                                        />
                                    </div>

                                    <div className="grid grid-cols-2 gap-3 pt-1">
                                        <ControlRow label="Opacidade">
                                            <Slider
                                                value={bgConfig.opacity}
                                                min={0}
                                                max={1}
                                                step={0.05}
                                                onChange={(v) => setBgConfig({ ...bgConfig, opacity: v })}
                                            />
                                        </ControlRow>
                                        <ControlRow label="Vinheta">
                                            <Slider
                                                value={bgConfig.vignette}
                                                min={0}
                                                max={1}
                                                step={0.05}
                                                onChange={(v) => setBgConfig({ ...bgConfig, vignette: v })}
                                            />
                                        </ControlRow>
                                        <ControlRow label="Pulso no Grave">
                                            <Slider
                                                value={bgConfig.pulseAmount}
                                                min={0}
                                                max={1.5}
                                                step={0.05}
                                                onChange={(v) => setBgConfig({ ...bgConfig, pulseAmount: v })}
                                            />
                                        </ControlRow>
                                        <ControlRow label="Camera Shake">
                                            <Slider
                                                value={bgConfig.shakeAmount}
                                                min={0}
                                                max={1.5}
                                                step={0.05}
                                                onChange={(v) => setBgConfig({ ...bgConfig, shakeAmount: v })}
                                            />
                                        </ControlRow>
                                    </div>
                                </div>

                                {/* Center Logo Card */}
                                <div className="p-3.5 rounded-xl border border-white/10 bg-white/[0.03] space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                                            <Hexagon size={14} /> 3. Imagem do Centro (Logo)
                                        </span>
                                        <div className="flex items-center gap-2">
                                            {logoImage && (
                                                <button
                                                    onClick={onRemoveLogo}
                                                    className="text-[10px] text-rose-400 hover:text-rose-300 underline"
                                                >
                                                    Remover
                                                </button>
                                            )}
                                            <label className="flex items-center gap-1.5 text-[10px] text-gray-300 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={logoConfig.visible}
                                                    onChange={(e) => setLogoConfig({ ...logoConfig, visible: e.target.checked })}
                                                    className="accent-cyan-400"
                                                />
                                                Visível
                                            </label>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-3.5">
                                        <div
                                            onClick={() => logoInputRef.current?.click()}
                                            className={`relative w-20 h-20 shrink-0 border border-dashed border-white/25 hover:border-amber-400/70 bg-black/50 flex flex-col items-center justify-center cursor-pointer overflow-hidden group transition-all ${
                                                logoConfig.circularMask !== false ? 'rounded-full' : 'rounded-xl'
                                            }`}
                                        >
                                            {logoImage ? (
                                                <>
                                                    <img src={logoImage} alt="Logo" className="w-full h-full object-cover" />
                                                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] font-bold text-white text-center px-1 transition-opacity">
                                                        Trocar
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <Upload size={16} className="text-amber-300 mb-1" />
                                                    <span className="text-[10px] text-gray-400">Logo</span>
                                                </>
                                            )}
                                            <input
                                                ref={logoInputRef}
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                onChange={(e) => e.target.files?.[0] && onUploadLogo(e.target.files[0])}
                                            />
                                        </div>

                                        <div className="flex-1 space-y-2">
                                            <button
                                                onClick={() => logoInputRef.current?.click()}
                                                className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                                            >
                                                <Upload size={13} />
                                                {logoImage ? 'Substituir Logo Central' : 'Enviar Logo Central'}
                                            </button>
                                            <div className="flex gap-1.5">
                                                <button
                                                    onClick={() =>
                                                        setLogoConfig({ ...logoConfig, circularMask: true, objectFit: 'cover' })
                                                    }
                                                    className={`flex-1 py-1 rounded-md text-[10px] font-bold uppercase border ${
                                                        logoConfig.circularMask !== false
                                                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                                                            : 'border-white/10 text-gray-400'
                                                    }`}
                                                >
                                                    Disco Circular
                                                </button>
                                                <button
                                                    onClick={() =>
                                                        setLogoConfig({ ...logoConfig, circularMask: false, objectFit: 'contain' })
                                                    }
                                                    className={`flex-1 py-1 rounded-md text-[10px] font-bold uppercase border ${
                                                        logoConfig.circularMask === false
                                                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                                                            : 'border-white/10 text-gray-400'
                                                    }`}
                                                >
                                                    PNG Livre
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-2.5 pt-1">
                                        <ControlRow label="Tamanho do Centro">
                                            <Slider
                                                value={logoConfig.size}
                                                min={0.25}
                                                max={1.5}
                                                step={0.05}
                                                onChange={(v) => setLogoConfig({ ...logoConfig, size: v })}
                                            />
                                        </ControlRow>
                                        <div className="grid grid-cols-2 gap-3">
                                            <ControlRow label="Pulso Grave">
                                                <Slider
                                                    value={logoConfig.pulse}
                                                    min={0}
                                                    max={1.2}
                                                    step={0.05}
                                                    onChange={(v) => setLogoConfig({ ...logoConfig, pulse: v })}
                                                />
                                            </ControlRow>
                                            <ControlRow label="Borda Neon">
                                                <Slider
                                                    value={logoConfig.borderWidth}
                                                    min={0}
                                                    max={12}
                                                    step={0.5}
                                                    onChange={(v) => setLogoConfig({ ...logoConfig, borderWidth: v })}
                                                />
                                            </ControlRow>
                                        </div>
                                        <ControlRow label="Cor da Borda / Brilho">
                                            <ColorPicker
                                                value={logoConfig.borderColor}
                                                onChange={(v) => setLogoConfig({ ...logoConfig, borderColor: v })}
                                            />
                                        </ControlRow>
                                        <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={logoConfig.reactiveRotationEnabled ?? true}
                                                onChange={(e) =>
                                                    setLogoConfig({ ...logoConfig, reactiveRotationEnabled: e.target.checked })
                                                }
                                                className="accent-cyan-400"
                                            />
                                            Balanço Angular Reativo à Música
                                        </label>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 2. PRESETS & pulse .VIZ TAB */}
                        {activeTab === 'presets' && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        onClick={() => vizInputRef.current?.click()}
                                        className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500/20 to-blue-500/20 hover:from-cyan-500/30 hover:to-blue-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                                    >
                                        <FolderOpen size={14} />
                                        Importar .viz / JSON
                                    </button>
                                    <button
                                        onClick={onExportProjectJson}
                                        className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-gray-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                                    >
                                        <Download size={14} />
                                        Salvar Preset
                                    </button>
                                    <input
                                        ref={vizInputRef}
                                        type="file"
                                        accept=".viz,.json,application/json"
                                        className="hidden"
                                        onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) onImportVizFile(f);
                                            e.target.value = '';
                                        }}
                                    />
                                </div>

                                <div className="text-[10px] text-gray-400 uppercase font-bold tracking-wider">
                                    Estilos de Estúdio (1 Clique)
                                </div>

                                <div className="space-y-2.5">
                                    {STUDIO_PRESETS.map((preset) => {
                                        const isActive = activePresetId === preset.id;
                                        return (
                                            <button
                                                key={preset.id}
                                                onClick={() => onApplyPreset(preset)}
                                                className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                                                    isActive
                                                        ? 'bg-cyan-500/15 border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                                                        : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10'
                                                }`}
                                            >
                                                <div
                                                    className="w-3.5 h-10 rounded-full shrink-0 mt-0.5"
                                                    style={{
                                                        backgroundColor: preset.accent || '#00f2fe',
                                                        boxShadow: `0 0 14px ${preset.accent || '#00f2fe'}88`,
                                                    }}
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-bold text-white truncate">
                                                            {preset.name}
                                                        </span>
                                                        <span className="text-[10px] font-mono text-gray-400 shrink-0">
                                                            {preset.layers.length} camadas
                                                        </span>
                                                    </div>
                                                    {preset.subtitle && (
                                                        <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">
                                                            {preset.subtitle}
                                                        </p>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* 3. LAYERS TAB */}
                        {activeTab === 'layers' && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-3 gap-1.5">
                                    {[
                                        { type: 'circular-bars', style: 'liquid', label: 'Onda Líquida' },
                                        { type: 'circular-bars', style: 'sharp-bars', label: 'Anel Espectro' },
                                        { type: 'linear-bars', style: undefined, label: 'Barra Linear' },
                                        { type: 'particles', style: undefined, label: 'Partículas 3D' },
                                        { type: 'disc', style: undefined, label: 'Disco Centro' },
                                        { type: 'image', style: undefined, label: 'Imagem' },
                                    ].map((btn) => (
                                        <button
                                            key={btn.label}
                                            onClick={() => addLayer(btn.type as any, btn.style)}
                                            className="bg-white/5 hover:bg-cyan-500/20 hover:text-cyan-300 hover:border-cyan-400/40 border border-white/10 rounded-xl flex items-center justify-center gap-1 py-2 px-2 text-[10px] font-bold text-gray-300 transition-all"
                                        >
                                            <Plus size={12} />
                                            {btn.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="space-y-2">
                                    {layers.map((layer, idx) => (
                                        <div
                                            key={layer.id}
                                            draggable
                                            onDragStart={() => setDraggingLayerId(layer.id)}
                                            onDragEnd={() => setDraggingLayerId(null)}
                                            onDragOver={(e) => e.preventDefault()}
                                            onDrop={() => {
                                                if (draggingLayerId) reorderLayers(draggingLayerId, layer.id);
                                                setDraggingLayerId(null);
                                            }}
                                            className={`bg-white/[0.04] border rounded-xl overflow-hidden transition-colors ${
                                                draggingLayerId === layer.id ? 'border-cyan-400 opacity-70' : 'border-white/10'
                                            }`}
                                        >
                                            <div
                                                className={`flex items-center p-2.5 cursor-pointer hover:bg-white/5 ${
                                                    expandedLayerId === layer.id ? 'bg-white/10 border-b border-white/10' : ''
                                                }`}
                                                onClick={() =>
                                                    setExpandedLayerId(expandedLayerId === layer.id ? null : layer.id)
                                                }
                                            >
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        updateLayer(layer.id, 'visible', !layer.visible);
                                                    }}
                                                    className={`p-1.5 rounded-lg mr-2 ${
                                                        layer.visible ? 'text-cyan-300 bg-cyan-500/10' : 'text-gray-600'
                                                    }`}
                                                    title="Mostrar / Ocultar"
                                                >
                                                    {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                                                </button>

                                                <div className="flex-1 min-w-0">
                                                    <div className="text-xs font-bold text-white truncate">{layer.name}</div>
                                                    <div className="text-[10px] text-gray-400 uppercase">{layer.type}</div>
                                                </div>

                                                {/* Always visible action controls (never hidden!) */}
                                                <div className="flex items-center gap-0.5">
                                                    {['linear-bars', 'circular-bars', 'particles'].includes(layer.type) && (
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                onEditLayer?.(layer.id);
                                                            }}
                                                            className="p-1.5 text-cyan-300 hover:text-white rounded-lg hover:bg-cyan-500/20"
                                                            title="Ajustes Avançados"
                                                        >
                                                            <Settings size={13} />
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={(e) => duplicateLayer(layer.id, e)}
                                                        className="p-1.5 text-gray-300 hover:text-white rounded-lg hover:bg-white/10"
                                                        title="Duplicar"
                                                    >
                                                        <Copy size={13} />
                                                    </button>
                                                    <button
                                                        onClick={(e) => moveLayer(idx, -1, e)}
                                                        disabled={idx === 0}
                                                        className="p-1 text-gray-400 hover:text-white disabled:opacity-25"
                                                        title="Subir"
                                                    >
                                                        <ArrowUp size={13} />
                                                    </button>
                                                    <button
                                                        onClick={(e) => moveLayer(idx, 1, e)}
                                                        disabled={idx === layers.length - 1}
                                                        className="p-1 text-gray-400 hover:text-white disabled:opacity-25"
                                                        title="Descer"
                                                    >
                                                        <ArrowDown size={13} />
                                                    </button>
                                                    <button
                                                        onClick={(e) => removeLayer(layer.id, e)}
                                                        className="p-1.5 text-rose-400 hover:bg-rose-500/15 rounded-lg"
                                                        title="Excluir"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            </div>

                                            {expandedLayerId === layer.id && (
                                                <div className="p-3.5 bg-black/40 space-y-3.5">
                                                    <ControlRow label="Nome da Camada">
                                                        <input
                                                            type="text"
                                                            value={layer.name}
                                                            onChange={(e) => updateLayer(layer.id, 'name', e.target.value)}
                                                            className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                                                        />
                                                    </ControlRow>
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <ControlRow label="Opacidade">
                                                            <Slider
                                                                value={layer.opacity}
                                                                min={0}
                                                                max={1}
                                                                step={0.05}
                                                                onChange={(v) => updateLayer(layer.id, 'opacity', v)}
                                                            />
                                                        </ControlRow>
                                                        <ControlRow label="Blend Mode">
                                                            <select
                                                                value={layer.blendMode}
                                                                onChange={(e) => updateLayer(layer.id, 'blendMode', e.target.value)}
                                                                className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-gray-200 outline-none"
                                                            >
                                                                <option value="normal">Normal</option>
                                                                <option value="add">Add (Neon)</option>
                                                                <option value="screen">Screen</option>
                                                                <option value="overlay">Overlay</option>
                                                            </select>
                                                        </ControlRow>
                                                    </div>
                                                    <ControlRow label="Atraso de Eco (Audio Delay)">
                                                        <Slider
                                                            value={layer.audioDelayMs || 0}
                                                            min={0}
                                                            max={350}
                                                            step={5}
                                                            onChange={(v) => updateLayer(layer.id, 'audioDelayMs', v)}
                                                            format={(v) => `${Math.round(v)}ms`}
                                                        />
                                                    </ControlRow>

                                                    {layer.type === 'fluid' && (
                                                        <FluidEditor
                                                            config={layer}
                                                            update={(k, v) => updateLayer(layer.id, k, v)}
                                                        />
                                                    )}
                                                    {layer.type === 'bars' && (
                                                        <BarEditor
                                                            config={layer}
                                                            update={(k, v) => updateLayer(layer.id, k, v)}
                                                        />
                                                    )}
                                                    {layer.type === 'particles' && (
                                                        <ParticlesEditor
                                                            config={layer}
                                                            update={(k, v) => updateLayer(layer.id, k, v)}
                                                        />
                                                    )}
                                                    {layer.type === 'disc' && (
                                                        <DiscEditor
                                                            config={layer}
                                                            update={(k, v) => updateLayer(layer.id, k, v)}
                                                        />
                                                    )}
                                                    {layer.type === 'image' && (
                                                        <ImageEditor
                                                            config={layer}
                                                            update={(k, v) => updateLayer(layer.id, k, v)}
                                                        />
                                                    )}

                                                    {['linear-bars', 'circular-bars'].includes(layer.type) && (
                                                        <button
                                                            onClick={() => onEditLayer?.(layer.id)}
                                                            className="w-full py-2.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/35 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
                                                        >
                                                            <Settings size={14} />
                                                            Abrir Editor Detalhado da Camada
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 4. POST-FX TAB (pulse MULTI-FBO BLOOM + MOTION BLUR + RGB SPLIT + MIRROR + FXAA) */}
                        {activeTab === 'fx' && (
                            <div className="space-y-3.5">
                                <Section title="Glow Volumétrico de 3 Halos (FBO)" defaultOpen>
                                    <label className="flex items-center justify-between text-xs text-gray-200 cursor-pointer">
                                        <span className="font-semibold">Ativar Multi-Halo Bloom</span>
                                        <input
                                            type="checkbox"
                                            checked={postFx.bloomEnabled}
                                            onChange={(e) => setPostFx({ ...postFx, bloomEnabled: e.target.checked })}
                                            className="accent-cyan-400 w-4 h-4"
                                        />
                                    </label>
                                    <ControlRow label="Intensidade do Brilho">
                                        <Slider
                                            value={postFx.bloomIntensity}
                                            min={0}
                                            max={2.5}
                                            step={0.05}
                                            onChange={(v) => setPostFx({ ...postFx, bloomIntensity: v })}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Raio de Difusão (Gaussian Stack)">
                                        <Slider
                                            value={postFx.bloomRadius}
                                            min={1}
                                            max={16}
                                            step={1}
                                            onChange={(v) => setPostFx({ ...postFx, bloomRadius: v })}
                                        />
                                    </ControlRow>
                                    <div className="space-y-2 pt-1">
                                        <ControlRow label="Halo 1 (Núcleo - Escala & Cor)">
                                            <Slider
                                                value={postFx.halo1Scale}
                                                min={0.8}
                                                max={1.4}
                                                step={0.01}
                                                onChange={(v) => setPostFx({ ...postFx, halo1Scale: v })}
                                            />
                                            <ColorPicker
                                                value={postFx.halo1Color}
                                                onChange={(v) => setPostFx({ ...postFx, halo1Color: v })}
                                            />
                                        </ControlRow>
                                        <ControlRow label="Halo 2 (Médio - Escala & Cor)">
                                            <Slider
                                                value={postFx.halo2Scale}
                                                min={0.8}
                                                max={1.6}
                                                step={0.01}
                                                onChange={(v) => setPostFx({ ...postFx, halo2Scale: v })}
                                            />
                                            <ColorPicker
                                                value={postFx.halo2Color}
                                                onChange={(v) => setPostFx({ ...postFx, halo2Color: v })}
                                            />
                                        </ControlRow>
                                        <ControlRow label="Halo 3 (Aura Externa - Escala & Cor)">
                                            <Slider
                                                value={postFx.halo3Scale}
                                                min={0.8}
                                                max={1.9}
                                                step={0.01}
                                                onChange={(v) => setPostFx({ ...postFx, halo3Scale: v })}
                                            />
                                            <ColorPicker
                                                value={postFx.halo3Color}
                                                onChange={(v) => setPostFx({ ...postFx, halo3Color: v })}
                                            />
                                        </ControlRow>
                                    </div>
                                </Section>

                                <Section title="Motion Blur Radial & RGB Split" defaultOpen>
                                    <label className="flex items-center justify-between text-xs text-gray-200 cursor-pointer">
                                        <span>Motion Blur no Grave</span>
                                        <input
                                            type="checkbox"
                                            checked={postFx.motionBlurEnabled}
                                            onChange={(e) => setPostFx({ ...postFx, motionBlurEnabled: e.target.checked })}
                                            className="accent-cyan-400 w-4 h-4"
                                        />
                                    </label>
                                    {postFx.motionBlurEnabled && (
                                        <ControlRow label="Força do Motion Blur">
                                            <Slider
                                                value={postFx.motionBlurAmount}
                                                min={0.05}
                                                max={1.2}
                                                step={0.05}
                                                onChange={(v) => setPostFx({ ...postFx, motionBlurAmount: v })}
                                            />
                                        </ControlRow>
                                    )}

                                    <div className="h-1" />
                                    <label className="flex items-center justify-between text-xs text-gray-200 cursor-pointer">
                                        <span>Aberração Cromática (RGB Split)</span>
                                        <input
                                            type="checkbox"
                                            checked={postFx.rgbSplitEnabled}
                                            onChange={(e) => setPostFx({ ...postFx, rgbSplitEnabled: e.target.checked })}
                                            className="accent-cyan-400 w-4 h-4"
                                        />
                                    </label>
                                    {postFx.rgbSplitEnabled && (
                                        <ControlRow label="Intensidade RGB Split">
                                            <Slider
                                                value={postFx.rgbSplitAmount}
                                                min={0.05}
                                                max={1.2}
                                                step={0.05}
                                                onChange={(v) => setPostFx({ ...postFx, rgbSplitAmount: v })}
                                            />
                                        </ControlRow>
                                    )}
                                </Section>

                                <Section title="Espelhamento & Anti-Aliasing FXAA" defaultOpen>
                                    <ControlRow label="Modo de Espelho">
                                        <div className="grid grid-cols-4 gap-1">
                                            {[
                                                { id: 'none', label: 'Off' },
                                                { id: 'horizontal', label: 'Horiz' },
                                                { id: 'vertical', label: 'Vert' },
                                                { id: 'quad', label: 'Quad' },
                                            ].map((m) => (
                                                <button
                                                    key={m.id}
                                                    onClick={() => setPostFx({ ...postFx, mirrorMode: m.id as any })}
                                                    className={`py-1.5 rounded-lg text-[10px] font-bold uppercase border ${
                                                        postFx.mirrorMode === m.id
                                                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                                                            : 'border-white/10 text-gray-400'
                                                    }`}
                                                >
                                                    {m.label}
                                                </button>
                                            ))}
                                        </div>
                                    </ControlRow>
                                    <label className="flex items-center justify-between text-xs text-gray-200 cursor-pointer pt-1">
                                        <span>FXAA Sub-Pixel Anti-Aliasing</span>
                                        <input
                                            type="checkbox"
                                            checked={postFx.fxaaEnabled}
                                            onChange={(e) => setPostFx({ ...postFx, fxaaEnabled: e.target.checked })}
                                            className="accent-cyan-400 w-4 h-4"
                                        />
                                    </label>
                                </Section>
                            </div>
                        )}

                        {/* 5. AUDIO DSP TAB */}
                        {activeTab === 'dsp' && (
                            <div className="space-y-3.5">
                                <Section title="Processador FFT Determinístico" defaultOpen>
                                    <label className="flex items-center justify-between text-xs text-gray-200 cursor-pointer">
                                        <span>Auto-Gain Assimétrico (AGC Pré-FFT)</span>
                                        <input
                                            type="checkbox"
                                            checked={audioDsp.agcEnabled}
                                            onChange={(e) => setAudioDsp({ ...audioDsp, agcEnabled: e.target.checked })}
                                            className="accent-cyan-400 w-4 h-4"
                                        />
                                    </label>
                                    <ControlRow label="Multiplicador de Saída">
                                        <Slider
                                            value={audioDsp.outputMultiplier}
                                            min={0.3}
                                            max={2.5}
                                            step={0.05}
                                            onChange={(v) => setAudioDsp({ ...audioDsp, outputMultiplier: v })}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Suavização Temporal (20 · dt · smooth)">
                                        <Slider
                                            value={audioDsp.temporalSmooth}
                                            min={0.15}
                                            max={1.8}
                                            step={0.05}
                                            onChange={(v) => setAudioDsp({ ...audioDsp, temporalSmooth: v })}
                                        />
                                    </ControlRow>
                                </Section>

                                <Section title="Filtro Espacial & Escala de Frequência" defaultOpen>
                                    <ControlRow label="Raio do Filtro Espacial (Anti-Bolha)">
                                        <Slider
                                            value={audioDsp.filterRadius}
                                            min={0}
                                            max={8}
                                            step={1}
                                            onChange={(v) => setAudioDsp({ ...audioDsp, filterRadius: v })}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Força de Destaque de Picos">
                                        <Slider
                                            value={audioDsp.filterStrength}
                                            min={0}
                                            max={2.0}
                                            step={0.05}
                                            onChange={(v) => setAudioDsp({ ...audioDsp, filterStrength: v })}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Fator Log ↔ Linear (Hz Linear Factor)">
                                        <Slider
                                            value={audioDsp.hzLinearFactor}
                                            min={0}
                                            max={0.8}
                                            step={0.02}
                                            onChange={(v) => setAudioDsp({ ...audioDsp, hzLinearFactor: v })}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Ponderação A-Weight (Domar Sub-Grave)">
                                        <Slider
                                            value={audioDsp.aWeight}
                                            min={0}
                                            max={0.85}
                                            step={0.02}
                                            onChange={(v) => setAudioDsp({ ...audioDsp, aWeight: v })}
                                        />
                                    </ControlRow>
                                </Section>
                            </div>
                        )}
                    </div>
                </>
            )}
        </aside>
    );
};
