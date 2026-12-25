import React, { useRef, useState } from 'react';
import {
    clonePulseScene,
    hexToRgba,
    rgbaToHex,
    type PulseBlurEffectElement,
    type PulseScene,
    type PulseSceneElement,
} from '../engine/pulse/PulseSceneParser';
import { PulseLayerInspectorCard } from './PulseLayerInspectorCard';
import { PULSE_PRESET_GALLERY, type PulsePresetEntry } from '../engine/pulse/pulseTemplates';
import { type HyperFramesWidget } from '../engine/hyperframes/hyperframesTypes';
import {
    ChevronDown,
    ChevronRight,
    Disc,
    Download,
    Eye,
    EyeOff,
    Flame,
    FolderOpen,
    Hexagon,
    Image as ImageIcon,
    Layers,
    Music,
    Orbit,
    Plus,
    RotateCcw,
    RotateCw,
    Search,
    Sliders,
    Sparkles,
    Trash2,
    Upload,
    Volume2,
    Wand2,
} from 'lucide-react';

export type PulseStudioTab = 'media' | 'presets' | 'elements' | 'fx';

export type AspectPreset = '16:9' | '9:16' | '1:1';

interface PulseStudioPanelProps {
    activeTab: PulseStudioTab;
    setActiveTab: (tab: PulseStudioTab) => void;
    scene: PulseScene;
    setScene: React.Dispatch<React.SetStateAction<PulseScene>>;
    activePresetId: string;
    onSelectPreset: (entry: PulsePresetEntry) => void;
    onMergePreset: (presetId: string) => void;
    onQuickAddOrbitParticles: () => void;
    onQuickAddBoilingParticles: () => void;
    onQuickAddOrganicParticles: () => void;
    expandedElemId: string | null;
    setExpandedElemId: (id: string | null) => void;
    onImportVizFile: (file: File) => void;
    onExportSceneJson: () => void;
    onOpenAddComponent: () => void;
    fileName: string | null;
    aspectPreset: AspectPreset;
    setAspectPreset: (ratio: AspectPreset) => void;
    bgImage: string | null;
    bgVideoUrl?: string | null;
    hasDedicatedBgForAspect: boolean;
    onCopyBgToAllAspects: () => void;
    logoImage: string | null;
    onUploadAudio: (file: File) => void;
    onPlayOfflineDemo: () => void;
    onUploadBg: (file: File) => void;
    onRemoveBg: () => void;
    onUploadLogo: (file: File) => void;
    onRemoveLogo: () => void;
    // HyperFrames Widgets
    widgets: HyperFramesWidget[];
    setWidgets: React.Dispatch<React.SetStateAction<HyperFramesWidget[]>>;
}

const ControlRow = ({
    label,
    hint,
    children,
}: {
    label: string;
    hint?: string;
    children: React.ReactNode;
}) => (
    <div className="space-y-1.5 min-w-0">
        <div className="flex justify-between items-center gap-2 text-[10.5px] text-slate-300 font-semibold">
            <span className="truncate">{label}</span>
            {hint && <span className="text-[10px] text-slate-500 shrink-0">{hint}</span>}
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
    <div className="flex items-center gap-2 min-w-0">
        <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="flex-1 min-w-0 h-1.5 bg-white/12 rounded-lg appearance-none cursor-pointer accent-cyan-400 hover:accent-cyan-300"
        />
        <span className="text-[10.5px] font-mono text-cyan-200 w-12 shrink-0 text-right tabular-nums">
            {format(value)}
        </span>
    </div>
);

const ColorPicker = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <div className="flex gap-1.5 items-center min-w-0">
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
            className="flex-1 min-w-0 bg-black/35 border border-white/10 rounded-lg px-2 py-1 text-[10px] font-mono text-slate-200 focus:border-cyan-400 outline-none uppercase"
        />
    </div>
);

