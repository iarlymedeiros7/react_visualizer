import React, { useState } from 'react';
import { X, ChevronDown, ChevronRight } from 'lucide-react';
import type {
    LayerConfig,
    LinearBarLayerConfig,
    CircularBarLayerConfig,
    ParticleLayerConfig,
} from '../renderer/types';

interface LayerSettingsModalProps {
    layer: LayerConfig | null;
    isOpen: boolean;
    onClose: () => void;
    onUpdate: (updatedLayer: LayerConfig) => void;
}

const Section = ({
    title,
    children,
    defaultOpen = true,
}: {
    title: string;
    children: React.ReactNode;
    defaultOpen?: boolean;
}) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    return (
        <div className="border-b border-white/10 last:border-0">
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center justify-between w-full px-4 py-3 text-xs font-bold uppercase tracking-wider text-gray-300 hover:text-white hover:bg-white/5 transition-colors"
            >
                {title}
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {isOpen && <div className="p-4 bg-black/25 space-y-3.5">{children}</div>}
        </div>
    );
};

const ControlRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="space-y-1.5">
        <div className="flex justify-between items-center text-[10px] text-gray-400 uppercase font-bold">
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
    <div className="flex items-center gap-3">
        <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="flex-1 h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-cyan-400 hover:accent-cyan-300"
        />
        <span className="text-[10px] font-mono text-cyan-200 w-10 text-right">{format(value)}</span>
    </div>
);

const ColorPicker = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <div className="flex gap-2 items-center">
        <div className="relative w-7 h-7 rounded-md overflow-hidden border border-white/15 shrink-0">
            <input
                type="color"
                value={value || '#00f2fe'}
                onChange={(e) => onChange(e.target.value)}
                className="absolute inset-0 w-[150%] h-[150%] -top-[25%] -left-[25%] cursor-pointer p-0 border-none"
            />
        </div>
        <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-[10px] font-mono text-gray-200 focus:border-cyan-400 outline-none uppercase"
        />
    </div>
);

const LinearEditor = ({
    config,
    update,
}: {
    config: LinearBarLayerConfig;
    update: (k: keyof LinearBarLayerConfig, v: any) => void;
}) => (
    <>
        <Section title="Formato & Geometria">
            <ControlRow label="Estilo">
                <div className="flex gap-1">
                    {['bars', 'line', 'sharp-bars', 'round-bars', 'liquid'].map((v) => (
                        <button
                            key={v}
                            onClick={() => update('barStyle', v as any)}
                            className={`flex-1 py-1.5 px-1 text-[9px] uppercase border rounded ${
                                config.barStyle === v || (!config.barStyle && v === 'bars')
                                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 font-bold'
                                    : 'border-white/10 text-gray-400 hover:bg-white/5'
                            }`}
                        >
                            {v.replace('-bars', '')}
                        </button>
                    ))}
                </div>
            </ControlRow>

            <ControlRow label="Direção">
                <div className="flex gap-1">
                    {['up', 'down', 'both'].map((v) => (
                        <button
                            key={v}
                            onClick={() => update('variant', v)}
                            className={`flex-1 py-1.5 px-1 text-[10px] uppercase border rounded ${
                                config.variant === v
                                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 font-bold'
                                    : 'border-white/10 text-gray-400 hover:bg-white/5'
                            }`}
                        >
                            {v}
                        </button>
                    ))}
                </div>
            </ControlRow>

            <ControlRow label="Quantidade de Barras">
                <Slider value={config.barCount} min={16} max={256} step={8} onChange={(v) => update('barCount', v)} />
            </ControlRow>

            <div className="grid grid-cols-2 gap-3">
                <ControlRow label="Altura Máx">
                    <Slider value={config.maxHeight} min={30} max={600} step={10} onChange={(v) => update('maxHeight', v)} />
                </ControlRow>
                <ControlRow label="Posição Y">
                    <Slider value={config.offsetY || 0} min={-450} max={450} step={5} onChange={(v) => update('offsetY', v)} />
                </ControlRow>
            </div>
        </Section>

        <Section title="Cores & Gradiente">
            <label className="flex items-center gap-2 text-xs text-gray-200 cursor-pointer">
                <input
                    type="checkbox"
                    checked={config.useGradient || false}
                    onChange={(e) => update('useGradient', e.target.checked)}
                    className="accent-cyan-400 w-4 h-4"
                />
                Usar Gradiente Multicor
            </label>
            {!config.useGradient ? (
                <div className="grid grid-cols-2 gap-3">
                    <ControlRow label="Primária">
                        <ColorPicker value={config.color} onChange={(v) => update('color', v)} />
                    </ControlRow>
                    <ControlRow label="Secundária">
                        <ColorPicker value={config.colorSecondary || config.color} onChange={(v) => update('colorSecondary', v)} />
                    </ControlRow>
                </div>
            ) : (
                <div className="space-y-2">
                    {(config.gradientColors || ['#00f2fe', '#a855f7']).map((c, i) => (
                        <div key={i} className="flex items-center gap-2">
                            <div className="flex-1">
                                <ColorPicker
                                    value={c}
                                    onChange={(v) => {
                                        const next = [...(config.gradientColors || ['#00f2fe', '#a855f7'])];
                                        next[i] = v;
                                        update('gradientColors', next);
                                    }}
                                />
                            </div>
                            {(config.gradientColors?.length || 2) > 2 && (
                                <button
                                    onClick={() =>
                                        update(
                                            'gradientColors',
                                            config.gradientColors!.filter((_, idx) => idx !== i)
                                        )
                                    }
                                    className="text-rose-400 px-2 py-1 text-xs"
                                >
                                    ×
                                </button>
                            )}
                        </div>
                    ))}
                    {(!config.gradientColors || config.gradientColors.length < 5) && (
                        <button
                            onClick={() =>
                                update('gradientColors', [...(config.gradientColors || ['#00f2fe', '#a855f7']), '#00f2fe'])
                            }
                            className="w-full py-1.5 text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 rounded text-gray-300 uppercase font-bold"
                        >
                            + Adicionar Cor
                        </button>
                    )}
                </div>
            )}
        </Section>
    </>
);

