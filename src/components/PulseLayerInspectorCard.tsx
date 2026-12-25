import React, { useRef } from 'react';
import {
    ArrowDown,
    ArrowUp,
    ChevronDown,
    ChevronRight,
    Copy,
    Eye,
    EyeOff,
    Palette,
    Plus,
    Trash2,
    Upload,
    X,
} from 'lucide-react';
import {
    hexToRgba,
    rgbaToHex,
    type PulseAudioBand,
    type PulseBarsElement,
    type PulseBlendMode,
    type PulseBlurEffectElement,
    type PulseImageElement,
    type PulseMaterialColorMode,
    type PulseMirrorEffectElement,
    type PulseMotionBlurEffectElement,
    type PulseParticlesElement,
    type PulseRgbSplitEffectElement,
    type PulseScene,
    type PulseSceneElement,
    type PulseTextElement,
} from '../engine/pulse/PulseSceneParser';

type EditableVizElement = Exclude<PulseSceneElement, { objType: 'AudioProvider' }>;

interface PulseLayerInspectorCardProps {
    compIdx: number;
    elemIdx: number;
    totalInComp: number;
    el: EditableVizElement;
    isExpanded: boolean;
    onToggleExpand: () => void;
    mutateScene: (mutator: (draft: PulseScene) => void) => void;
}

const MATERIAL_PALETTE_PRESETS: Array<{ name: string; colors: string[] }> = [
    { name: 'Ouro Tropical', colors: ['#22ff14', '#ffee00', '#ff2a00'] },
    { name: 'Cyber Neon', colors: ['#00f2fe', '#7c3aed', '#ff0080', '#00ff88'] },
    { name: 'Fogo Solar', colors: ['#ffbe0b', '#fb5607', '#ff006e', '#fde047'] },
    { name: 'Esmeralda', colors: ['#10b981', '#a3e635', '#fef08a'] },
    { name: 'Cristal', colors: ['#38bdf8', '#e0f2fe', '#c084fc', '#f472b6'] },
];

const QUICK_SINGLE_SWATCHES = ['#ffd60a', '#22ff14', '#00f2fe', '#ff2a5f', '#c084fc', '#ff7b00', '#ffffff'];

const TYPE_PT_BADGE: Record<EditableVizElement['objType'], string> = {
    Bars: 'Onda / Barras',
    Particles: 'Partículas',
    Image: 'Imagem / Flare',
    BlurEffect: 'Glow Stack',
    MotionBlurEffect: 'Motion Blur',
    RgbSplitEffect: 'RGB Split',
    MirrorEffect: 'Espelho',
    Text: 'Texto GPU',
};

const Row = ({
    label,
    hint,
    children,
}: {
    label: string;
    hint?: string;
    children: React.ReactNode;
}) => (
    <div className="space-y-1 min-w-0">
        <div className="flex justify-between items-center gap-2 text-[10px] text-slate-300 font-semibold">
            <span className="truncate">{label}</span>
            {hint && <span className="text-[9.5px] text-slate-500 shrink-0">{hint}</span>}
        </div>
        {children}
    </div>
);

