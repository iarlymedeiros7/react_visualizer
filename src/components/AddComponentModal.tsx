import React, { useMemo, useState } from 'react';
import {
    Activity,
    BarChart3,
    Clock,
    Droplets,
    Flame,
    FlipHorizontal2,
    Image as ImageIcon,
    Layers,
    Orbit,
    Plus,
    Radio,
    Search,
    Sparkles,
    Sun,
    Tag,
    Triangle,
    Type,
    Wand2,
    Waves,
    X,
    Zap,
} from 'lucide-react';
import {
    getPresetComponentCatalog,
    type ExtractedPresetComponent,
} from '../engine/pulse/presetComponentCatalog';

export type QuickComponentType =
    | 'fireworks-burst'
    | 'dna-helix'
    | 'matrix-rain'
    | 'aurora-ribbons'
    | 'oscilloscope-circle'
    | 'oscilloscope-line'
    | 'metaballs-goo'
    | 'amoeba-blob'
    | 'gooey-orbiters'
    | 'synapse-goo'
    | 'organic-float-particles'
    | 'boiling-particles-ember'
    | 'boiling-particles-multi'
    | 'orbit-particles-multi'
    | 'orbit-particles-single'
    | 'capsule-ring-bars'
    | 'peak-hold-bars'
    | 'dual-mirror-bars'
    | 'morph-wave'
    | 'radial-bars'
    | 'triangle-bars'
    | 'bottom-spectrum'
    | 'particles-3d'
    | 'beat-flare'
    | 'rgb-split-fx'
    | 'motion-blur-fx'
    | 'mirror-kaleidoscope'
    | 'custom-image-overlay'
    | 'dynamic-text-viz'
    | 'title-card'
    | 'progress-timer'
    | 'social-badge';

interface AddComponentModalProps {
    isOpen: boolean;
    onClose: () => void;
    onAdd: (kind: QuickComponentType) => void;
    onInsertPresetComponent: (presetId: string, componentUid: string) => void;
    onMergePreset: (presetId: string) => void;
}