const CircularEditor = ({
    config,
    update,
}: {
    config: CircularBarLayerConfig;
    update: (k: keyof CircularBarLayerConfig, v: any) => void;
}) => (
    <>
        <Section title="Geometria & Contorno">
            <ControlRow label="Estilo do Anel">
                <div className="flex gap-1">
                    {['bars', 'line', 'sharp-bars', 'round-bars', 'liquid'].map((v) => (
                        <button
                            key={v}
                            onClick={() => update('barStyle', v as any)}
                            className={`flex-1 py-1.5 px-1 text-[9px] uppercase border rounded ${
                                config.barStyle === v || (!config.barStyle && v === 'bars')
                                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 font-bold'
                                    : 'border-white/10 text-gray-400 hover:bg-white/5'
                            }`}
                        >
                            {v.replace('-bars', '')}
                        </button>
                    ))}
                </div>
            </ControlRow>

            {(config.barStyle === 'liquid' || config.barStyle === 'line') && (
                <div className="p-3 bg-cyan-500/10 rounded-xl border border-cyan-400/30 space-y-3">
                    <div className="text-[10px] text-cyan-300 font-bold uppercase tracking-widest">
                        {config.barStyle === 'liquid' ? 'Física Líquida & Borda Externa' : 'Linha Contínua & Dual Bars'}
                    </div>

                    <ControlRow label="Espessura da Borda (Stroke)">
                        <Slider
                            value={config.strokeWidth ?? 2.8}
                            min={0}
                            max={14}
                            step={0.2}
                            onChange={(v) => update('strokeWidth', v)}
                            format={(v) => `${v.toFixed(1)}px`}
                        />
                    </ControlRow>

                    <ControlRow label="Cor da Borda">
                        <ColorPicker
                            value={config.strokeColor || config.color}
                            onChange={(v) => update('strokeColor', v)}
                        />
                    </ControlRow>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                        <label className="flex items-center gap-2 text-[11px] text-gray-200 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={config.filled ?? config.barStyle === 'liquid'}
                                onChange={(e) => update('filled', e.target.checked)}
                                className="accent-cyan-400 w-4 h-4"
                            />
                            Preenchido
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-gray-200 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={config.dualBarsOverlay ?? false}
                                onChange={(e) => update('dualBarsOverlay', e.target.checked)}
                                className="accent-cyan-400 w-4 h-4"
                            />
                            Dual Bars (NCS)
                        </label>
                    </div>

                    <ControlRow label="Resolução (Pontos)">
                        <Slider
                            value={config.pointCount ?? 192}
                            min={96}
                            max={320}
                            step={8}
                            onChange={(v) => update('pointCount', v)}
                        />
                    </ControlRow>
                    <div className="grid grid-cols-2 gap-3">
                        <ControlRow label="Tensão">
                            <Slider
                                value={config.tension ?? 0.5}
                                min={0.05}
                                max={0.95}
                                step={0.02}
                                onChange={(v) => update('tension', v)}
                            />
                        </ControlRow>
                        <ControlRow label="Sensibilidade">
                            <Slider
                                value={config.sensitivity ?? 1.05}
                                min={0.2}
                                max={3.5}
                                step={0.05}
                                onChange={(v) => update('sensitivity', v)}
                            />
                        </ControlRow>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-2 gap-3">
                <ControlRow label="Barras">
                    <Slider value={config.barCount} min={24} max={256} step={8} onChange={(v) => update('barCount', v)} />
                </ControlRow>
                <ControlRow label="Largura">
                    <Slider value={config.barWidth} min={1} max={18} step={0.5} onChange={(v) => update('barWidth', v)} />
                </ControlRow>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <ControlRow label="Raio Base">
                    <Slider value={config.radius} min={60} max={360} step={4} onChange={(v) => update('radius', v)} />
                </ControlRow>
                <ControlRow label="Altura Máx">
                    <Slider value={config.maxHeight} min={30} max={350} step={5} onChange={(v) => update('maxHeight', v)} />
                </ControlRow>
            </div>

            <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 text-[10px] text-gray-200 cursor-pointer p-2 bg-white/5 rounded-lg border border-white/10">
                    <input
                        type="checkbox"
                        checked={config.lockAroundLogo ?? true}
                        onChange={(e) => update('lockAroundLogo', e.target.checked)}
                        className="accent-cyan-400 w-4 h-4"
                    />
                    Travar no Logo
                </label>
                <label className="flex items-center gap-2 text-[10px] text-gray-200 cursor-pointer p-2 bg-white/5 rounded-lg border border-white/10">
                    <input
                        type="checkbox"
                        checked={config.mirror ?? true}
                        onChange={(e) => update('mirror', e.target.checked)}
                        className="accent-cyan-400 w-4 h-4"
                    />
                    Espelhar Anel
                </label>
            </div>

            <ControlRow label="Velocidade de Rotação">
                <Slider value={config.rotationSpeed} min={-1.5} max={1.5} step={0.05} onChange={(v) => update('rotationSpeed', v)} />
            </ControlRow>
        </Section>

        <Section title="Cores & Gradiente">
            <label className="flex items-center gap-2 text-xs text-gray-200 cursor-pointer">
                <input
                    type="checkbox"
                    checked={config.useGradient || false}
                    onChange={(e) => update('useGradient', e.target.checked)}
                    className="accent-cyan-400 w-4 h-4"
                />
                Usar Gradiente Cíclico
            </label>
            {!config.useGradient ? (
                <div className="grid grid-cols-2 gap-3">
                    <ControlRow label="Primária">
                        <ColorPicker value={config.color} onChange={(v) => update('color', v)} />
                    </ControlRow>
                    <ControlRow label="Secundária">
                        <ColorPicker value={config.colorSecondary || config.color} onChange={(v) => update('colorSecondary', v)} />
                    </ControlRow>
                </div>
            ) : (
                <div className="space-y-2">
                    {(config.gradientColors || ['#00f2fe', '#a855f7']).map((c, i) => (
                        <div key={i} className="flex items-center gap-2">
                            <div className="flex-1">
                                <ColorPicker
                                    value={c}
                                    onChange={(v) => {
                                        const next = [...(config.gradientColors || ['#00f2fe', '#a855f7'])];
                                        next[i] = v;
                                        update('gradientColors', next);
                                    }}
                                />
                            </div>
                            {(config.gradientColors?.length || 2) > 2 && (
                                <button
                                    onClick={() =>
                                        update(
                                            'gradientColors',
                                            config.gradientColors!.filter((_, idx) => idx !== i)
                                        )
                                    }
                                    className="text-rose-400 px-2 py-1 text-xs"
                                >
                                    ×
                                </button>
                            )}
                        </div>
                    ))}
                    {(!config.gradientColors || config.gradientColors.length < 5) && (
                        <button
                            onClick={() =>
                                update('gradientColors', [...(config.gradientColors || ['#00f2fe', '#a855f7']), '#00f2fe'])
                            }
                            className="w-full py-1.5 text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 rounded text-gray-300 uppercase font-bold"
                        >
                            + Adicionar Cor
                        </button>
                    )}
                </div>
            )}
        </Section>
    </>
);

const ParticleEditor = ({
    config,
    update,
}: {
    config: ParticleLayerConfig;
    update: (k: keyof ParticleLayerConfig, v: any) => void;
}) => (
    <Section title="Campo de Partículas">
        <ControlRow label="Modo">
            <div className="flex gap-1">
                {[
                    { id: 'free', label: '2D Livre' },
                    { id: 'orbit', label: 'Órbita' },
                    { id: 'tunnel-3d', label: 'Túnel 3D' },
                ].map((v) => (
                    <button
                        key={v.id}
                        onClick={() => update('mode', v.id)}
                        className={`flex-1 py-1.5 text-[10px] uppercase border rounded ${
                            (config.mode || 'free') === v.id
                                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 font-bold'
                                : 'border-white/10 text-gray-400'
                        }`}
                    >
                        {v.label}
                    </button>
                ))}
            </div>
        </ControlRow>
        <div className="grid grid-cols-2 gap-3">
            <ControlRow label="Quantidade">
                <Slider value={config.count} min={10} max={500} step={10} onChange={(v) => update('count', v)} />
            </ControlRow>
            <ControlRow label="Velocidade">
                <Slider value={config.speed} min={0.1} max={4} step={0.1} onChange={(v) => update('speed', v)} />
            </ControlRow>
        </div>
        <div className="grid grid-cols-2 gap-3">
            <ControlRow label="Cor 1">
                <ColorPicker value={config.color} onChange={(v) => update('color', v)} />
            </ControlRow>
            <ControlRow label="Cor 2">
                <ColorPicker value={config.colorSecondary || config.color} onChange={(v) => update('colorSecondary', v)} />
            </ControlRow>
        </div>
    </Section>
);

export function LayerSettingsModal({ layer, isOpen, onClose, onUpdate }: LayerSettingsModalProps) {
    const [position, setPosition] = useState({ x: 24, y: 88 });
    const [isDragging, setIsDragging] = useState(false);
    const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

    const updateLayer = (key: string, value: any) => {
        if (!layer) return;
        onUpdate({ ...layer, [key]: value });
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        setIsDragging(true);
        setDragOffset({
            x: e.clientX - position.x,
            y: e.clientY - position.y,
        });
    };

    React.useEffect(() => {
        const handleGlobalMove = (e: MouseEvent) => {
            if (isDragging) {
                setPosition({
                    x: Math.max(8, e.clientX - dragOffset.x),
                    y: Math.max(8, e.clientY - dragOffset.y),
                });
            }
        };
        const handleGlobalUp = () => setIsDragging(false);

        if (isDragging) {
            window.addEventListener('mousemove', handleGlobalMove);
            window.addEventListener('mouseup', handleGlobalUp);
        }
        return () => {
            window.removeEventListener('mousemove', handleGlobalMove);
            window.removeEventListener('mouseup', handleGlobalUp);
        };
    }, [isDragging, dragOffset]);

    if (!isOpen || !layer) return null;

    return (
        <div
            className="fixed z-[110] w-[340px] shadow-2xl flex flex-col max-h-[78vh]"
            style={{ left: position.x, top: position.y }}
        >
            <div className="bg-[#0b101b]/95 backdrop-blur-2xl border border-white/15 rounded-2xl flex flex-col overflow-hidden max-h-full">
                <div
                    className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-white/5 shrink-0 cursor-grab active:cursor-grabbing select-none"
                    onMouseDown={handleMouseDown}
                >
                    <div>
                        <h2 className="text-[11px] font-extrabold text-white uppercase tracking-widest">
                            Editor de Camada
                        </h2>
                        <div className="text-[11px] text-cyan-300 font-medium truncate max-w-[220px]">{layer.name}</div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 hover:bg-white/10 rounded-full transition-colors text-gray-400 hover:text-white"
                        onMouseDown={(e) => e.stopPropagation()}
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto" onMouseDown={(e) => e.stopPropagation()}>
                    {layer.type === 'linear-bars' && (
                        <LinearEditor config={layer as LinearBarLayerConfig} update={updateLayer} />
                    )}
                    {layer.type === 'circular-bars' && (
                        <CircularEditor config={layer as CircularBarLayerConfig} update={updateLayer} />
                    )}
                    {layer.type === 'particles' && (
                        <ParticleEditor config={layer as ParticleLayerConfig} update={updateLayer} />
                    )}
                </div>
            </div>
        </div>
    );
}