const MiniSlider = ({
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
            value={Number.isFinite(value) ? value : min}
            onChange={(e) => onChange(Number(e.target.value))}
            className="flex-1 min-w-0 h-1.5 bg-white/12 rounded-lg appearance-none cursor-pointer accent-cyan-400 hover:accent-cyan-300"
        />
        <span className="text-[10px] font-mono text-cyan-200 w-12 shrink-0 text-right tabular-nums">
            {format(Number.isFinite(value) ? value : min)}
        </span>
    </div>
);

const MiniColorInput = ({ value, onChange }: { value: string; onChange: (hex: string) => void }) => (
    <div className="flex gap-1.5 items-center min-w-0">
        <div className="relative w-6 h-6 rounded-md overflow-hidden border border-white/25 shrink-0">
            <input
                type="color"
                value={value && value.startsWith('#') ? value.slice(0, 7) : '#00f2fe'}
                onChange={(e) => onChange(e.target.value)}
                className="absolute inset-0 w-[160%] h-[160%] -top-[30%] -left-[30%] cursor-pointer p-0 border-none"
            />
        </div>
        <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 min-w-0 bg-black/40 border border-white/10 rounded-md px-1.5 py-1 text-[10px] font-mono text-slate-200 focus:border-cyan-400 outline-none uppercase"
        />
    </div>
);

function getElementDefaultColors(el: EditableVizElement): [string, string] {
    switch (el.objType) {
        case 'Bars':
            return [
                el.segment1.colorFromHex || rgbaToHex(el.segment1.colorFrom),
                el.segment1.colorToHex || rgbaToHex(el.segment1.colorTo),
            ];
        case 'Particles':
            return [rgbaToHex(el.colorFrom), rgbaToHex(el.colorTo)];
        case 'Image':
            return [rgbaToHex(el.color), rgbaToHex(el.colorTo)];
        case 'BlurEffect':
            return [rgbaToHex(el.layer1Color), rgbaToHex(el.layer2Color)];
        case 'RgbSplitEffect':
            return [rgbaToHex(el.splitColor0), rgbaToHex(el.splitColor2)];
        case 'MotionBlurEffect':
        case 'MirrorEffect':
        case 'Text': {
            const h = rgbaToHex(el.color);
            return [h, h];
        }
    }
}

function applyColorsToNativeFields(target: EditableVizElement, mode: PulseMaterialColorMode, palette: string[]) {
    target.materialColorMode = mode;
    target.materialPalette = [...palette];
    const h0 = palette[0] || '#00f2fe';
    const h1 = mode === 'single' ? h0 : palette[1] || h0;
    const h2 = mode === 'single' ? h0 : palette[2] || h1;

    switch (target.objType) {
        case 'Bars': {
            target.segment1.colorFromHex = h0;
            target.segment1.colorToHex = h1;
            target.segment1.colorFrom = hexToRgba(h0, target.segment1.colorFrom.a);
            target.segment1.colorTo = hexToRgba(h1, target.segment1.colorTo.a);
            break;
        }
        case 'Particles': {
            target.colorFrom = hexToRgba(h0, Math.max(0.25, target.colorFrom.a));
            target.colorTo = hexToRgba(h1, Math.max(0.25, target.colorTo.a));
            break;
        }
        case 'Image': {
            target.color = hexToRgba(h0, target.color.a);
            target.colorTo = hexToRgba(h1, target.colorTo.a);
            break;
        }
        case 'BlurEffect': {
            target.layer1Color = hexToRgba(h0, Math.max(0.3, target.layer1Color.a));
            target.layer2Color = hexToRgba(h1, Math.max(0.22, target.layer2Color.a || 0.3));
            if (target.layer2Scale[0] === 0) target.layer2Scale = [1.05, 1.05];
            if (palette.length >= 3 || mode === 'rainbow') {
                target.layer3Color = hexToRgba(h2, Math.max(0.18, target.layer3Color.a || 0.22));
                if (target.layer3Scale[0] === 0) target.layer3Scale = [1.1, 1.1];
            }
            break;
        }
        case 'RgbSplitEffect': {
            target.splitColor0 = hexToRgba(h0, 1);
            target.splitColor1 = hexToRgba(h1, 1);
            target.splitColor2 = hexToRgba(h2, 1);
            break;
        }
        case 'MotionBlurEffect':
        case 'MirrorEffect':
        case 'Text': {
            target.color = hexToRgba(h0, target.color.a);
            break;
        }
    }
}

export const PulseLayerInspectorCard: React.FC<PulseLayerInspectorCardProps> = ({
    compIdx,
    elemIdx,
    totalInComp,
    el,
    isExpanded,
    onToggleExpand,
    mutateScene,
}) => {
    const customImgInputRef = useRef<HTMLInputElement>(null);

    const mutateThis = (fn: (target: EditableVizElement) => void) => {
        mutateScene((draft) => {
            const t = draft.compositions[compIdx]?.elements[elemIdx];
            if (t && t.objType !== 'AudioProvider') {
                fn(t);
            }
        });
    };

    const [defC0, defC1] = getElementDefaultColors(el);
    const activeMode: PulseMaterialColorMode =
        el.materialColorMode || (defC0.toLowerCase() === defC1.toLowerCase() ? 'single' : 'dual');
    const activePalette: string[] =
        el.materialPalette && el.materialPalette.length > 0
            ? el.materialPalette
            : activeMode === 'single'
            ? [defC0]
            : [defC0, defC1, '#ffbe0b'];

    const headerSwatches =
        activeMode === 'rainbow'
            ? ['#ff2a5f', '#ffbe0b', '#22ff14', '#00f2fe', '#c084fc']
            : activeMode === 'single'
            ? [activePalette[0] || defC0]
            : activeMode === 'palette'
            ? activePalette.slice(0, 5)
            : [activePalette[0] || defC0, activePalette[1] || defC1];

    const beatTerm = el.measureScale.find((m) => m.what === 'Beat');
    const beatPulseVal = beatTerm ? beatTerm.a : 0;
    const rotTerm = el.measureRot.find((m) => m.what === 'TotalTime');
    const rotSpeedVal = rotTerm ? rotTerm.a : 0;

    const handleCustomLayerImageUpload = (file: File) => {
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            if (!dataUrl) return;
            mutateThis((t) => {
                if (t.objType === 'Image') {
                    t.customImage = dataUrl;
                    if (t.role === 'background') t.role = 'overlay';
                }
            });
        };
        reader.readAsDataURL(file);
    };

    return (
        <div
            className={`border rounded-xl overflow-hidden transition-colors ${
                isExpanded
                    ? 'bg-[#0e1525] border-cyan-400/45 shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
                    : 'bg-white/[0.03] border-white/10 hover:border-white/20'
            }`}
        >
            {/* Card Header */}
            <div
                onClick={onToggleExpand}
                className={`flex items-center gap-1.5 p-2.5 cursor-pointer hover:bg-white/[0.04] ${
                    isExpanded ? 'bg-cyan-500/[0.07] border-b border-white/10' : ''
                }`}
            >
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        mutateThis((t) => {
                            t.visible = !t.visible;
                        });
                    }}
                    className={`p-1.5 rounded-lg shrink-0 ${
                        el.visible ? 'text-cyan-300 bg-cyan-500/12' : 'text-slate-600 bg-white/[0.03]'
                    }`}
                    title={el.visible ? 'Ocultar componente' : 'Mostrar componente'}
                >
                    {el.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>

                <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-white truncate">{el.name}</div>
                    <div className="flex items-center gap-1.5 text-[9.5px] text-slate-400">
                        <span className="text-cyan-200/80 font-semibold">{TYPE_PT_BADGE[el.objType]}</span>
                        <span>•</span>
                        <span>Comp[{compIdx}]</span>
                    </div>
                </div>

                {/* Live Material Color Swatches */}
                <div className="flex -space-x-1 mr-1 shrink-0">
                    {headerSwatches.map((hex, i) => (
                        <span
                            key={i}
                            className="w-3 h-3 rounded-full ring-1 ring-black/80"
                            style={{ backgroundColor: hex }}
                        />
                    ))}
                </div>

                {/* Reorder Up/Down inside Composition */}
                <button
                    disabled={elemIdx <= 0}
                    onClick={(e) => {
                        e.stopPropagation();
                        mutateScene((draft) => {
                            const arr = draft.compositions[compIdx].elements;
                            if (elemIdx > 0) {
                                const tmp = arr[elemIdx - 1];
                                arr[elemIdx - 1] = arr[elemIdx];
                                arr[elemIdx] = tmp;
                            }
                        });
                    }}
                    className="p-1 text-slate-400 hover:text-white disabled:opacity-25 rounded hover:bg-white/10"
                    title="Mover para trás na camada"
                >
                    <ArrowUp size={11} />
                </button>
                <button
                    disabled={elemIdx >= totalInComp - 1}
                    onClick={(e) => {
                        e.stopPropagation();
                        mutateScene((draft) => {
                            const arr = draft.compositions[compIdx].elements;
                            if (elemIdx < arr.length - 1) {
                                const tmp = arr[elemIdx + 1];
                                arr[elemIdx + 1] = arr[elemIdx];
                                arr[elemIdx] = tmp;
                            }
                        });
                    }}
                    className="p-1 text-slate-400 hover:text-white disabled:opacity-25 rounded hover:bg-white/10"
                    title="Mover para frente na camada"
                >
                    <ArrowDown size={11} />
                </button>

                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        mutateScene((draft) => {
                            const orig = draft.compositions[compIdx].elements[elemIdx];
                            const copy = JSON.parse(JSON.stringify(orig));
                            copy.id = `${orig.id}-copy-${Date.now()}`;
                            copy.name = `${orig.name} (Cópia)`;
                            draft.compositions[compIdx].elements.splice(elemIdx + 1, 0, copy);
                        });
                    }}
                    className="p-1 text-slate-300 hover:text-white rounded hover:bg-white/10"
                    title="Duplicar componente"
                >
                    <Copy size={11} />
                </button>
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        mutateScene((draft) => {
                            draft.compositions[compIdx].elements.splice(elemIdx, 1);
                        });
                    }}
                    className="p-1 text-rose-400 hover:bg-rose-500/15 rounded"
                    title="Remover componente"
                >
                    <Trash2 size={11} />
                </button>
                {isExpanded ? (
                    <ChevronDown size={13} className="text-cyan-300 shrink-0" />
                ) : (
                    <ChevronRight size={13} className="text-slate-400 shrink-0" />
                )}
            </div>

            {/* Expanded Full Individual Component Inspector */}
            {isExpanded && (
                <div className="p-3 bg-black/45 space-y-3.5">
                    {/* BLOCK 1: Name & Blend Mode */}
                    <div className="grid grid-cols-2 gap-2">
                        <Row label="Nome do Componente">
                            <input
                                type="text"
                                value={el.name}
                                onChange={(e) =>
                                    mutateThis((t) => {
                                        t.name = e.target.value;
                                    })
                                }
                                className="w-full bg-black/45 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white outline-none focus:border-cyan-400"
                            />
                        </Row>
                        <Row label="Fusão (Blend)">
                            <select
                                value={el.blendMode}
                                onChange={(e) =>
                                    mutateThis((t) => {
                                        t.blendMode = e.target.value as PulseBlendMode;
                                    })
                                }
                                className="w-full bg-black/45 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-cyan-400"
                            >
                                <option value="Alpha">Alpha (Sólido)</option>
                                <option value="Add">Add (Neon / Morph)</option>
                                <option value="Screen">Screen (Suave)</option>
                                <option value="PreMulAlpha">PreMulAlpha</option>
                                <option value="AddAlpha">AddAlpha</option>
                            </select>
                        </Row>
                    </div>

                    {/* BLOCK 1B: Per-Layer Audio Frequency Band Reactivity */}
                    <div className="space-y-1">
                        <div className="flex justify-between items-center text-[10px] text-slate-300 font-semibold">
                            <span>Banda de Reatividade da Camada</span>
                            <span className="text-[9px] text-cyan-300/90">
                                {(() => {
                                    const cur = el.audioBand || (el.objType === 'Bars' ? 'All' : 'Beat');
                                    return cur === 'All'
                                        ? 'Todas (Espectro Completo)'
                                        : cur === 'Bass'
                                        ? 'Grave'
                                        : cur === 'Mid'
                                        ? 'Médio'
                                        : cur === 'Treble'
                                        ? 'Agudo'
                                        : 'Beat';
                                })()}
                            </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1 p-0.5 rounded-lg bg-black/50 border border-white/10">
                            {(
                                [
                                    { id: 'All', label: 'Todas' },
                                    { id: 'Beat', label: 'Beat' },
                                    { id: 'Bass', label: 'Grave' },
                                    { id: 'Mid', label: 'Médio' },
                                    { id: 'Treble', label: 'Agudo' },
                                ] as Array<{ id: PulseAudioBand; label: string }>
                            ).map((b) => {
                                const isActive = (el.audioBand || (el.objType === 'Bars' ? 'All' : 'Beat')) === b.id;
                                return (
                                    <button
                                        key={b.id}
                                        onClick={() =>
                                            mutateThis((t) => {
                                                t.audioBand = b.id;
                                            })
                                        }
                                        className={`py-1 rounded-md text-[9px] font-bold transition-all ${
                                            isActive
                                                ? b.id === 'All'
                                                    ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/50'
                                                    : b.id === 'Bass'
                                                    ? 'bg-rose-500/30 text-rose-200 border border-rose-400/50'
                                                    : b.id === 'Mid'
                                                    ? 'bg-amber-500/30 text-amber-200 border border-amber-400/50'
                                                    : b.id === 'Treble'
                                                    ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
                                                    : 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/50'
                                                : 'text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        {b.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* BLOCK 2: UNIVERSAL MATERIAL & COLORS (Single, Dual, Multi-Color Palette, Rainbow) */}
                    <div className="p-2.5 rounded-xl bg-white/[0.03] border border-cyan-400/20 space-y-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-[10.5px] font-bold text-cyan-200 flex items-center gap-1.5">
                                <Palette size={12} className="text-cyan-400" />
                                Material & Cores do Componente
                            </span>
                        </div>

                        {/* 4 Color Mode Pills */}
                        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-black/50 border border-white/10">
                            {(
                                [
                                    { id: 'single', label: '1 Cor' },
                                    { id: 'dual', label: '2 Cores' },
                                    { id: 'palette', label: 'Multi-Cor' },
                                    { id: 'rainbow', label: 'Arco-Íris' },
                                ] as Array<{ id: PulseMaterialColorMode; label: string }>
                            ).map((m) => (
                                <button
                                    key={m.id}
                                    onClick={() =>
                                        mutateThis((t) => {
                                            let nextPal = [...activePalette];
                                            if (m.id === 'single') {
                                                nextPal = [activePalette[0] || defC0];
                                            } else if (m.id === 'dual' && nextPal.length < 2) {
                                                nextPal = [activePalette[0] || defC0, '#00f2fe'];
                                            } else if (m.id === 'palette' && nextPal.length < 3) {
                                                nextPal = [
                                                    activePalette[0] || defC0,
                                                    activePalette[1] || '#ffee00',
                                                    '#ff2a5f',
                                                    '#00f2fe',
                                                ];
                                            }
                                            applyColorsToNativeFields(t, m.id, nextPal);
                                        })
                                    }
                                    className={`py-1 rounded-md text-[10px] font-bold transition-all ${
                                        activeMode === m.id
                                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/45'
                                            : 'text-slate-400 hover:text-white'
                                    }`}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>

                        {/* Mode-specific Color Controls */}
                        {activeMode === 'single' && (
                            <div className="space-y-2">
                                <MiniColorInput
                                    value={activePalette[0] || defC0}
                                    onChange={(hex) =>
                                        mutateThis((t) => applyColorsToNativeFields(t, 'single', [hex]))
                                    }
                                />
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {QUICK_SINGLE_SWATCHES.map((sw) => (
                                        <button
                                            key={sw}
                                            onClick={() =>
                                                mutateThis((t) => applyColorsToNativeFields(t, 'single', [sw]))
                                            }
                                            className="w-5 h-5 rounded-full border border-white/25 hover:scale-110 transition-transform"
                                            style={{ backgroundColor: sw }}
                                            title={`Aplicar cor única ${sw}`}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}

                        {activeMode === 'dual' && (
                            <div className="grid grid-cols-2 gap-2">
                                <MiniColorInput
                                    value={activePalette[0] || defC0}
                                    onChange={(hex) =>
                                        mutateThis((t) =>
                                            applyColorsToNativeFields(t, 'dual', [hex, activePalette[1] || defC1])
                                        )
                                    }
                                />
                                <MiniColorInput
                                    value={activePalette[1] || defC1}
                                    onChange={(hex) =>
                                        mutateThis((t) =>
                                            applyColorsToNativeFields(t, 'dual', [activePalette[0] || defC0, hex])
                                        )
                                    }
                                />
                            </div>
                        )}

                        {activeMode === 'palette' && (
                            <div className="space-y-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {activePalette.map((hex, idx) => (
                                        <div
                                            key={idx}
                                            className="flex items-center gap-1 bg-black/50 border border-white/15 rounded-lg p-1"
                                        >
                                            <div className="relative w-5 h-5 rounded overflow-hidden">
                                                <input
                                                    type="color"
                                                    value={hex.startsWith('#') ? hex.slice(0, 7) : '#00f2fe'}
                                                    onChange={(e) => {
                                                        const next = [...activePalette];
                                                        next[idx] = e.target.value;
                                                        mutateThis((t) =>
                                                            applyColorsToNativeFields(t, 'palette', next)
                                                        );
                                                    }}
                                                    className="absolute inset-0 w-[170%] h-[170%] -top-[35%] -left-[35%] cursor-pointer border-none p-0"
                                                />
                                            </div>
                                            {activePalette.length > 2 && (
                                                <button
                                                    onClick={() => {
                                                        const next = activePalette.filter((_, i) => i !== idx);
                                                        mutateThis((t) =>
                                                            applyColorsToNativeFields(t, 'palette', next)
                                                        );
                                                    }}
                                                    className="text-slate-400 hover:text-rose-400 px-0.5"
                                                    title="Remover cor"
                                                >
                                                    <X size={10} />
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                    {activePalette.length < 8 && (
                                        <button
                                            onClick={() => {
                                                const extra =
                                                    QUICK_SINGLE_SWATCHES[
                                                        activePalette.length % QUICK_SINGLE_SWATCHES.length
                                                    ];
                                                mutateThis((t) =>
                                                    applyColorsToNativeFields(t, 'palette', [...activePalette, extra])
                                                );
                                            }}
                                            className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-[10px] font-bold text-cyan-200 flex items-center gap-0.5"
                                        >
                                            <Plus size={10} />
                                            Cor
                                        </button>
                                    )}
                                </div>

                                {/* 1-Click Multi-Color Material Presets */}
                                <div className="flex items-center gap-1 flex-wrap">
                                    {MATERIAL_PALETTE_PRESETS.map((pr) => (
                                        <button
                                            key={pr.name}
                                            onClick={() =>
                                                mutateThis((t) =>
                                                    applyColorsToNativeFields(t, 'palette', [...pr.colors])
                                                )
                                            }
                                            className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/12 border border-white/10 text-[9.5px] font-semibold text-slate-200 flex items-center gap-1"
                                        >
                                            <span
                                                className="w-2 h-2 rounded-full"
                                                style={{ backgroundColor: pr.colors[0] }}
                                            />
                                            {pr.name}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {activeMode === 'rainbow' && (
                            <div className="h-3 rounded-full bg-gradient-to-r from-rose-500 via-amber-300 via-emerald-400 via-cyan-400 to-purple-500 border border-white/20" />
                        )}

                        {/* Material Glow, Opacity & Dynamic Hue Cycle */}
                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/8">
                            <Row label="Brilho do Material">
                                <MiniSlider
                                    value={el.materialGlow ?? 1.0}
                                    min={0.2}
                                    max={2.4}
                                    step={0.05}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            t.materialGlow = v;
                                        })
                                    }
                                    format={(v) => `${v.toFixed(2)}x`}
                                />
                            </Row>
                            <Row label="Opacidade">
                                <MiniSlider
                                    value={el.materialOpacity ?? 1.0}
                                    min={0.05}
                                    max={1.2}
                                    step={0.05}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            t.materialOpacity = v;
                                        })
                                    }
                                    format={(v) => `${Math.round(v * 100)}%`}
                                />
                            </Row>
                        </div>
                        <Row label="Ciclo Dinâmico de Cores (Velocidade)">
                            <MiniSlider
                                value={el.materialHueSpeed ?? 0}
                                min={-0.5}
                                max={0.5}
                                step={0.02}
                                onChange={(v) =>
                                    mutateThis((t) => {
                                        t.materialHueSpeed = v;
                                    })
                                }
                            />
                        </Row>
                    </div>

                    {/* BLOCK 3: TYPE-SPECIFIC PARAMETERS */}
                    {el.objType === 'Particles' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2.5">
                            <div className="text-[10.5px] font-bold text-amber-300">
                                Física & Movimento das Partículas
                            </div>
                            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-black/50 border border-white/10">
                                {[
                                    {
                                        id: 'metaballs',
                                        label: 'Gelatina',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'MetaballsGoo',
                                    },
                                    {
                                        id: 'amoeba',
                                        label: 'Ameba',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'AmoebaBlob',
                                    },
                                    {
                                        id: 'orbitgoo',
                                        label: 'Gotas',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'GooeyOrbiters',
                                    },
                                    {
                                        id: 'synapse',
                                        label: 'Sinapses',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'SynapseGoo',
                                    },
                                    {
                                        id: 'organic',
                                        label: 'Orgânico',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'OrganicFloat',
                                    },
                                    {
                                        id: 'boiling',
                                        label: 'Fervendo',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'BoilingOrbit',
                                    },
                                    {
                                        id: 'orbit',
                                        label: 'Órbita',
                                        active:
                                            el.perspectiveDepth <= 1 &&
                                            (el.spawnAreaType === 'CircleOrbit' || el.spawnAreaType === 'Circle'),
                                    },
                                    {
                                        id: '3d',
                                        label: '3D',
                                        active: el.perspectiveDepth > 1,
                                    },
                                    {
                                        id: 'fireworks',
                                        label: 'Fogos',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'FireworksBurst',
                                    },
                                    {
                                        id: 'dna',
                                        label: 'DNA 3D',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'DnaHelix',
                                    },
                                    {
                                        id: 'matrix',
                                        label: 'Matrix',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'MatrixRain',
                                    },
                                    {
                                        id: 'aurora',
                                        label: 'Aurora',
                                        active: el.perspectiveDepth <= 1 && el.spawnAreaType === 'AuroraRibbons',
                                    },
                                    {
                                        id: '2d',
                                        label: '2D',
                                        active:
                                            el.perspectiveDepth <= 1 &&
                                            ![
                                                'CircleOrbit',
                                                'Circle',
                                                'BoilingOrbit',
                                                'OrganicFloat',
                                                'MetaballsGoo',
                                                'AmoebaBlob',
                                                'GooeyOrbiters',
                                                'SynapseGoo',
                                                'FireworksBurst',
                                                'DnaHelix',
                                                'MatrixRain',
                                                'AuroraRibbons',
                                            ].includes(el.spawnAreaType),
                                    },
                                ].map((pm) => (
                                    <button
                                        key={pm.id}
                                        onClick={() =>
                                            mutateThis((t) => {
                                                const p = t as PulseParticlesElement;
                                                if (
                                                    pm.id === 'fireworks' ||
                                                    pm.id === 'dna' ||
                                                    pm.id === 'matrix' ||
                                                    pm.id === 'aurora'
                                                ) {
                                                    p.perspectiveDepth = 0;
                                                    p.spawnAreaType =
                                                        pm.id === 'fireworks'
                                                            ? 'FireworksBurst'
                                                            : pm.id === 'dna'
                                                            ? 'DnaHelix'
                                                            : pm.id === 'matrix'
                                                            ? 'MatrixRain'
                                                            : 'AuroraRibbons';
                                                    p.blendMode = 'Add';
                                                    p.fxDensity = p.fxDensity ?? (pm.id === 'fireworks' ? 34 : pm.id === 'dna' ? 30 : pm.id === 'matrix' ? 38 : 4);
                                                    p.fxReach = p.fxReach ?? 1.05;
                                                    p.fxThreshold = p.fxThreshold ?? 0.32;
                                                } else if (pm.id === 'metaballs' || pm.id === 'amoeba' || pm.id === 'orbitgoo' || pm.id === 'synapse') {
                                                    p.perspectiveDepth = 0;
                                                    p.spawnAreaType =
                                                        pm.id === 'metaballs'
                                                            ? 'MetaballsGoo'
                                                            : pm.id === 'amoeba'
                                                            ? 'AmoebaBlob'
                                                            : pm.id === 'orbitgoo'
                                                            ? 'GooeyOrbiters'
                                                            : 'SynapseGoo';
                                                    p.blendMode = pm.id === 'synapse' ? 'Add' : 'PreMulAlpha';
                                                    p.gooBlobCount = p.gooBlobCount ?? (pm.id === 'amoeba' ? 6 : 12);
                                                    p.gooViscosity = p.gooViscosity ?? (pm.id === 'amoeba' ? 0.82 : 0.7);
                                                    p.gooRimGlow = p.gooRimGlow ?? 1.12;
                                                    p.gooConnectDist = p.gooConnectDist ?? 175;
                                                    p.orbitRadius = p.orbitRadius ?? (pm.id === 'amoeba' ? 0.42 : pm.id === 'orbitgoo' ? 0.56 : 0.46);
                                                    p.orbitBandWidth = p.orbitBandWidth ?? (pm.id === 'orbitgoo' ? 0.22 : 0.16);
                                                    p.orbitAngularSpeed = p.orbitAngularSpeed ?? (pm.id === 'orbitgoo' ? 0.95 : 0.7);
                                                    p.countLimit = pm.id === 'synapse' ? Math.max(24, Math.min(56, p.countLimit)) : p.countLimit;
                                                } else if (pm.id === 'organic') {
                                                    p.perspectiveDepth = 0;
                                                    p.spawnAreaType = 'OrganicFloat';
                                                    p.organicDriftStrength = p.organicDriftStrength ?? 0.9;
                                                    p.organicBreathAmount = p.organicBreathAmount ?? 0.65;
                                                    p.lifetime = Math.max(5.5, p.lifetime);
                                                    p.customImage = 'internalres:particle_blur01_more';
                                                } else if (pm.id === 'boiling') {
                                                    p.perspectiveDepth = 0;
                                                    p.spawnAreaType = 'BoilingOrbit';
                                                    p.scaleIsUniform = true;
                                                    p.scale = [1.0, 1.0];
                                                    p.orbitRadius = p.orbitRadius ?? 0.45;
                                                    p.orbitBandWidth = p.orbitBandWidth ?? 0.2;
                                                    p.orbitAngularSpeed = p.orbitAngularSpeed ?? 1.25;
                                                    p.orbitBeatPush = p.orbitBeatPush ?? 0.14;
                                                    p.orbitRiseSpeed = p.orbitRiseSpeed ?? 0.46;
                                                    p.orbitRiseHeight = p.orbitRiseHeight ?? 1.75;
                                                    p.orbitSwirlJitter = p.orbitSwirlJitter ?? 0.72;
                                                } else if (pm.id === 'orbit') {
                                                    p.perspectiveDepth = 0;
                                                    p.spawnAreaType = 'CircleOrbit';
                                                    p.scaleIsUniform = true;
                                                    p.scale = [1.0, 1.0];
                                                    p.orbitRadius = p.orbitRadius ?? 0.445;
                                                    p.orbitBandWidth = p.orbitBandWidth ?? 0.165;
                                                    p.orbitAngularSpeed = p.orbitAngularSpeed ?? 1.38;
                                                    p.orbitBeatPush = p.orbitBeatPush ?? 0.12;
                                                } else if (pm.id === '3d') {
                                                    p.perspectiveDepth = 900;
                                                    p.perspectiveFov = 120;
                                                    p.spawnAreaType = 'Rectangle';
                                                    p.scaleIsUniform = false;
                                                    p.scale = [0.75, 0.75];
                                                } else {
                                                    p.perspectiveDepth = 0;
                                                    p.spawnAreaType = 'Rectangle';
                                                    p.useRandomVectorInstead = true;
                                                }
                                            })
                                        }
                                        className={`py-1 rounded-md text-[9px] font-bold ${
                                            pm.active
                                                ? pm.id === 'metaballs' || pm.id === 'orbitgoo'
                                                    ? 'bg-fuchsia-500/30 text-fuchsia-200 border border-fuchsia-400/50'
                                                    : pm.id === 'amoeba'
                                                    ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/50'
                                                    : pm.id === 'synapse'
                                                    ? 'bg-sky-500/30 text-sky-200 border border-sky-400/50'
                                                    : pm.id === 'organic'
                                                    ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/50'
                                                    : pm.id === 'boiling'
                                                    ? 'bg-orange-500/30 text-orange-200 border border-orange-400/50'
                                                    : 'bg-amber-500/25 text-amber-200 border border-amber-400/45'
                                                : 'text-slate-400 hover:text-white'
                                        }`}
                                    >
                                        {pm.label}
                                    </button>
                                ))}
                            </div>

                            {el.perspectiveDepth <= 1 &&
                            [
                                'FireworksBurst',
                                'DnaHelix',
                                'MatrixRain',
                                'AuroraRibbons',
                            ].includes(el.spawnAreaType) ? (
                                <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-400/25 space-y-2">
                                    <div className="text-[9.5px] font-bold text-purple-200 uppercase tracking-wide">
                                        {el.spawnAreaType === 'FireworksBurst'
                                            ? 'Fogos de Artifício no Beat'
                                            : el.spawnAreaType === 'DnaHelix'
                                            ? 'Hélice DNA Dupla 3D'
                                            : el.spawnAreaType === 'MatrixRain'
                                            ? 'Chuva Digital (Colunas)'
                                            : 'Fitas Aurora (Seda)'}
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Row label="Densidade / Qtd.">
                                            <MiniSlider
                                                value={el.fxDensity ?? 8}
                                                min={2}
                                                max={64}
                                                step={1}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).fxDensity = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                        <Row label="Alcance / Escala">
                                            <MiniSlider
                                                value={el.fxReach ?? 1.05}
                                                min={0.4}
                                                max={1.8}
                                                step={0.05}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).fxReach = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    </div>
                                    {el.spawnAreaType === 'FireworksBurst' && (
                                        <Row label="Sensibilidade do Disparo">
                                            <MiniSlider
                                                value={el.fxThreshold ?? 0.34}
                                                min={0.12}
                                                max={0.85}
                                                step={0.02}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).fxThreshold = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    )}
                                    <Row label="Velocidade / Giro">
                                        <MiniSlider
                                            value={el.orbitAngularSpeed ?? 0.65}
                                            min={-2.5}
                                            max={2.5}
                                            step={0.05}
                                            onChange={(v) =>
                                                mutateThis((t) => {
                                                    (t as PulseParticlesElement).orbitAngularSpeed = v;
                                                })
                                            }
                                        />
                                    </Row>
                                </div>
                            ) : el.perspectiveDepth <= 1 &&
                            ['MetaballsGoo', 'AmoebaBlob', 'GooeyOrbiters', 'SynapseGoo'].includes(
                                el.spawnAreaType
                            ) ? (
                                <div className="p-2 rounded-lg bg-fuchsia-500/10 border border-fuchsia-400/25 space-y-2">
                                    <div className="text-[9.5px] font-bold text-fuchsia-200 uppercase tracking-wide">
                                        {el.spawnAreaType === 'MetaballsGoo'
                                            ? 'Shader Gelatina Metaballs'
                                            : el.spawnAreaType === 'AmoebaBlob'
                                            ? 'Membrana Ameba Elástica'
                                            : el.spawnAreaType === 'GooeyOrbiters'
                                            ? 'Gotas Viscosas em Órbita'
                                            : 'Teia de Sinapses Vivas'}
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Row label={el.spawnAreaType === 'AmoebaBlob' ? 'Ondulações' : 'Qtd. Gotas'}>
                                            <MiniSlider
                                                value={el.gooBlobCount ?? 12}
                                                min={4}
                                                max={18}
                                                step={1}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).gooBlobCount = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                        <Row label="Viscosidade">
                                            <MiniSlider
                                                value={el.gooViscosity ?? 0.72}
                                                min={0.15}
                                                max={1.5}
                                                step={0.05}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).gooViscosity = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Row label="Brilho de Borda">
                                            <MiniSlider
                                                value={el.gooRimGlow ?? 1.12}
                                                min={0.3}
                                                max={2.0}
                                                step={0.05}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).gooRimGlow = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                        <Row label="Raio Base">
                                            <MiniSlider
                                                value={el.orbitRadius ?? 0.46}
                                                min={0.22}
                                                max={0.85}
                                                step={0.01}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).orbitRadius = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    </div>
                                    {el.spawnAreaType === 'SynapseGoo' && (
                                        <Row label="Alcance dos Filamentos (px)">
                                            <MiniSlider
                                                value={el.gooConnectDist ?? 175}
                                                min={60}
                                                max={300}
                                                step={5}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).gooConnectDist = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    )}
                                    <Row label="Velocidade / Giro">
                                        <MiniSlider
                                            value={el.orbitAngularSpeed ?? 0.85}
                                            min={-2.5}
                                            max={2.5}
                                            step={0.05}
                                            onChange={(v) =>
                                                mutateThis((t) => {
                                                    (t as PulseParticlesElement).orbitAngularSpeed = v;
                                                })
                                            }
                                            format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
                                        />
                                    </Row>
                                </div>
                            ) : el.perspectiveDepth <= 1 && el.spawnAreaType === 'OrganicFloat' ? (
                                <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-400/25 space-y-2">
                                    <div className="text-[9.5px] font-bold text-emerald-200 uppercase tracking-wide">
                                        Fluxo Orgânico (Simplex Noise)
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Row label="Deriva no Ar">
                                            <MiniSlider
                                                value={el.organicDriftStrength ?? 0.9}
                                                min={0.1}
                                                max={2.5}
                                                step={0.05}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).organicDriftStrength = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                        <Row label="Respiração">
                                            <MiniSlider
                                                value={el.organicBreathAmount ?? 0.65}
                                                min={0}
                                                max={1.4}
                                                step={0.05}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).organicBreathAmount = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    </div>
                                </div>
                            ) : el.perspectiveDepth <= 1 &&
                            (el.spawnAreaType === 'CircleOrbit' ||
                                el.spawnAreaType === 'Circle' ||
                                el.spawnAreaType === 'BoilingOrbit') ? (
                                <>
                                    <Row label="Raio da Órbita no Centro">
                                        <MiniSlider
                                            value={el.orbitRadius ?? 0.445}
                                            min={0.14}
                                            max={1.05}
                                            step={0.01}
                                            onChange={(v) =>
                                                mutateThis((t) => {
                                                    (t as PulseParticlesElement).orbitRadius = v;
                                                })
                                            }
                                        />
                                    </Row>
                                    <Row label="Largura do Anel Orbital">
                                        <MiniSlider
                                            value={el.orbitBandWidth ?? 0.165}
                                            min={0.01}
                                            max={0.55}
                                            step={0.01}
                                            onChange={(v) =>
                                                mutateThis((t) => {
                                                    (t as PulseParticlesElement).orbitBandWidth = v;
                                                })
                                            }
                                        />
                                    </Row>
                                    <Row label="Velocidade & Direção do Giro" hint="- anti-horário / + horário">
                                        <MiniSlider
                                            value={el.orbitAngularSpeed ?? 1.38}
                                            min={-4.0}
                                            max={4.0}
                                            step={0.05}
                                            onChange={(v) =>
                                                mutateThis((t) => {
                                                    (t as PulseParticlesElement).orbitAngularSpeed = v;
                                                })
                                            }
                                            format={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`}
                                        />
                                    </Row>
                                    {el.spawnAreaType === 'BoilingOrbit' && (
                                        <div className="p-2 rounded-lg bg-orange-500/10 border border-orange-400/25 space-y-2">
                                            <div className="text-[9.5px] font-bold text-orange-200 uppercase tracking-wide">
                                                Física Fervendo (Subida & Flutuação)
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <Row label="Vel. Subida">
                                                    <MiniSlider
                                                        value={el.orbitRiseSpeed ?? 0.46}
                                                        min={0.08}
                                                        max={1.6}
                                                        step={0.02}
                                                        onChange={(v) =>
                                                            mutateThis((t) => {
                                                                (t as PulseParticlesElement).orbitRiseSpeed = v;
                                                            })
                                                        }
                                                    />
                                                </Row>
                                                <Row label="Altura Máx.">
                                                    <MiniSlider
                                                        value={el.orbitRiseHeight ?? 1.75}
                                                        min={0.5}
                                                        max={3.5}
                                                        step={0.05}
                                                        onChange={(v) =>
                                                            mutateThis((t) => {
                                                                (t as PulseParticlesElement).orbitRiseHeight = v;
                                                            })
                                                        }
                                                    />
                                                </Row>
                                            </div>
                                            <Row label="Turbulência / Fervura">
                                                <MiniSlider
                                                    value={el.orbitSwirlJitter ?? 0.72}
                                                    min={0}
                                                    max={2.2}
                                                    step={0.04}
                                                    onChange={(v) =>
                                                        mutateThis((t) => {
                                                            (t as PulseParticlesElement).orbitSwirlJitter = v;
                                                        })
                                                    }
                                                />
                                            </Row>
                                        </div>
                                    )}
                                    <div className="grid grid-cols-2 gap-2">
                                        <Row label="Expansão no Grave">
                                            <MiniSlider
                                                value={el.orbitBeatPush ?? 0.12}
                                                min={0}
                                                max={0.45}
                                                step={0.01}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).orbitBeatPush = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                        <Row label="Espiral Radial">
                                            <MiniSlider
                                                value={el.orbitRadialDrift ?? 0.008}
                                                min={-0.12}
                                                max={0.12}
                                                step={0.005}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseParticlesElement).orbitRadialDrift = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    </div>
                                </>
                            ) : (
                                <Row label="Velocidade Linear">
                                    <MiniSlider
                                        value={el.speed}
                                        min={10}
                                        max={420}
                                        step={5}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseParticlesElement).speed = v;
                                            })
                                        }
                                    />
                                </Row>
                            )}

                            <div className="grid grid-cols-2 gap-2">
                                <Row label="Quantidade">
                                    <MiniSlider
                                        value={el.countLimit}
                                        min={24}
                                        max={900}
                                        step={12}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseParticlesElement).countLimit = v;
                                            })
                                        }
                                    />
                                </Row>
                                <Row label="Tamanho">
                                    <MiniSlider
                                        value={el.particleScale}
                                        min={0.3}
                                        max={8.0}
                                        step={0.1}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseParticlesElement).particleScale = v;
                                            })
                                        }
                                    />
                                </Row>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <Row label="Rastro Cometa">
                                    <MiniSlider
                                        value={el.trailLength}
                                        min={0}
                                        max={1.5}
                                        step={0.05}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseParticlesElement).trailLength = v;
                                            })
                                        }
                                    />
                                </Row>
                                <Row label="Textura">
                                    <select
                                        value={el.customImage}
                                        onChange={(e) =>
                                            mutateThis((t) => {
                                                (t as PulseParticlesElement).customImage = e.target.value;
                                            })
                                        }
                                        className="w-full bg-black/45 border border-white/10 rounded-lg px-1.5 py-1 text-[10px] text-slate-200 outline-none"
                                    >
                                        <option value="internalres:particle_blur01">Esfera Suave (Bokeh)</option>
                                        <option value="internalres:particle_blur01_more">Névoa Ultra-Suave</option>
                                        <option value="internalres:particle_blur01_inv">Bolha Oca / Halo</option>
                                        <option value="internalres:_particle_blur0">Poeira Suave</option>
                                        <option value="internalres:particle_circle_blur4">Disco Glow Intenso</option>
                                        <option value="internalres:particle_sharp">Cometa / Faísca</option>
                                        <option value="internalres:lens_flare">Estrela Flare</option>
                                        <option value="internalres:circle_w_a_64">Disco Puro</option>
                                    </select>
                                </Row>
                            </div>
                        </div>
                    )}

                    {el.objType === 'Bars' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2.5">
                            <div className="text-[10.5px] font-bold text-emerald-300">
                                Geometria & Traçado da Onda
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                                {[
                                    { id: 'Circle', label: 'Círculo 360°' },
                                    { id: 'SidedPolygon', label: 'Polígono' },
                                    { id: 'HorizontalLine', label: 'Horizontal' },
                                ].map((sh) => (
                                    <button
                                        key={sh.id}
                                        onClick={() =>
                                            mutateThis((t) => {
                                                const b = t as PulseBarsElement;
                                                b.shapePath.type = sh.id as any;
                                                if (sh.id === 'SidedPolygon' && (!b.shapePath.sides || b.shapePath.sides < 3)) {
                                                    b.shapePath.sides = 3;
                                                }
                                            })
                                        }
                                        className={`py-1 rounded-md text-[10px] font-bold border ${
                                            el.shapePath.type === sh.id
                                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                                : 'border-white/10 text-slate-400'
                                        }`}
                                    >
                                        {sh.label}
                                    </button>
                                ))}
                            </div>

                            {el.shapePath.type === 'SidedPolygon' && (
                                <Row label="Lados do Polígono (3 = Triângulo, 6 = Hexágono)">
                                    <MiniSlider
                                        value={el.shapePath.sides || 3}
                                        min={3}
                                        max={10}
                                        step={1}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseBarsElement).shapePath.sides = v;
                                            })
                                        }
                                    />
                                </Row>
                            )}

                            <Row label="Estilo do Segmento">
                                <div className="grid grid-cols-4 gap-1">
                                    {[
                                        { id: 'Line', label: 'Onda' },
                                        { id: 'Bars', label: 'Barras' },
                                        { id: 'RoundBars', label: 'Round' },
                                        { id: 'SharpBars', label: 'Sharp' },
                                        { id: 'CapsuleBars', label: 'Cápsula' },
                                        { id: 'PeakBars', label: 'Peak' },
                                        { id: 'DualMirrorBars', label: 'Mirror' },
                                        { id: 'Oscilloscope', label: 'Oscil.' },
                                    ].map((st) => (
                                        <button
                                            key={st.id}
                                            onClick={() =>
                                                mutateThis((t) => {
                                                    (t as PulseBarsElement).segment1.type = st.id as any;
                                                })
                                            }
                                            className={`py-1 rounded-md text-[9.5px] font-bold border ${
                                                el.segment1.type === st.id
                                                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                                    : 'border-white/10 text-slate-400 hover:text-white'
                                            }`}
                                        >
                                            {st.label}
                                        </button>
                                    ))}
                                </div>
                            </Row>

                            <div className="grid grid-cols-2 gap-2">
                                <Row label="Altura Reativa">
                                    <MiniSlider
                                        value={el.heightScale}
                                        min={-12}
                                        max={15}
                                        step={0.2}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseBarsElement).heightScale = v;
                                            })
                                        }
                                    />
                                </Row>
                                <Row label="Borda Base">
                                    <MiniSlider
                                        value={el.minHeightScale}
                                        min={0}
                                        max={0.08}
                                        step={0.002}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseBarsElement).minHeightScale = v;
                                            })
                                        }
                                        format={(v) => v.toFixed(3)}
                                    />
                                </Row>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <Row label="Fluidez (Softness)">
                                    <MiniSlider
                                        value={el.softness}
                                        min={0}
                                        max={28}
                                        step={1}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseBarsElement).softness = v;
                                            })
                                        }
                                    />
                                </Row>
                                <Row label="Atraso Morph">
                                    <MiniSlider
                                        value={el.reactionAccumulatedDelay}
                                        min={0}
                                        max={20}
                                        step={1}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseBarsElement).reactionAccumulatedDelay = v;
                                            })
                                        }
                                    />
                                </Row>
                            </div>

                            {el.segment1.type !== 'Line' && (
                                <div className="flex items-center justify-between gap-3 pt-1">
                                    <div className="flex-1">
                                        <Row label="Largura da Barra">
                                            <MiniSlider
                                                value={el.segment1.barWidth}
                                                min={0.12}
                                                max={1.2}
                                                step={0.04}
                                                onChange={(v) =>
                                                    mutateThis((t) => {
                                                        (t as PulseBarsElement).segment1.barWidth = v;
                                                    })
                                                }
                                            />
                                        </Row>
                                    </div>
                                    <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer pt-3">
                                        <input
                                            type="checkbox"
                                            checked={el.segment1.mirror}
                                            onChange={(e) =>
                                                mutateThis((t) => {
                                                    (t as PulseBarsElement).segment1.mirror = e.target.checked;
                                                })
                                            }
                                            className="accent-cyan-400"
                                        />
                                        Espelhar
                                    </label>
                                </div>
                            )}
                        </div>
                    )}

                    {el.objType === 'Image' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2.5">
                            <div className="text-[10.5px] font-bold text-purple-300">
                                Textura, Máscara & Efeitos da Imagem
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <Row label="Fonte da Textura">
                                    <select
                                        value={
                                            el.customImage.startsWith('data:')
                                                ? '__custom_upload__'
                                                : el.customImage
                                        }
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            if (val === '__custom_upload__') {
                                                customImgInputRef.current?.click();
                                                return;
                                            }
                                            mutateThis((t) => {
                                                const img = t as PulseImageElement;
                                                img.customImage = val;
                                                if (val.startsWith('internalres:')) img.role = 'internal';
                                            });
                                        }}
                                        className="w-full bg-black/45 border border-white/10 rounded-lg px-2 py-1 text-[10px] text-slate-200 outline-none"
                                    >
                                        <option value="">Mídia do Usuário ({el.role})</option>
                                        <option value="internalres:lens_flare">Lens Flare Óptico 1</option>
                                        <option value="internalres:lens_flare_2">Lens Flare Óptico 2</option>
                                        <option value="internalres:rainbow128">Gradiente Arco-Íris</option>
                                        <option value="internalres:vignette80">Vinheta Cinematográfica</option>
                                        <option value="internalres:circle_w_a_64">Disco Luminoso</option>
                                        {el.customImage.startsWith('composition:') && (
                                            <option value={el.customImage}>{el.customImage}</option>
                                        )}
                                        <option value="__custom_upload__">Imagem Própria (PNG/JPG)...</option>
                                    </select>
                                </Row>
                                <Row label="Enviar PNG/JPG">
                                    <button
                                        onClick={() => customImgInputRef.current?.click()}
                                        className="w-full py-1 px-2 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-[10px] font-bold text-white flex items-center justify-center gap-1"
                                    >
                                        <Upload size={11} />
                                        Escolher Imagem
                                    </button>
                                    <input
                                        ref={customImgInputRef}
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) =>
                                            e.target.files?.[0] && handleCustomLayerImageUpload(e.target.files[0])
                                        }
                                    />
                                </Row>
                            </div>

                            <Row label="Recorte Geométrico">
                                <div className="grid grid-cols-3 gap-1">
                                    {[
                                        { id: 'None', label: 'Livre' },
                                        { id: 'Circle', label: 'Circular' },
                                        { id: 'SidedPolygon', label: 'Polígono' },
                                    ].map((sh) => (
                                        <button
                                            key={sh.id}
                                            onClick={() =>
                                                mutateThis((t) => {
                                                    (t as PulseImageElement).shape.type = sh.id as any;
                                                })
                                            }
                                            className={`py-1 rounded-md text-[10px] font-bold border ${
                                                el.shape.type === sh.id
                                                    ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                                                    : 'border-white/10 text-slate-400'
                                            }`}
                                        >
                                            {sh.label}
                                        </button>
                                    ))}
                                </div>
                            </Row>

                            <div className="grid grid-cols-2 gap-2">
                                <Row label="Saturação">
                                    <MiniSlider
                                        value={el.saturation[0]?.a ?? 1}
                                        min={0}
                                        max={2.5}
                                        step={0.05}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseImageElement).saturation = [
                                                    { what: 'Constant', a: v, b: v },
                                                ];
                                            })
                                        }
                                    />
                                </Row>
                                <Row label="Desfoque (Blur)">
                                    <MiniSlider
                                        value={el.blurEnabled ? el.blurRadius : 0}
                                        min={0}
                                        max={18}
                                        step={0.5}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                const img = t as PulseImageElement;
                                                img.blurEnabled = v > 0.2;
                                                img.blurRadius = v;
                                            })
                                        }
                                    />
                                </Row>
                            </div>
                        </div>
                    )}

                    {el.objType === 'BlurEffect' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
                            <div className="text-[10.5px] font-bold text-cyan-300">Parâmetros do Halo Neon</div>
                            <div className="grid grid-cols-2 gap-2">
                                <Row label="Raio Blur">
                                    <MiniSlider
                                        value={el.blurRadius}
                                        min={0.1}
                                        max={5}
                                        step={0.1}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseBlurEffectElement).blurRadius = v;
                                            })
                                        }
                                    />
                                </Row>
                                <Row label="Alcance Halo">
                                    <MiniSlider
                                        value={el.blurMultiplier}
                                        min={0.5}
                                        max={8}
                                        step={0.2}
                                        onChange={(v) =>
                                            mutateThis((t) => {
                                                (t as PulseBlurEffectElement).blurMultiplier = v;
                                            })
                                        }
                                    />
                                </Row>
                            </div>
                        </div>
                    )}

                    {el.objType === 'MotionBlurEffect' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
                            <Row label="Intensidade do Rastro Radial Zoom">
                                <MiniSlider
                                    value={el.blurAmountMultiplier[0]?.a ?? 0.5}
                                    min={0.05}
                                    max={3.0}
                                    step={0.05}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            (t as PulseMotionBlurEffectElement).blurAmountMultiplier = [
                                                { what: 'Constant', a: v, b: v },
                                            ];
                                        })
                                    }
                                />
                            </Row>
                        </div>
                    )}

                    {el.objType === 'RgbSplitEffect' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
                            <Row label="Força da Aberração RGB no Grave">
                                <MiniSlider
                                    value={el.splitMultiplier[0]?.a ?? 1.0}
                                    min={0.05}
                                    max={3.5}
                                    step={0.05}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            (t as PulseRgbSplitEffectElement).splitMultiplier = [
                                                { what: 'Constant', a: v, b: v },
                                            ];
                                        })
                                    }
                                />
                            </Row>
                        </div>
                    )}

                    {el.objType === 'MirrorEffect' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
                            <Row label="Modo de Simetria">
                                <div className="grid grid-cols-3 gap-1">
                                    {[
                                        { id: 'Horizontal', label: 'Horizontal' },
                                        { id: 'Vertical', label: 'Vertical' },
                                        { id: 'HorizontalAndVertical', label: 'Quádruplo 4x' },
                                    ].map((mm) => (
                                        <button
                                            key={mm.id}
                                            onClick={() =>
                                                mutateThis((t) => {
                                                    (t as PulseMirrorEffectElement).mirrorMode = mm.id as any;
                                                })
                                            }
                                            className={`py-1 rounded-md text-[10px] font-bold border ${
                                                el.mirrorMode === mm.id
                                                    ? 'border-violet-400 bg-violet-500/20 text-violet-200'
                                                    : 'border-white/10 text-slate-400'
                                            }`}
                                        >
                                            {mm.label}
                                        </button>
                                    ))}
                                </div>
                            </Row>
                        </div>
                    )}

                    {el.objType === 'Text' && (
                        <div className="p-2.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
                            <Row label="Texto ou Variável ({ArtistOrTitle}, {TimeCurrent})">
                                <input
                                    type="text"
                                    value={el.text}
                                    onChange={(e) =>
                                        mutateThis((t) => {
                                            (t as PulseTextElement).text = e.target.value;
                                        })
                                    }
                                    className="w-full bg-black/45 border border-white/10 rounded-lg px-2 py-1 text-xs text-white outline-none focus:border-cyan-400"
                                />
                            </Row>
                            <Row label="Tamanho da Fonte">
                                <MiniSlider
                                    value={el.fontSize}
                                    min={12}
                                    max={120}
                                    step={2}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            (t as PulseTextElement).fontSize = v;
                                        })
                                    }
                                    format={(v) => `${Math.round(v)}px`}
                                />
                            </Row>
                        </div>
                    )}

                    {/* BLOCK 4: UNIVERSAL TRANSFORM & BEAT MOTION */}
                    <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/8 space-y-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Posição, Escala & Movimento Individual
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <Row label="Posição X">
                                <MiniSlider
                                    value={el.position[0]}
                                    min={0}
                                    max={1}
                                    step={0.01}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            t.position = [v, t.position[1]];
                                        })
                                    }
                                    format={(v) => `${Math.round(v * 100)}%`}
                                />
                            </Row>
                            <Row label="Posição Y">
                                <MiniSlider
                                    value={el.position[1]}
                                    min={0}
                                    max={1}
                                    step={0.01}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            t.position = [t.position[0], v];
                                        })
                                    }
                                    format={(v) => `${Math.round(v * 100)}%`}
                                />
                            </Row>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <Row label="Escala Base">
                                <MiniSlider
                                    value={Math.abs(el.scale[0])}
                                    min={0.08}
                                    max={2.4}
                                    step={0.02}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            const signY = t.scale[1] < 0 ? -1 : 1;
                                            t.scale = [v, t.scaleIsUniform ? v * signY : t.scale[1]];
                                        })
                                    }
                                    format={(v) => `${Math.round(v * 100)}%`}
                                />
                            </Row>
                            <Row label="Rotação Base">
                                <MiniSlider
                                    value={Math.round((((el.rotation % 1) + 1) % 1) * 360)}
                                    min={0}
                                    max={360}
                                    step={5}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            t.rotation = v / 360;
                                        })
                                    }
                                    format={(v) => `${Math.round(v)}°`}
                                />
                            </Row>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <Row label="Pulso no Grave">
                                <MiniSlider
                                    value={beatPulseVal}
                                    min={0}
                                    max={0.65}
                                    step={0.02}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            t.measureScale =
                                                v <= 0.001
                                                    ? [{ what: 'Nothing', a: 0, b: 0 }]
                                                    : [{ what: 'Beat', a: v, b: v }];
                                        })
                                    }
                                />
                            </Row>
                            <Row label="Giro Contínuo">
                                <MiniSlider
                                    value={rotSpeedVal}
                                    min={-0.25}
                                    max={0.25}
                                    step={0.01}
                                    onChange={(v) =>
                                        mutateThis((t) => {
                                            t.measureRot =
                                                Math.abs(v) < 0.002
                                                    ? [{ what: 'Nothing', a: 0, b: 0 }]
                                                    : [{ what: 'TotalTime', a: v, b: v }];
                                        })
                                    }
                                />
                            </Row>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