const COMPONENT_CATALOG: Array<{
    id: QuickComponentType;
    group: 'webgl' | 'fx' | 'hyperframes';
    title: string;
    desc: string;
    badge: string;
    accent: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
    {
        id: 'fireworks-burst',
        group: 'webgl',
        title: 'Fogos / Explosão no Beat',
        desc: 'Explosões radiais de faíscas com gravidade e rastro cometa disparadas automaticamente no drop.',
        badge: 'Novo · v11',
        accent: 'text-orange-300 bg-orange-500/20 border-orange-400/50',
        icon: Sparkles,
    },
    {
        id: 'dna-helix',
        group: 'webgl',
        title: 'Hélice DNA Dupla 3D',
        desc: 'Duas fitas helicoidais entrelaçadas com pontes luminosas que se expandem com a voz/médios.',
        badge: 'Novo · v11',
        accent: 'text-emerald-300 bg-emerald-500/20 border-emerald-400/50',
        icon: Activity,
    },
    {
        id: 'matrix-rain',
        group: 'webgl',
        title: 'Chuva Digital (Data Stream)',
        desc: 'Colunas verticais neon descendo em cascata que aceleram e brilham mais forte no grave.',
        badge: 'Novo · v11',
        accent: 'text-lime-300 bg-lime-500/20 border-lime-400/50',
        icon: Layers,
    },
    {
        id: 'aurora-ribbons',
        group: 'webgl',
        title: 'Fitas Aurora (Seda Cósmica)',
        desc: 'Cortinas fluidas de luz ondulando suavemente pelo palco com graves e ondulações nos agudos.',
        badge: 'Novo · v11',
        accent: 'text-sky-300 bg-sky-500/20 border-sky-400/50',
        icon: Waves,
    },
    {
        id: 'oscilloscope-circle',
        group: 'webgl',
        title: 'Osciloscópio Circular 360° (Sinal Real)',
        desc: 'Corda luminosa de áudio em tempo real (PCM) ao redor da logo central com halo aditivo.',
        badge: 'Novo · PCM',
        accent: 'text-cyan-300 bg-cyan-500/20 border-cyan-400/50',
        icon: Activity,
    },
    {
        id: 'oscilloscope-line',
        group: 'webgl',
        title: 'Osciloscópio Linear (Onda Real)',
        desc: 'Linha clássica de estúdio reagindo à forma de onda verdadeira da música em alta fluidez.',
        badge: 'Novo · PCM',
        accent: 'text-teal-300 bg-teal-500/20 border-teal-400/50',
        icon: Waves,
    },
    {
        id: 'metaballs-goo',
        group: 'webgl',
        title: 'Metaballs de Gelatina (Lava Lamp)',
        desc: 'Esferas translúcidas viscosas que se fundem e separam com o Orbe central via shader GPU.',
        badge: 'Novo · Fluido',
        accent: 'text-fuchsia-300 bg-fuchsia-500/20 border-fuchsia-400/50',
        icon: Droplets,
    },
    {
        id: 'amoeba-blob',
        group: 'webgl',
        title: 'Ameba Viva — Pulso Gelatinoso 360°',
        desc: 'Membrana elástica espessa ao redor da logo que ondula e respira com graves, médios e agudos.',
        badge: 'Novo · Fluido',
        accent: 'text-emerald-300 bg-emerald-500/20 border-emerald-400/50',
        icon: Waves,
    },
    {
        id: 'gooey-orbiters',
        group: 'webgl',
        title: 'Gotas Viscosas em Órbita',
        desc: 'Gotas gelatinosas que orbitam o centro e criam pontes elásticas quando passam perto uma da outra.',
        badge: 'Novo · Fluido',
        accent: 'text-amber-300 bg-amber-500/20 border-amber-400/50',
        icon: Orbit,
    },
    {
        id: 'synapse-goo',
        group: 'webgl',
        title: 'Sinapses Vivas (Teia de Plasma)',
        desc: 'Nós luminosos em deriva orgânica ligados por filamentos elásticos de energia reativos à batida.',
        badge: 'Novo · Fluido',
        accent: 'text-sky-300 bg-sky-500/20 border-sky-400/50',
        icon: Zap,
    },
    {
        id: 'organic-float-particles',
        group: 'webgl',
        title: 'Partículas Flutuantes Orgânicas (Névoa)',
        desc: 'Deriva suave em fluxo Simplex Noise (estilo vagalumes/névoa): surgem e somem organicamente, sem aspecto de brasa.',
        badge: 'Novo · Orgânico',
        accent: 'text-emerald-300 bg-emerald-500/20 border-emerald-400/50',
        icon: Sparkles,
    },
    {
        id: 'boiling-particles-ember',
        group: 'webgl',
        title: 'Partículas Fervendo (Brasas / Fogo)',
        desc: 'Efeito efervescente: partículas giram ao redor do Orbe, sobem flutuando e se dissolvem suavemente.',
        badge: 'Novo · Fervendo',
        accent: 'text-orange-300 bg-orange-500/20 border-orange-400/50',
        icon: Flame,
    },
    {
        id: 'boiling-particles-multi',
        group: 'webgl',
        title: 'Partículas Fervendo (Multi-Cores)',
        desc: 'Bolhas e centelhas multi-cores orbitando, subindo em espiral e sumindo ao redor do centro.',
        badge: 'Novo · Fervendo',
        accent: 'text-cyan-300 bg-cyan-500/20 border-cyan-400/45',
        icon: Flame,
    },
    {
        id: 'capsule-ring-bars',
        group: 'webgl',
        title: 'Anel de Barras Cápsula 360°',
        desc: 'Barras em formato de cápsula arredondada nas duas pontas com brilho neon aditivo.',
        badge: 'Novo · Barras',
        accent: 'text-fuchsia-300 bg-fuchsia-500/20 border-fuchsia-400/45',
        icon: Radio,
    },
    {
        id: 'peak-hold-bars',
        group: 'webgl',
        title: 'Barras Peak-Hold (Pontas Flutuantes)',
        desc: 'Espectro com marcadores de pico luminosos que sobem no grave e caem com gravidade.',
        badge: 'Novo · Barras',
        accent: 'text-emerald-300 bg-emerald-500/20 border-emerald-400/45',
        icon: BarChart3,
    },
    {
        id: 'dual-mirror-bars',
        group: 'webgl',
        title: 'Barras Espelhadas Duplas (Mirror)',
        desc: 'Simetria dupla interna/externa com núcleo brilhante para anéis ou rodapé prisma.',
        badge: 'Novo · Barras',
        accent: 'text-sky-300 bg-sky-500/20 border-sky-400/45',
        icon: Activity,
    },
    {
        id: 'orbit-particles-multi',
        group: 'webgl',
        title: 'Partículas Orbe no Centro (Multi-Cores)',
        desc: 'Anel de partículas luminosas girando 360° em torno do Orbe com paleta multi-cores editável.',
        badge: 'Novo · Orbe',
        accent: 'text-amber-300 bg-amber-500/20 border-amber-400/45',
        icon: Orbit,
    },
    {
        id: 'orbit-particles-single',
        group: 'webgl',
        title: 'Partículas Orbe no Centro (Cor Única)',
        desc: 'Partículas monocromáticas com rastro cometa orbitando suavemente a borda central.',
        badge: 'Novo · Orbe',
        accent: 'text-yellow-200 bg-yellow-500/15 border-yellow-400/35',
        icon: Orbit,
    },
    {
        id: 'morph-wave',
        group: 'webgl',
        title: 'Nova Onda Morph Líquida',
        desc: 'Camada fluida de plasma circular ao redor do Orbe com fusão luminosa e material editável.',
        badge: 'WebGL .viz',
        accent: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30',
        icon: Activity,
    },
    {
        id: 'radial-bars',
        group: 'webgl',
        title: 'Anel de Barras Radiais 360°',
        desc: 'Barras arredondadas circulares sincronizadas às frequências graves, médias e agudas.',
        badge: 'WebGL .viz',
        accent: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/30',
        icon: Radio,
    },
    {
        id: 'triangle-bars',
        group: 'webgl',
        title: 'Polígono / Triângulo Neon',
        desc: 'Geometria poligonal reativa (3 a 8 lados) com barras SharpBars estilo Pulse #07.',
        badge: 'WebGL .viz',
        accent: 'text-teal-300 bg-teal-500/15 border-teal-400/30',
        icon: Triangle,
    },
    {
        id: 'bottom-spectrum',
        group: 'webgl',
        title: 'Espectro Linear Horizontal',
        desc: 'Equalizador clássico de rodapé ou topo reagindo ao espectro completo.',
        badge: 'WebGL .viz',
        accent: 'text-sky-300 bg-sky-500/15 border-sky-400/30',
        icon: BarChart3,
    },
    {
        id: 'particles-3d',
        group: 'webgl',
        title: 'Túnel de Partículas 3D',
        desc: 'Campo profundo de estrelas voando em direção à câmera conforme a batida.',
        badge: 'WebGL .viz',
        accent: 'text-purple-300 bg-purple-500/15 border-purple-400/30',
        icon: Sparkles,
    },
    {
        id: 'beat-flare',
        group: 'webgl',
        title: 'Lens Flare Óptico no Grave',
        desc: 'Brilho óptico aditivo que pulsa nos impactos do bumbo com cor de material livre.',
        badge: 'WebGL .viz',
        accent: 'text-orange-300 bg-orange-500/15 border-orange-400/30',
        icon: Sun,
    },
    {
        id: 'custom-image-overlay',
        group: 'webgl',
        title: 'Camada de Imagem / Textura',
        desc: 'Adicione um PNG/JPG extra, disco decorativo, arco-íris ou vinheta com máscara e cor.',
        badge: 'WebGL .viz',
        accent: 'text-blue-300 bg-blue-500/15 border-blue-400/30',
        icon: ImageIcon,
    },
    {
        id: 'dynamic-text-viz',
        group: 'webgl',
        title: 'Texto Dinâmico Nativo (.viz)',
        desc: 'Texto GPU com variáveis {Artist}, {Title}, {TimeCurrent} e cores de material.',
        badge: 'WebGL .viz',
        accent: 'text-slate-200 bg-slate-500/15 border-slate-400/30',
        icon: Type,
    },
    {
        id: 'rgb-split-fx',
        group: 'fx',
        title: 'Glitch RGB Split no Grave',
        desc: 'Separação cromática de 3 canais nas ondas quando o grave bate forte.',
        badge: 'Shader FX',
        accent: 'text-rose-300 bg-rose-500/15 border-rose-400/30',
        icon: Zap,
    },
    {
        id: 'motion-blur-fx',
        group: 'fx',
        title: 'Motion Blur Radial Zoom',
        desc: 'Rastro luminoso de zoom 9-tap sincronizado aos picos de energia musical.',
        badge: 'Shader FX',
        accent: 'text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-400/30',
        icon: Wand2,
    },
    {
        id: 'mirror-kaleidoscope',
        group: 'fx',
        title: 'Espelho / Caleidoscópio',
        desc: 'Espelhamento horizontal, vertical ou quádruplo das ondas com tintura por quadrante.',
        badge: 'Shader FX',
        accent: 'text-violet-300 bg-violet-500/15 border-violet-400/30',
        icon: FlipHorizontal2,
    },
    {
        id: 'title-card',
        group: 'hyperframes',
        title: 'Cartão Artista & Música',
        desc: 'Lower-third elegante com nome do artista, faixa e pulso sutil no beat.',
        badge: 'HyperFrames',
        accent: 'text-pink-300 bg-pink-500/15 border-pink-400/30',
        icon: Type,
    },
    {
        id: 'progress-timer',
        group: 'hyperframes',
        title: 'Barra de Progresso & Timer',
        desc: 'Linha de tempo sincronizada com contador MM:SS renderizada no vídeo.',
        badge: 'HyperFrames',
        accent: 'text-teal-300 bg-teal-500/15 border-teal-400/30',
        icon: Clock,
    },
    {
        id: 'social-badge',
        group: 'hyperframes',
        title: 'Selo @Canal / Marca d’Água',
        desc: 'Assinatura visual ou arroba do canal posicionável em qualquer canto.',
        badge: 'HyperFrames',
        accent: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/30',
        icon: Tag,
    },
];