export const PulseStudioPanel: React.FC<PulseStudioPanelProps> = ({
    activeTab,
    setActiveTab,
    scene,
    setScene,
    activePresetId,
    onSelectPreset,
    onMergePreset,
    onQuickAddOrbitParticles,
    onQuickAddBoilingParticles,
    onQuickAddOrganicParticles,
    expandedElemId,
    setExpandedElemId,
    onImportVizFile,
    onExportSceneJson,
    onOpenAddComponent,
    fileName,
    aspectPreset,
    setAspectPreset,
    bgImage,
    bgVideoUrl,
    hasDedicatedBgForAspect,
    onCopyBgToAllAspects,
    logoImage,
    onUploadAudio,
    onPlayOfflineDemo,
    onUploadBg,
    onRemoveBg,
    onUploadLogo,
    onRemoveLogo,
    widgets,
    setWidgets,
}) => {
    const [presetFilter, setPresetFilter] = useState<'all' | 'orb' | 'official'>('all');
    const [presetSearch, setPresetSearch] = useState('');
    const [expandedWidgetId, setExpandedWidgetId] = useState<string | null>(null);

    const audioInputRef = useRef<HTMLInputElement>(null);
    const bgInputRef = useRef<HTMLInputElement>(null);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const vizInputRef = useRef<HTMLInputElement>(null);

    const mutateScene = (mutator: (draft: PulseScene) => void) => {
        setScene((prev) => {
            const next = clonePulseScene(prev);
            mutator(next);
            return next;
        });
    };

    const updateOverride = <K extends keyof PulseScene['overrides']>(
        key: K,
        val: PulseScene['overrides'][K]
    ) => {
        mutateScene((draft) => {
            draft.overrides[key] = val;
        });
    };

    const editableElements: Array<{
        compIdx: number;
        elemIdx: number;
        el: Exclude<PulseSceneElement, { objType: 'AudioProvider' }>;
    }> = [];
    scene.compositions.forEach((comp, ci) => {
        comp.elements.forEach((el, ei) => {
            if (el.objType !== 'AudioProvider') {
                editableElements.push({ compIdx: ci, elemIdx: ei, el });
            }
        });
    });

    const blurEffects: Array<{ compIdx: number; elemIdx: number; el: PulseBlurEffectElement }> = [];
    scene.compositions.forEach((comp, ci) => {
        comp.elements.forEach((el, ei) => {
            if (el.objType === 'BlurEffect') {
                blurEffects.push({ compIdx: ci, elemIdx: ei, el });
            }
        });
    });

    const primaryAp = scene.audioProviders[0];

    const filteredPresets = PULSE_PRESET_GALLERY.filter((p) => {
        if (presetFilter !== 'all' && p.category !== presetFilter) return false;
        if (!presetSearch.trim()) return true;
        const q = presetSearch.toLowerCase();
        return p.name.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q);
    });

    const totalLayerCount = editableElements.length + widgets.length;

    const tabs: Array<{ id: PulseStudioTab; icon: any; label: string; badge?: string }> = [
        { id: 'media', icon: Disc, label: 'Mídia' },
        { id: 'presets', icon: Sparkles, label: 'Templates' },
        { id: 'elements', icon: Layers, label: 'Camadas', badge: String(totalLayerCount) },
        { id: 'fx', icon: Sliders, label: 'Áudio & Glow' },
    ];

    const aspectLabelMap: Record<AspectPreset, string> = {
        '16:9': '16:9 Paisagem',
        '9:16': '9:16 Vertical',
        '1:1': '1:1 Quadrado',
    };

    return (
        <aside className="w-[388px] shrink-0 h-full bg-[#0a0f1a] border-l border-white/10 flex flex-col overflow-hidden select-none">
            {/* Segmented Inspector Navigation (Lei de Jakob — Top of Inspector) */}
            <nav className="grid grid-cols-4 border-b border-white/10 bg-[#070b13] shrink-0">
                {tabs.map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-1 text-[10px] font-bold tracking-wide transition-colors border-b-2 ${
                                active
                                    ? 'text-cyan-300 bg-cyan-500/10 border-cyan-400'
                                    : 'text-slate-400 hover:text-slate-200 border-transparent hover:bg-white/[0.03]'
                            }`}
                        >
                            <div className="relative flex items-center">
                                <tab.icon size={15} />
                                {tab.badge && (
                                    <span className="ml-1 px-1 py-0 rounded-full bg-white/10 text-[9px] font-mono text-cyan-200">
                                        {tab.badge}
                                    </span>
                                )}
                            </div>
                            <span className="truncate max-w-full">{tab.label}</span>
                        </button>
                    );
                })}
            </nav>

            {/* Scrollable Contextual Content — Zero Horizontal Scroll (`studio-scroll`) */}
            <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
                {/* =========================================================
                    TAB 1: MÍDIA (Natural Mapping & Proximity — Norman #2)
                   ========================================================= */}
                {activeTab === 'media' && (
                    <div className="space-y-3.5">
                        {/* Block 1: Audio Source */}
                        <section className="p-3.5 rounded-xl border border-white/10 bg-white/[0.025] space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-white flex items-center gap-2">
                                    <Music size={14} className="text-cyan-400" />
                                    Música / Faixa de Áudio
                                </span>
                                {fileName && (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                        Carregada
                                    </span>
                                )}
                            </div>

                            <div className="text-xs text-slate-300 truncate bg-black/40 px-3 py-2 rounded-lg border border-white/8">
                                {fileName || 'Nenhuma música selecionada'}
                            </div>

                            <div className="grid grid-cols-5 gap-2">
                                <button
                                    onClick={() => audioInputRef.current?.click()}
                                    className="col-span-3 py-2 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-all"
                                >
                                    <Upload size={13} />
                                    {fileName ? 'Trocar Música' : 'Abrir Música'}
                                </button>
                                <button
                                    onClick={onPlayOfflineDemo}
                                    className="col-span-2 py-2 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all"
                                    title="Carregar batida sintetizada offline"
                                >
                                    <Volume2 size={13} className="text-emerald-400" />
                                    Batida Demo
                                </button>
                            </div>

                            <input
                                ref={audioInputRef}
                                type="file"
                                accept="audio/*,video/*"
                                className="hidden"
                                onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) onUploadAudio(f);
                                    e.target.value = '';
                                }}
                            />
                        </section>

                        {/* Block 2: Center Orb Artwork & All Orb Geometry Controls Together */}
                        <section className="p-3.5 rounded-xl border border-white/10 bg-white/[0.025] space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-white flex items-center gap-2">
                                    <Hexagon size={14} className="text-amber-400" />
                                    Centro do Orbe
                                </span>
                                {logoImage && (
                                    <button
                                        onClick={onRemoveLogo}
                                        className="text-[11px] text-rose-400 hover:text-rose-300 font-medium"
                                    >
                                        Remover
                                    </button>
                                )}
                            </div>

                            <div className="flex items-center gap-3">
                                <div
                                    onClick={() => logoInputRef.current?.click()}
                                    className={`relative w-16 h-16 shrink-0 border border-dashed border-white/25 hover:border-amber-400 bg-black/50 flex flex-col items-center justify-center cursor-pointer overflow-hidden transition-all ${
                                        scene.overrides.centerCircularMask ? 'rounded-full' : 'rounded-xl'
                                    }`}
                                >
                                    {logoImage ? (
                                        <img src={logoImage} alt="Centro" className="w-full h-full object-cover" />
                                    ) : (
                                        <>
                                            <Upload size={14} className="text-amber-300 mb-0.5" />
                                            <span className="text-[9px] text-slate-400">Logo</span>
                                        </>
                                    )}
                                    <input
                                        ref={logoInputRef}
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) onUploadLogo(f);
                                            e.target.value = '';
                                        }}
                                    />
                                </div>

                                <div className="flex-1 min-w-0 space-y-1.5">
                                    <button
                                        onClick={() => logoInputRef.current?.click()}
                                        className="w-full py-1.5 px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                                    >
                                        <Upload size={12} />
                                        {logoImage ? 'Trocar Imagem' : 'Enviar Imagem Central'}
                                    </button>
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <button
                                            onClick={() => updateOverride('centerCircularMask', true)}
                                            className={`py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                                                scene.overrides.centerCircularMask
                                                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                                    : 'border-white/10 text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            Circular
                                        </button>
                                        <button
                                            onClick={() => updateOverride('centerCircularMask', false)}
                                            className={`py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                                                !scene.overrides.centerCircularMask
                                                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                                    : 'border-white/10 text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            PNG Livre
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-2.5 pt-1 border-t border-white/8">
                                <ControlRow label="Tamanho do Orbe">
                                    <Slider
                                        value={scene.overrides.orbScaleMultiplier}
                                        min={0.45}
                                        max={1.75}
                                        step={0.02}
                                        onChange={(v) => updateOverride('orbScaleMultiplier', v)}
                                        format={(v) => `${Math.round(v * 100)}%`}
                                    />
                                </ControlRow>
                                <ControlRow label="Pulso do Orbe no Grave">
                                    <Slider
                                        value={scene.overrides.orbBeatBounceMultiplier}
                                        min={0}
                                        max={2.4}
                                        step={0.05}
                                        onChange={(v) => updateOverride('orbBeatBounceMultiplier', v)}
                                        format={(v) => `${v.toFixed(2)}x`}
                                    />
                                </ControlRow>

                                {/* Ajustes Internos da Imagem do Orbe (Zoom, Posição, Orientação) */}
                                <div className="p-2.5 rounded-xl bg-black/35 border border-white/8 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10.5px] font-bold text-amber-200">
                                            Enquadrar Imagem do Orbe
                                        </span>
                                        <div className="flex items-center gap-1">
                                            <button
                                                onClick={() =>
                                                    updateOverride(
                                                        'centerImgRotationDeg',
                                                        ((scene.overrides.centerImgRotationDeg - 90 + 540) % 360) - 180
                                                    )
                                                }
                                                className="p-1 rounded bg-white/8 hover:bg-white/15 text-slate-300"
                                                title="Girar 90° anti-horário"
                                            >
                                                <RotateCcw size={11} />
                                            </button>
                                            <button
                                                onClick={() =>
                                                    updateOverride(
                                                        'centerImgRotationDeg',
                                                        ((scene.overrides.centerImgRotationDeg + 90 + 540) % 360) - 180
                                                    )
                                                }
                                                className="p-1 rounded bg-white/8 hover:bg-white/15 text-slate-300"
                                                title="Girar 90° horário"
                                            >
                                                <RotateCw size={11} />
                                            </button>
                                            <button
                                                onClick={() =>
                                                    mutateScene((d) => {
                                                        d.overrides.centerImgZoom = 1;
                                                        d.overrides.centerImgOffsetX = 0;
                                                        d.overrides.centerImgOffsetY = 0;
                                                        d.overrides.centerImgRotationDeg = 0;
                                                    })
                                                }
                                                className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 text-[9.5px] text-slate-300 font-semibold"
                                            >
                                                Reset
                                            </button>
                                        </div>
                                    </div>
                                    <ControlRow label="Zoom da Foto">
                                        <Slider
                                            value={scene.overrides.centerImgZoom}
                                            min={0.4}
                                            max={3.0}
                                            step={0.05}
                                            onChange={(v) => updateOverride('centerImgZoom', v)}
                                            format={(v) => `${v.toFixed(2)}x`}
                                        />
                                    </ControlRow>
                                    <div className="grid grid-cols-2 gap-2">
                                        <ControlRow label="Posição X">
                                            <Slider
                                                value={scene.overrides.centerImgOffsetX}
                                                min={-0.5}
                                                max={0.5}
                                                step={0.01}
                                                onChange={(v) => updateOverride('centerImgOffsetX', v)}
                                                format={(v) => `${Math.round(v * 100)}%`}
                                            />
                                        </ControlRow>
                                        <ControlRow label="Posição Y">
                                            <Slider
                                                value={scene.overrides.centerImgOffsetY}
                                                min={-0.5}
                                                max={0.5}
                                                step={0.01}
                                                onChange={(v) => updateOverride('centerImgOffsetY', v)}
                                                format={(v) => `${Math.round(v * 100)}%`}
                                            />
                                        </ControlRow>
                                    </div>
                                    <ControlRow label="Rotação / Orientação">
                                        <Slider
                                            value={scene.overrides.centerImgRotationDeg}
                                            min={-180}
                                            max={180}
                                            step={1}
                                            onChange={(v) => updateOverride('centerImgRotationDeg', v)}
                                            format={(v) => `${Math.round(v)}°`}
                                        />
                                    </ControlRow>
                                </div>

                                <div className="p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-400/25 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] text-emerald-200 font-bold flex items-center gap-1.5">
                                            <Sparkles size={12} className="text-emerald-300" />
                                            Orbe Inteligente (Bass/Mid/Treble)
                                        </span>
                                        <input
                                            type="checkbox"
                                            checked={Boolean(scene.overrides.smartOrbMode)}
                                            onChange={(e) => updateOverride('smartOrbMode', e.target.checked)}
                                            className="accent-emerald-400 w-4 h-4 cursor-pointer"
                                        />
                                    </div>
                                    {scene.overrides.smartOrbMode && (
                                        <ControlRow label="Intensidade Inteligente">
                                            <Slider
                                                value={scene.overrides.smartOrbIntensity ?? 1.0}
                                                min={0.2}
                                                max={2.0}
                                                step={0.05}
                                                onChange={(v) => updateOverride('smartOrbIntensity', v)}
                                                format={(v) => `${v.toFixed(2)}x`}
                                            />
                                        </ControlRow>
                                    )}
                                </div>

                                <div className="flex items-center justify-between pt-0.5">
                                    <span className="text-[11px] text-slate-300 font-semibold">
                                        Anel de Contorno no Disco
                                    </span>
                                    <input
                                        type="checkbox"
                                        checked={scene.overrides.showCenterBorder}
                                        onChange={(e) => updateOverride('showCenterBorder', e.target.checked)}
                                        className="accent-cyan-400 w-4 h-4 cursor-pointer"
                                    />
                                </div>
                                {scene.overrides.showCenterBorder && (
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <ControlRow label="Espessura">
                                            <Slider
                                                value={scene.overrides.centerBorderWidth}
                                                min={1}
                                                max={10}
                                                step={0.5}
                                                onChange={(v) => updateOverride('centerBorderWidth', v)}
                                            />
                                        </ControlRow>
                                        <ControlRow label="Cor do Anel">
                                            <ColorPicker
                                                value={scene.overrides.centerBorderColor}
                                                onChange={(hex) => updateOverride('centerBorderColor', hex)}
                                            />
                                        </ControlRow>
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* Block 3: Per-Aspect Background Artwork & Full Enquadramento Controls */}
                        <section className="p-3.5 rounded-xl border border-white/10 bg-white/[0.025] space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-white flex items-center gap-2">
                                    <ImageIcon size={14} className="text-purple-400" />
                                    Plano de Fundo ({aspectLabelMap[aspectPreset]})
                                </span>
                                {bgImage && (
                                    <button
                                        onClick={onRemoveBg}
                                        className="text-[11px] text-rose-400 hover:text-rose-300 font-medium"
                                    >
                                        {hasDedicatedBgForAspect ? 'Remover' : 'Limpar'}
                                    </button>
                                )}
                            </div>

                            {/* Quick Aspect Switcher right inside Background card so user can upload 1 bg per format */}
                            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/45 border border-white/10">
                                {(['16:9', '9:16', '1:1'] as const).map((r) => (
                                    <button
                                        key={r}
                                        onClick={() => setAspectPreset(r)}
                                        className={`py-1 rounded-lg text-[10px] font-bold transition-colors ${
                                            aspectPreset === r
                                                ? 'bg-purple-500/25 text-purple-200 border border-purple-400/45'
                                                : 'text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        {r}
                                    </button>
                                ))}
                            </div>

                            <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
                                <span>
                                    {hasDedicatedBgForAspect
                                        ? `Fundo próprio salvo para ${aspectPreset}`
                                        : bgImage
                                        ? `Herdado (envie outro para ${aspectPreset} sem cortar)`
                                        : `Nenhum fundo definido para ${aspectPreset}`}
                                </span>
                                {bgImage && (
                                    <button
                                        onClick={onCopyBgToAllAspects}
                                        className="text-cyan-300 hover:underline font-semibold shrink-0 ml-2"
                                    >
                                        Copiar p/ todos
                                    </button>
                                )}
                            </div>

                            <div
                                onClick={() => bgInputRef.current?.click()}
                                className="relative w-full h-24 rounded-xl border border-dashed border-white/20 hover:border-purple-400/60 bg-black/40 flex flex-col items-center justify-center cursor-pointer overflow-hidden group transition-all"
                            >
                                {bgVideoUrl ? (
                                    <>
                                        <video
                                            src={bgVideoUrl}
                                            muted
                                            loop
                                            autoPlay
                                            playsInline
                                            className="w-full h-full object-cover"
                                        />
                                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-500/85 text-[9px] font-bold text-slate-950">
                                            VÍDEO LOOP
                                        </span>
                                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-semibold text-white transition-opacity">
                                            Trocar Vídeo / Imagem ({aspectPreset})
                                        </div>
                                    </>
                                ) : bgImage ? (
                                    <>
                                        <img src={bgImage} alt="Fundo" className="w-full h-full object-cover" />
                                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-semibold text-white transition-opacity">
                                            Trocar Fundo (IMG / MP4 / WebM)
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <Upload size={16} className="text-purple-300 mb-1" />
                                        <span className="text-xs font-medium text-slate-300">
                                            Enviar Imagem ou Vídeo Loop ({aspectPreset})
                                        </span>
                                    </>
                                )}
                                <input
                                    ref={bgInputRef}
                                    type="file"
                                    accept="image/*,video/mp4,video/webm,video/quicktime"
                                    className="hidden"
                                    onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) onUploadBg(f);
                                        e.target.value = '';
                                    }}
                                />
                            </div>

                            {bgVideoUrl && (
                                <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-400/25 space-y-1.5">
                                    <div className="flex items-center justify-between text-[10px] font-bold text-emerald-200">
                                        <span>Vídeo de Fundo em Loop</span>
                                        <label className="flex items-center gap-1 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={scene.overrides.bgVideoLoop ?? true}
                                                onChange={(e) => updateOverride('bgVideoLoop', e.target.checked)}
                                                className="accent-emerald-400 w-3.5 h-3.5"
                                            />
                                            Loop
                                        </label>
                                    </div>
                                    <ControlRow label="Velocidade do Vídeo">
                                        <Slider
                                            value={scene.overrides.bgVideoSpeed ?? 1.0}
                                            min={0.25}
                                            max={2.0}
                                            step={0.05}
                                            onChange={(v) => updateOverride('bgVideoSpeed', v)}
                                            format={(v) => `${v.toFixed(2)}x`}
                                        />
                                    </ControlRow>
                                </div>
                            )}

                            {/* Chroma Key / Solid Background for Premiere/CapCut/DaVinci */}
                            <div className="p-2 rounded-xl bg-black/35 border border-white/8 space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-bold text-slate-300">
                                        Chroma Key (Exportar p/ Editor)
                                    </span>
                                    {scene.overrides.bgChromaKeyHex && (
                                        <span className="text-[9px] font-mono text-emerald-300 uppercase">
                                            {scene.overrides.bgChromaKeyHex}
                                        </span>
                                    )}
                                </div>
                                <div className="grid grid-cols-4 gap-1">
                                    {[
                                        { hex: '', label: 'Normal' },
                                        { hex: '#00ff00', label: 'Verde' },
                                        { hex: '#0000ff', label: 'Azul' },
                                        { hex: '#000000', label: 'Preto' },
                                    ].map((ck) => (
                                        <button
                                            key={ck.label}
                                            onClick={() => updateOverride('bgChromaKeyHex', ck.hex)}
                                            className={`py-1 rounded-lg text-[9.5px] font-bold border transition-all flex items-center justify-center gap-1 ${
                                                (scene.overrides.bgChromaKeyHex || '') === ck.hex
                                                    ? 'border-emerald-400 bg-emerald-500/20 text-white'
                                                    : 'border-white/10 text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            {ck.hex && (
                                                <span
                                                    className="w-2 h-2 rounded-full border border-white/30"
                                                    style={{ backgroundColor: ck.hex }}
                                                />
                                            )}
                                            {ck.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Background Fit, Zoom, Position & Orientation */}
                            <div className="p-2.5 rounded-xl bg-black/35 border border-white/8 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10.5px] font-bold text-purple-200">
                                        Ajustar, Organizar & Orientar Fundo
                                    </span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            onClick={() =>
                                                updateOverride(
                                                    'bgRotationDeg',
                                                    ((scene.overrides.bgRotationDeg - 90 + 540) % 360) - 180
                                                )
                                            }
                                            className="p-1 rounded bg-white/8 hover:bg-white/15 text-slate-300"
                                            title="Girar 90° anti-horário"
                                        >
                                            <RotateCcw size={11} />
                                        </button>
                                        <button
                                            onClick={() =>
                                                updateOverride(
                                                    'bgRotationDeg',
                                                    ((scene.overrides.bgRotationDeg + 90 + 540) % 360) - 180
                                                )
                                            }
                                            className="p-1 rounded bg-white/8 hover:bg-white/15 text-slate-300"
                                            title="Girar 90° horário"
                                        >
                                            <RotateCw size={11} />
                                        </button>
                                        <button
                                            onClick={() =>
                                                mutateScene((d) => {
                                                    d.overrides.bgZoom = 1;
                                                    d.overrides.bgOffsetX = 0;
                                                    d.overrides.bgOffsetY = 0;
                                                    d.overrides.bgRotationDeg = 0;
                                                    d.overrides.bgFitMode = 'cover';
                                                })
                                            }
                                            className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 text-[9.5px] text-slate-300 font-semibold"
                                        >
                                            Reset
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-3 gap-1">
                                    {(
                                        [
                                            { id: 'cover', label: 'Preencher' },
                                            { id: 'contain', label: 'Inteira' },
                                            { id: 'stretch', label: 'Esticar' },
                                        ] as const
                                    ).map((fm) => (
                                        <button
                                            key={fm.id}
                                            onClick={() => updateOverride('bgFitMode', fm.id)}
                                            className={`py-1 rounded-md text-[10px] font-bold border ${
                                                scene.overrides.bgFitMode === fm.id
                                                    ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                                                    : 'border-white/10 text-slate-400'
                                            }`}
                                        >
                                            {fm.label}
                                        </button>
                                    ))}
                                </div>

                                {scene.overrides.bgFitMode === 'contain' && (
                                    <div className="flex items-center justify-between pt-0.5 px-1">
                                        <span className="text-[10px] text-purple-200 font-semibold">
                                            Preencher Bordas com Blur
                                        </span>
                                        <input
                                            type="checkbox"
                                            checked={scene.overrides.bgBlurredBorder ?? true}
                                            onChange={(e) => updateOverride('bgBlurredBorder', e.target.checked)}
                                            className="accent-purple-400 w-3.5 h-3.5 cursor-pointer"
                                        />
                                    </div>
                                )}

                                <ControlRow label="Zoom do Fundo">
                                    <Slider
                                        value={scene.overrides.bgZoom}
                                        min={0.4}
                                        max={3.0}
                                        step={0.05}
                                        onChange={(v) => updateOverride('bgZoom', v)}
                                        format={(v) => `${v.toFixed(2)}x`}
                                    />
                                </ControlRow>

                                <div className="grid grid-cols-2 gap-2">
                                    <ControlRow label="Posição X">
                                        <Slider
                                            value={scene.overrides.bgOffsetX}
                                            min={-0.5}
                                            max={0.5}
                                            step={0.01}
                                            onChange={(v) => updateOverride('bgOffsetX', v)}
                                            format={(v) => `${Math.round(v * 100)}%`}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Posição Y">
                                        <Slider
                                            value={scene.overrides.bgOffsetY}
                                            min={-0.5}
                                            max={0.5}
                                            step={0.01}
                                            onChange={(v) => updateOverride('bgOffsetY', v)}
                                            format={(v) => `${Math.round(v * 100)}%`}
                                        />
                                    </ControlRow>
                                </div>

                                <ControlRow label="Rotação / Orientação">
                                    <Slider
                                        value={scene.overrides.bgRotationDeg}
                                        min={-180}
                                        max={180}
                                        step={1}
                                        onChange={(v) => updateOverride('bgRotationDeg', v)}
                                        format={(v) => `${Math.round(v)}°`}
                                    />
                                </ControlRow>
                            </div>

                            <div className="space-y-2.5 pt-1 border-t border-white/8">
                                <ControlRow label="Brilho do Fundo">
                                    <Slider
                                        value={scene.overrides.bgDimOpacity}
                                        min={0.1}
                                        max={1.2}
                                        step={0.05}
                                        onChange={(v) => updateOverride('bgDimOpacity', v)}
                                        format={(v) => `${Math.round(v * 100)}%`}
                                    />
                                </ControlRow>
                                <ControlRow label="Desfoque (Blur)">
                                    <Slider
                                        value={scene.overrides.bgBlurAmount}
                                        min={0}
                                        max={12}
                                        step={0.5}
                                        onChange={(v) => updateOverride('bgBlurAmount', v)}
                                    />
                                </ControlRow>
                                <ControlRow label="Impacto de Câmera no Grave (Shake)">
                                    <Slider
                                        value={scene.overrides.bgBeatShakeMultiplier}
                                        min={0}
                                        max={2.5}
                                        step={0.1}
                                        onChange={(v) => updateOverride('bgBeatShakeMultiplier', v)}
                                        format={(v) => `${v.toFixed(1)}x`}
                                    />
                                </ControlRow>
                                <div className="grid grid-cols-2 gap-2">
                                    <ControlRow label="Saturação do Fundo">
                                        <Slider
                                            value={scene.overrides.bgSaturation ?? 1.0}
                                            min={0}
                                            max={2.0}
                                            step={0.05}
                                            onChange={(v) => updateOverride('bgSaturation', v)}
                                            format={(v) => `${Math.round(v * 100)}%`}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Atmosfera (Intensidade)">
                                        <Slider
                                            value={scene.overrides.bgTintStrength ?? 0}
                                            min={0}
                                            max={0.85}
                                            step={0.02}
                                            onChange={(v) => updateOverride('bgTintStrength', v)}
                                            format={(v) => `${Math.round(v * 100)}%`}
                                        />
                                    </ControlRow>
                                </div>
                                {(scene.overrides.bgTintStrength ?? 0) > 0.01 && (
                                    <ControlRow label="Cor da Atmosfera do Fundo">
                                        <ColorPicker
                                            value={scene.overrides.bgTintHex || '#0284c7'}
                                            onChange={(hex) => updateOverride('bgTintHex', hex)}
                                        />
                                    </ControlRow>
                                )}
                                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/8">
                                    <ControlRow label="Fade-in Inicial">
                                        <Slider
                                            value={scene.overrides.introFadeSec ?? 0}
                                            min={0}
                                            max={6}
                                            step={0.2}
                                            onChange={(v) => updateOverride('introFadeSec', v)}
                                            format={(v) => `${v.toFixed(1)}s`}
                                        />
                                    </ControlRow>
                                    <ControlRow label="Fade-out Final">
                                        <Slider
                                            value={scene.overrides.outroFadeSec ?? 0}
                                            min={0}
                                            max={8}
                                            step={0.2}
                                            onChange={(v) => updateOverride('outroFadeSec', v)}
                                            format={(v) => `${v.toFixed(1)}s`}
                                        />
                                    </ControlRow>
                                </div>
                            </div>
                        </section>
                    </div>
                )}

                {/* =========================================================
                    TAB 2: TEMPLATES (Search + Filters — Jakob's Law #1)
                   ========================================================= */}
                {activeTab === 'presets' && (
                    <div className="space-y-3">
                        {/* Search Input */}
                        <div className="relative">
                            <Search
                                size={14}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            />
                            <input
                                type="text"
                                value={presetSearch}
                                onChange={(e) => setPresetSearch(e.target.value)}
                                placeholder="Buscar template ou efeito..."
                                className="w-full bg-black/45 border border-white/12 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 outline-none"
                            />
                        </div>

                        {/* Filter Pills */}
                        {PULSE_PRESET_GALLERY.some((p) => p.category === 'official') && (
                            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
                                {[
                                    { id: 'all', label: `Todos (${PULSE_PRESET_GALLERY.length})` },
                                    {
                                        id: 'orb',
                                        label: `Orbes (${PULSE_PRESET_GALLERY.filter((p) => p.category === 'orb').length})`,
                                    },
                                    {
                                        id: 'official',
                                        label: `Clássicos (${PULSE_PRESET_GALLERY.filter((p) => p.category === 'official').length})`,
                                    },
                                ].map((f) => (
                                    <button
                                        key={f.id}
                                        onClick={() => setPresetFilter(f.id as any)}
                                        className={`py-1.5 rounded-lg text-[10px] font-bold transition-all ${
                                            presetFilter === f.id
                                                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                                                : 'text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* Preset List */}
                        <div className="space-y-2">
                            {filteredPresets.map((entry) => {
                                const isActive = activePresetId === entry.id;
                                return (
                                    <div
                                        key={entry.id}
                                        className={`w-full p-3 rounded-xl border transition-all space-y-2 ${
                                            isActive
                                                ? 'bg-cyan-500/14 border-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.16)]'
                                                : 'bg-white/[0.025] hover:bg-white/[0.05] border-white/10'
                                        }`}
                                    >
                                        <div
                                            onClick={() => onSelectPreset(entry)}
                                            className="flex items-start gap-3 cursor-pointer"
                                        >
                                            <div
                                                className="w-2.5 h-9 rounded-full shrink-0 mt-0.5"
                                                style={{
                                                    backgroundColor: entry.accent,
                                                    boxShadow: `0 0 10px ${entry.accent}88`,
                                                }}
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-bold text-white truncate">
                                                        {entry.name}
                                                    </span>
                                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300 font-mono shrink-0">
                                                        {entry.category === 'orb' ? 'ORBE' : `#${entry.templateIndex}`}
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                                                    {entry.subtitle}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-white/6">
                                            <button
                                                onClick={() => onMergePreset(entry.id)}
                                                className="px-2 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/25 border border-emerald-400/30 text-[10px] font-bold text-emerald-200 flex items-center gap-1 transition-colors"
                                                title="Empilhar ondas, partículas e efeitos deste preset na sua cena atual"
                                            >
                                                <Plus size={10} />
                                                Mesclar na Cena
                                            </button>
                                            <button
                                                onClick={onOpenAddComponent}
                                                className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10px] font-semibold text-cyan-200 flex items-center gap-1 transition-colors"
                                                title="Escolher apenas 1 elemento individual deste ou de outros presets"
                                            >
                                                <Layers size={10} />
                                                Elementos
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Import / Export .viz */}
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8">
                            <button
                                onClick={() => vizInputRef.current?.click()}
                                className="py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                            >
                                <FolderOpen size={13} className="text-cyan-400" />
                                Importar .viz
                            </button>
                            <button
                                onClick={onExportSceneJson}
                                className="py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                            >
                                <Download size={13} className="text-emerald-400" />
                                Salvar .viz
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
                    </div>
                )}

                {/* =========================================================
                    TAB 3: CAMADAS & NOVOS COMPONENTES (Easy Component Adder)
                   ========================================================= */}
                {activeTab === 'elements' && (
                    <div className="space-y-3.5">
                        {/* Primary Add Component Action + 1-Click Orbital Center Particles */}
                        <div className="space-y-2">
                            <button
                                onClick={onOpenAddComponent}
                                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/15 transition-all"
                            >
                                <Plus size={15} />
                                Adicionar Componente / Extrair de Presets
                            </button>
                            <div className="grid grid-cols-3 gap-1.5">
                                <button
                                    onClick={onQuickAddOrganicParticles}
                                    className="py-2 px-1.5 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-emerald-200 font-bold text-[10px] flex items-center justify-center gap-1 transition-all"
                                >
                                    <Sparkles size={12} className="text-emerald-300" />
                                    + Orgânica
                                </button>
                                <button
                                    onClick={onQuickAddBoilingParticles}
                                    className="py-2 px-1.5 rounded-xl bg-orange-500/18 hover:bg-orange-500/28 border border-orange-400/40 text-orange-200 font-bold text-[10px] flex items-center justify-center gap-1 transition-all"
                                >
                                    <Flame size={12} className="text-orange-300" />
                                    + Fervendo
                                </button>
                                <button
                                    onClick={onQuickAddOrbitParticles}
                                    className="py-2 px-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 font-bold text-[10px] flex items-center justify-center gap-1 transition-all"
                                >
                                    <Orbit size={12} className="text-amber-300" />
                                    + Órbita
                                </button>
                            </div>
                        </div>

                        {/* Global Wave Multiplier Box */}
                        <div className="p-3 rounded-xl bg-white/[0.025] border border-white/10 space-y-2.5">
                            <ControlRow label="Altura Global das Ondas">
                                <Slider
                                    value={scene.overrides.waveHeightMultiplier}
                                    min={0.2}
                                    max={2.5}
                                    step={0.05}
                                    onChange={(v) => updateOverride('waveHeightMultiplier', v)}
                                    format={(v) => `${v.toFixed(2)}x`}
                                />
                            </ControlRow>
                            <ControlRow label="Suavidade Extra (Softness)">
                                <Slider
                                    value={scene.overrides.waveSoftnessOffset}
                                    min={-10}
                                    max={16}
                                    step={1}
                                    onChange={(v) => updateOverride('waveSoftnessOffset', v)}
                                    format={(v) => (v >= 0 ? `+${v}` : `${v}`)}
                                />
                            </ControlRow>
                        </div>

                        {/* HyperFrames Overlay Widgets List (if any added) */}
                        {widgets.length > 0 && (
                            <div className="space-y-2">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 px-1">
                                    Componentes Gráficos HyperFrames ({widgets.length})
                                </div>
                                {widgets.map((w) => {
                                    const isExp = expandedWidgetId === w.id;
                                    const updateW = (patch: Partial<HyperFramesWidget>) =>
                                        setWidgets((prev) =>
                                            prev.map((item) => (item.id === w.id ? { ...item, ...patch } : item))
                                        );
                                    return (
                                        <div
                                            key={w.id}
                                            className="bg-amber-500/[0.04] border border-amber-400/20 rounded-xl overflow-hidden"
                                        >
                                            <div
                                                onClick={() => setExpandedWidgetId(isExp ? null : w.id)}
                                                className="flex items-center p-2.5 cursor-pointer hover:bg-white/[0.04]"
                                            >
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        updateW({ visible: !w.visible });
                                                    }}
                                                    className={`p-1.5 rounded-lg mr-2 ${
                                                        w.visible ? 'text-amber-300 bg-amber-500/15' : 'text-slate-600'
                                                    }`}
                                                >
                                                    {w.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                                                </button>
                                                <div className="flex-1 min-w-0">
                                                    <div className="text-xs font-bold text-white truncate">
                                                        {w.name}
                                                    </div>
                                                    <div className="text-[10px] text-amber-200/70">
                                                        HyperFrames • {w.kind}
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setWidgets((prev) => prev.filter((i) => i.id !== w.id));
                                                    }}
                                                    className="p-1.5 text-rose-400 hover:bg-rose-500/15 rounded-lg"
                                                    title="Remover componente"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                                {isExp ? (
                                                    <ChevronDown size={14} className="text-slate-400 ml-1" />
                                                ) : (
                                                    <ChevronRight size={14} className="text-slate-400 ml-1" />
                                                )}
                                            </div>

                                            {isExp && (
                                                <div className="p-3 bg-black/40 border-t border-white/8 space-y-2.5">
                                                    <ControlRow label="Texto Principal">
                                                        <input
                                                            type="text"
                                                            value={w.primaryText}
                                                            onChange={(e) => updateW({ primaryText: e.target.value })}
                                                            placeholder="Título ou @canal"
                                                            className="w-full bg-black/45 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                                                        />
                                                    </ControlRow>
                                                    {w.kind === 'title-card' && (
                                                        <ControlRow label="Subtítulo / Artista">
                                                            <input
                                                                type="text"
                                                                value={w.secondaryText}
                                                                onChange={(e) =>
                                                                    updateW({ secondaryText: e.target.value })
                                                                }
                                                                placeholder="Artista"
                                                                className="w-full bg-black/45 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                                                            />
                                                        </ControlRow>
                                                    )}
                                                    <div className="grid grid-cols-2 gap-2.5">
                                                        <ControlRow label="Posição X">
                                                            <Slider
                                                                value={w.x}
                                                                min={8}
                                                                max={92}
                                                                step={1}
                                                                onChange={(v) => updateW({ x: v })}
                                                                format={(v) => `${v}%`}
                                                            />
                                                        </ControlRow>
                                                        <ControlRow label="Posição Y">
                                                            <Slider
                                                                value={w.y}
                                                                min={8}
                                                                max={92}
                                                                step={1}
                                                                onChange={(v) => updateW({ y: v })}
                                                                format={(v) => `${v}%`}
                                                            />
                                                        </ControlRow>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2.5">
                                                        <ControlRow label="Escala">
                                                            <Slider
                                                                value={w.scale}
                                                                min={0.6}
                                                                max={1.8}
                                                                step={0.05}
                                                                onChange={(v) => updateW({ scale: v })}
                                                                format={(v) => `${v.toFixed(2)}x`}
                                                            />
                                                        </ControlRow>
                                                        <ControlRow label="Cor Destaque">
                                                            <ColorPicker
                                                                value={w.accentColor}
                                                                onChange={(hex) => updateW({ accentColor: hex })}
                                                            />
                                                        </ControlRow>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Native Pulse WebGL Scene Layers — Every Component Type 100% Editable with Universal Material Colors! */}
                        <div className="space-y-2">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 px-1">
                                Componentes Individuais da Cena ({editableElements.length})
                            </div>
                            {editableElements.map(({ compIdx, elemIdx, el }) => (
                                <PulseLayerInspectorCard
                                    key={el.id}
                                    compIdx={compIdx}
                                    elemIdx={elemIdx}
                                    totalInComp={scene.compositions[compIdx]?.elements.length || 1}
                                    el={el}
                                    isExpanded={expandedElemId === el.id}
                                    onToggleExpand={() =>
                                        setExpandedElemId(expandedElemId === el.id ? null : el.id)
                                    }
                                    mutateScene={mutateScene}
                                />
                            ))}
                        </div>
                    </div>
                )}

                {/* =========================================================
                    TAB 4: ÁUDIO DSP & ILUMINAÇÃO GLOW
                   ========================================================= */}
                {activeTab === 'fx' && (
                    <div className="space-y-3.5">
                        {/* Section 1: Glow Halos */}
                        <section className="p-3.5 rounded-xl border border-white/10 bg-white/[0.025] space-y-3">
                            <div className="text-xs font-bold text-white flex items-center gap-2">
                                <Wand2 size={14} className="text-cyan-400" />
                                Iluminação Neon (BlurStack GPU)
                            </div>
                            <ControlRow label="Intensidade Geral do Glow">
                                <Slider
                                    value={scene.overrides.glowIntensityMultiplier}
                                    min={0}
                                    max={2.5}
                                    step={0.05}
                                    onChange={(v) => updateOverride('glowIntensityMultiplier', v)}
                                    format={(v) => `${v.toFixed(2)}x`}
                                />
                            </ControlRow>

                            {blurEffects.map(({ compIdx, elemIdx, el }, idx) => (
                                <div
                                    key={el.id}
                                    className="p-3 rounded-xl bg-black/35 border border-white/8 space-y-2.5"
                                >
                                    <div className="text-[10px] font-bold uppercase text-slate-400">
                                        Halo #{idx + 1} (Comp[{el.sourceCompositionIndex}])
                                    </div>
                                    <ControlRow label="Raio de Difusão">
                                        <Slider
                                            value={el.blurRadius}
                                            min={0.2}
                                            max={5}
                                            step={0.1}
                                            onChange={(v) =>
                                                mutateScene((draft) => {
                                                    (
                                                        draft.compositions[compIdx].elements[
                                                            elemIdx
                                                        ] as PulseBlurEffectElement
                                                    ).blurRadius = v;
                                                })
                                            }
                                        />
                                    </ControlRow>
                                    <ControlRow label="Alcance do Halo">
                                        <Slider
                                            value={el.blurMultiplier}
                                            min={0.5}
                                            max={8}
                                            step={0.2}
                                            onChange={(v) =>
                                                mutateScene((draft) => {
                                                    (
                                                        draft.compositions[compIdx].elements[
                                                            elemIdx
                                                        ] as PulseBlurEffectElement
                                                    ).blurMultiplier = v;
                                                })
                                            }
                                        />
                                    </ControlRow>
                                    <ControlRow label="Cores do Halo (Interno ↔ Externo)">
                                        <div className="grid grid-cols-2 gap-2">
                                            <ColorPicker
                                                value={rgbaToHex(el.layer1Color)}
                                                onChange={(hex) =>
                                                    mutateScene((draft) => {
                                                        const b = draft.compositions[compIdx].elements[
                                                            elemIdx
                                                        ] as PulseBlurEffectElement;
                                                        b.layer1Color = hexToRgba(hex, b.layer1Color.a);
                                                    })
                                                }
                                            />
                                            <ColorPicker
                                                value={rgbaToHex(el.layer2Color)}
                                                onChange={(hex) =>
                                                    mutateScene((draft) => {
                                                        const b = draft.compositions[compIdx].elements[
                                                            elemIdx
                                                        ] as PulseBlurEffectElement;
                                                        b.layer2Color = hexToRgba(hex, b.layer2Color.a);
                                                        if (b.layer2Scale[0] === 0) b.layer2Scale = [1.12, 1.12];
                                                    })
                                                }
                                            />
                                        </div>
                                    </ControlRow>
                                </div>
                            ))}
                        </section>

                        {/* Section 1B: Cinema Camera, God Rays, Shockwave, Glitch & Film FX */}
                        <section className="p-3.5 rounded-xl border border-cyan-400/20 bg-cyan-500/[0.03] space-y-3">
                            <div className="text-xs font-bold text-white flex items-center gap-2">
                                <Sparkles size={14} className="text-amber-300" />
                                Câmera, Atmosfera & Cinema FX
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <ControlRow label="Camera Shake">
                                    <Slider
                                        value={scene.overrides.cinemaCameraShake ?? 0}
                                        min={0}
                                        max={1.5}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaCameraShake', v)}
                                    />
                                </ControlRow>
                                <ControlRow label="Bass Zoom (Punch)">
                                    <Slider
                                        value={scene.overrides.cinemaBassZoom ?? 0}
                                        min={0}
                                        max={1.5}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaBassZoom', v)}
                                    />
                                </ControlRow>
                            </div>

                            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                                <ControlRow label="God Rays (Raios atrás do Orbe)">
                                    <Slider
                                        value={scene.overrides.cinemaGodRays ?? 0}
                                        min={0}
                                        max={1.5}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaGodRays', v)}
                                    />
                                </ControlRow>
                                <input
                                    type="color"
                                    value={scene.overrides.cinemaGodRaysColor || '#34d399'}
                                    onChange={(e) => updateOverride('cinemaGodRaysColor', e.target.value)}
                                    className="w-7 h-7 rounded cursor-pointer border border-white/20 bg-transparent"
                                    title="Cor dos God Rays"
                                />
                            </div>

                            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                                <ControlRow label="Shockwave no Grave (Ondas)">
                                    <Slider
                                        value={scene.overrides.cinemaShockwave ?? 0}
                                        min={0}
                                        max={1.5}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaShockwave', v)}
                                    />
                                </ControlRow>
                                <input
                                    type="color"
                                    value={scene.overrides.cinemaShockwaveColor || '#00f2fe'}
                                    onChange={(e) => updateOverride('cinemaShockwaveColor', e.target.value)}
                                    className="w-7 h-7 rounded cursor-pointer border border-white/20 bg-transparent"
                                    title="Cor do Shockwave"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-white/8">
                                <ControlRow label="Glitch Digital">
                                    <Slider
                                        value={scene.overrides.cinemaGlitch ?? 0}
                                        min={0}
                                        max={1.5}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaGlitch', v)}
                                    />
                                </ControlRow>
                                <ControlRow label="Scanlines (VHS/CRT)">
                                    <Slider
                                        value={scene.overrides.cinemaScanlines ?? 0}
                                        min={0}
                                        max={1.0}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaScanlines', v)}
                                    />
                                </ControlRow>
                                <ControlRow label="Grão de Filme">
                                    <Slider
                                        value={scene.overrides.cinemaFilmGrain ?? 0}
                                        min={0}
                                        max={1.0}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaFilmGrain', v)}
                                    />
                                </ControlRow>
                                <ControlRow label="Vinheta Óptica">
                                    <Slider
                                        value={scene.overrides.cinemaVignette ?? 0}
                                        min={0}
                                        max={1.0}
                                        step={0.05}
                                        onChange={(v) => updateOverride('cinemaVignette', v)}
                                    />
                                </ControlRow>
                            </div>
                        </section>

                        {/* Section 2: Native AudioProvider DSP */}
                        {primaryAp && (
                            <section className="p-3.5 rounded-xl border border-white/10 bg-white/[0.025] space-y-3">
                                <div className="text-xs font-bold text-white flex items-center gap-2">
                                    <Sliders size={14} className="text-emerald-400" />
                                    Sensibilidade & Frequências (DSP Pulse)
                                </div>
                                <ControlRow label="Sensibilidade / Ganho Geral">
                                    <Slider
                                        value={primaryAp.outputMultiplier}
                                        min={0.15}
                                        max={3.0}
                                        step={0.05}
                                        onChange={(v) =>
                                            mutateScene((d) => {
                                                d.audioProviders[0].outputMultiplier = v;
                                            })
                                        }
                                    />
                                </ControlRow>
                                <ControlRow label="Resolução da Onda (Pontos)">
                                    <Slider
                                        value={primaryAp.sampleOutCount}
                                        min={32}
                                        max={320}
                                        step={4}
                                        onChange={(v) =>
                                            mutateScene((d) => {
                                                d.audioProviders[0].sampleOutCount = v;
                                            })
                                        }
                                    />
                                </ControlRow>
                                <ControlRow label="Velocidade de Resposta">
                                    <Slider
                                        value={primaryAp.smooth}
                                        min={0.15}
                                        max={2.0}
                                        step={0.05}
                                        onChange={(v) =>
                                            mutateScene((d) => {
                                                d.audioProviders[0].smooth = v;
                                            })
                                        }
                                    />
                                </ControlRow>
                                <ControlRow label="Frequência Máxima Analisada (Hz)">
                                    <Slider
                                        value={primaryAp.higherHz}
                                        min={400}
                                        max={18000}
                                        step={100}
                                        onChange={(v) =>
                                            mutateScene((d) => {
                                                d.audioProviders[0].higherHz = v;
                                            })
                                        }
                                        format={(v) => `${Math.round(v)}`}
                                    />
                                </ControlRow>
                                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1">
                                    <span>Espelhar Espectro 360° (Simétrico)</span>
                                    <input
                                        type="checkbox"
                                        checked={primaryAp.mirrorSamples}
                                        onChange={(e) =>
                                            mutateScene((d) => {
                                                d.audioProviders[0].mirrorSamples = e.target.checked;
                                            })
                                        }
                                        className="accent-cyan-400 w-4 h-4"
                                    />
                                </label>
                            </section>
                        )}

                        {/* Section 3: Native .viz Text Metadata */}
                        <section className="p-3.5 rounded-xl border border-white/10 bg-white/[0.025] space-y-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-white">Metadados da Faixa</span>
                                <input
                                    type="checkbox"
                                    checked={scene.overrides.showTextElements}
                                    onChange={(e) => updateOverride('showTextElements', e.target.checked)}
                                    className="accent-cyan-400 w-4 h-4"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    placeholder="Artista"
                                    value={scene.overrides.customArtist}
                                    onChange={(e) => updateOverride('customArtist', e.target.value)}
                                    className="bg-black/45 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                                />
                                <input
                                    type="text"
                                    placeholder="Título da Música"
                                    value={scene.overrides.customTitle}
                                    onChange={(e) => updateOverride('customTitle', e.target.value)}
                                    className="bg-black/45 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                                />
                            </div>
                        </section>
                    </div>
                )}
            </div>
        </aside>
    );
};