type ElementTypeFilter = 'all' | 'Bars' | 'Particles' | 'Image' | 'fx' | 'Text';

export const AddComponentModal: React.FC<AddComponentModalProps> = ({
    isOpen,
    onClose,
    onAdd,
    onInsertPresetComponent,
    onMergePreset,
}) => {
    const [activeTab, setActiveTab] = useState<'modular' | 'presets'>('modular');
    const [search, setSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState<ElementTypeFilter>('all');

    const presetCatalog = useMemo(() => (isOpen ? getPresetComponentCatalog() : []), [isOpen]);

    const filteredPresetGroups = useMemo(() => {
        const q = search.trim().toLowerCase();
        return presetCatalog
            .map((grp) => {
                const comps = grp.components.filter((c) => {
                    if (typeFilter === 'fx') {
                        if (
                            c.objType !== 'BlurEffect' &&
                            c.objType !== 'MotionBlurEffect' &&
                            c.objType !== 'RgbSplitEffect' &&
                            c.objType !== 'MirrorEffect'
                        ) {
                            return false;
                        }
                    } else if (typeFilter !== 'all' && c.objType !== typeFilter) {
                        return false;
                    }
                    if (!q) return true;
                    return (
                        grp.presetName.toLowerCase().includes(q) ||
                        c.name.toLowerCase().includes(q) ||
                        c.typeLabel.toLowerCase().includes(q) ||
                        c.summary.toLowerCase().includes(q)
                    );
                });
                return { ...grp, components: comps };
            })
            .filter((grp) => grp.components.length > 0);
    }, [presetCatalog, search, typeFilter]);

    if (!isOpen) return null;

    const webglItems = COMPONENT_CATALOG.filter((c) => c.group === 'webgl');
    const fxItems = COMPONENT_CATALOG.filter((c) => c.group === 'fx');
    const hfItems = COMPONENT_CATALOG.filter((c) => c.group === 'hyperframes');

    const renderQuickCard = (item: (typeof COMPONENT_CATALOG)[number]) => {
        const Icon = item.icon;
        return (
            <button
                key={item.id}
                onClick={() => {
                    onAdd(item.id);
                    onClose();
                }}
                className="group text-left p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-cyan-400/50 transition-all flex items-start gap-3"
            >
                <div className={`p-2.5 rounded-xl border shrink-0 ${item.accent}`}>
                    <Icon size={18} />
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white group-hover:text-cyan-200 truncate">
                            {item.title}
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/8 text-slate-300 shrink-0">
                            {item.badge}
                        </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">{item.desc}</p>
                </div>
            </button>
        );
    };

    const renderExtractedComponent = (comp: ExtractedPresetComponent) => (
        <div
            key={comp.uid}
            className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-black/30 hover:bg-white/[0.06] border border-white/8 hover:border-cyan-400/40 transition-all"
        >
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                    <div className="flex -space-x-1 shrink-0">
                        {comp.previewColors.slice(0, 4).map((hex, idx) => (
                            <span
                                key={idx}
                                className="w-2.5 h-2.5 rounded-full ring-1 ring-black/70"
                                style={{ backgroundColor: hex }}
                            />
                        ))}
                    </div>
                    <span className="text-[11px] font-semibold text-white truncate">{comp.name}</span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/8 text-cyan-200/90 font-mono shrink-0">
                        {comp.typeLabel}
                    </span>
                </div>
                <p className="text-[10px] text-slate-400 truncate mt-0.5">{comp.summary}</p>
            </div>
            <button
                onClick={() => {
                    onInsertPresetComponent(comp.presetId, comp.uid);
                    onClose();
                }}
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/35 text-[10px] font-bold text-cyan-200 flex items-center gap-1 transition-colors"
                title="Inserir este componente individual na cena atual e abrir no editor de Camadas"
            >
                <Plus size={11} />
                Inserir
            </button>
        </div>
    );

    const totalExtractedCount = presetCatalog.reduce((acc, g) => acc + g.components.length, 0);

    return (
        <div
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/78 backdrop-blur-sm p-4"
            onClick={onClose}
        >
            <div
                className="w-full max-w-4xl bg-[#0b101b] border border-white/12 rounded-2xl shadow-[0_28px_90px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col max-h-[88vh]"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/[0.02] shrink-0">
                    <div>
                        <h2 className="text-base font-bold text-white">Adicionar Componente Individual ao Palco</h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                            Insira novos elementos modulares ou extraia qualquer componente individual dos {presetCatalog.length} presets — todos 100% editáveis em Camadas
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                        aria-label="Fechar"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Mode Switcher Tabs */}
                <div className="px-6 pt-3 pb-2.5 border-b border-white/8 bg-[#090d16] flex flex-wrap items-center gap-2 shrink-0">
                    <button
                        onClick={() => setActiveTab('modular')}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                            activeTab === 'modular'
                                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                                : 'bg-white/5 text-slate-400 hover:text-white border border-transparent'
                        }`}
                    >
                        <Sparkles size={13} />
                        Componentes Novos Rápidos ({COMPONENT_CATALOG.length})
                    </button>
                    <button
                        onClick={() => setActiveTab('presets')}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                            activeTab === 'presets'
                                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/45'
                                : 'bg-white/5 text-slate-400 hover:text-white border border-transparent'
                        }`}
                    >
                        <Layers size={13} />
                        Elementos de Todos os Presets ({presetCatalog.length} Presets · {totalExtractedCount} Componentes)
                    </button>
                </div>

                {activeTab === 'modular' ? (
                    <div className="p-6 space-y-5 overflow-y-auto studio-scroll flex-1">
                        <div className="space-y-2.5">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                                Partículas Orbitais, Ondas, Barras & Imagens (GPU Pulse WebGL)
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                {webglItems.map(renderQuickCard)}
                            </div>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-white/8">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-300">
                                Pós-Efeitos Shader Reativos (RGB Split, Motion Blur & Espelho)
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                {fxItems.map(renderQuickCard)}
                            </div>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-white/8">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                                Elementos Gráficos & Metadados (HyperFrames)
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                {hfItems.map(renderQuickCard)}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col flex-1 min-h-0">
                        {/* Search & Filter Bar for All Preset Elements */}
                        <div className="px-6 py-3 border-b border-white/8 bg-white/[0.015] flex flex-col sm:flex-row gap-2.5 shrink-0">
                            <div className="relative flex-1">
                                <Search
                                    size={13}
                                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                                />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Buscar preset ou componente (ex: triângulo, partículas, flare, arco-íris, #07, #14)..."
                                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/45 border border-white/10 focus:border-cyan-400/50 focus:outline-none text-xs text-white placeholder:text-slate-500"
                                />
                            </div>
                            <div className="flex items-center gap-1 flex-wrap">
                                {(
                                    [
                                        { id: 'all', label: 'Todos' },
                                        { id: 'Bars', label: 'Ondas/Barras' },
                                        { id: 'Particles', label: 'Partículas' },
                                        { id: 'Image', label: 'Imagens/Flares' },
                                        { id: 'fx', label: 'Efeitos FX' },
                                        { id: 'Text', label: 'Textos' },
                                    ] as Array<{ id: ElementTypeFilter; label: string }>
                                ).map((f) => (
                                    <button
                                        key={f.id}
                                        onClick={() => setTypeFilter(f.id)}
                                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                                            typeFilter === f.id
                                                ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                                                : 'bg-white/5 text-slate-400 hover:text-white border border-transparent'
                                        }`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="p-6 space-y-4 overflow-y-auto studio-scroll flex-1">
                            {filteredPresetGroups.map((grp) => (
                                <div
                                    key={grp.presetId}
                                    className="rounded-2xl bg-white/[0.025] border border-white/10 p-3.5 space-y-2.5"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/8">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span
                                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                                style={{ backgroundColor: grp.accent }}
                                            />
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-white truncate">
                                                    {grp.presetName}
                                                </div>
                                                <div className="text-[10px] text-slate-400 truncate">
                                                    {grp.subtitle}
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => {
                                                onMergePreset(grp.presetId);
                                                onClose();
                                            }}
                                            className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[10px] font-bold text-emerald-200 flex items-center gap-1 transition-colors"
                                            title="Empilhar todas as ondas, partículas e efeitos deste preset sobre a cena atual (mantendo seu Fundo e Centro)"
                                        >
                                            <Layers size={11} />
                                            + Mesclar Camadas do Preset
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                        {grp.components.map(renderExtractedComponent)}
                                    </div>
                                </div>
                            ))}

                            {filteredPresetGroups.length === 0 && (
                                <div className="text-center py-10 text-xs text-slate-500">
                                    Nenhum componente encontrado para "{search}".
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
