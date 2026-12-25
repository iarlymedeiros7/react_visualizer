import {
    clonePulseScene,
    rgbaToHex,
    type PulseScene,
    type PulseSceneElement,
} from './PulseSceneParser';
import { PULSE_PRESET_GALLERY } from './pulseTemplates';

export interface ExtractedPresetComponent {
    uid: string;
    presetId: string;
    presetName: string;
    presetAccent: string;
    presetCategory: 'orb' | 'official';
    sourceCompIdx: number;
    elementIndex: number;
    objType: Exclude<PulseSceneElement['objType'], 'AudioProvider'>;
    typeLabel: string;
    name: string;
    summary: string;
    previewColors: string[];
}

export interface PresetCatalogGroup {
    presetId: string;
    presetName: string;
    subtitle: string;
    accent: string;
    category: 'orb' | 'official';
    components: ExtractedPresetComponent[];
}

const TYPE_LABEL_MAP: Record<Exclude<PulseSceneElement['objType'], 'AudioProvider'>, string> = {
    Bars: 'Onda / Barras',
    Particles: 'Partículas',
    Image: 'Imagem / Textura',
    BlurEffect: 'Glow / Blur Stack',
    MotionBlurEffect: 'Motion Blur Zoom',
    RgbSplitEffect: 'RGB Split Glitch',
    MirrorEffect: 'Espelho / Caleidoscópio',
    Text: 'Texto Dinâmico',
};

function describeElement(el: Exclude<PulseSceneElement, { objType: 'AudioProvider' }>, compIdx: number): {
    name: string;
    summary: string;
    colors: string[];
} {
    const compTag = compIdx > 0 ? ` · Sub-Comp #${compIdx}` : '';
    switch (el.objType) {
        case 'Bars': {
            const c0 = el.materialPalette?.[0] || el.segment1.colorFromHex || rgbaToHex(el.segment1.colorFrom);
            const c1 = el.materialPalette?.[1] || el.segment1.colorToHex || rgbaToHex(el.segment1.colorTo);
            const colors = el.materialPalette && el.materialPalette.length > 0 ? el.materialPalette : [c0, c1];
            const shapeName =
                el.shapePath.type === 'Circle'
                    ? 'Circular 360°'
                    : el.shapePath.type === 'HorizontalLine'
                    ? 'Linha Horizontal'
                    : el.shapePath.type === 'SidedPolygon'
                    ? `Polígono (${el.shapePath.sides} lados)`
                    : el.shapePath.type;
            const segName =
                el.segment1.type === 'Line'
                    ? 'Onda Contínua'
                    : el.segment1.type === 'RoundBars'
                    ? 'Barras Arredondadas'
                    : el.segment1.type === 'SharpBars'
                    ? 'Barras Pontiagudas'
                    : el.segment1.type === 'CapsuleBars'
                    ? 'Barras Cápsula Neon'
                    : el.segment1.type === 'PeakBars'
                    ? 'Barras Peak-Hold'
                    : el.segment1.type === 'DualMirrorBars'
                    ? 'Barras Espelhadas Duplas'
                    : el.segment1.type === 'Oscilloscope'
                    ? 'Osciloscópio Real PCM'
                    : 'Barras Clássicas';
            return {
                name: el.name || `${segName} (${shapeName})`,
                summary: `${shapeName} · ${segName} · Softness ${el.softness}${compTag}`,
                colors,
            };
        }
        case 'Particles': {
            const colors =
                el.materialPalette && el.materialPalette.length > 0
                    ? el.materialPalette
                    : [rgbaToHex(el.colorFrom), rgbaToHex(el.colorTo)];
            const modeDesc =
                el.spawnAreaType === 'FireworksBurst'
                    ? 'Fogos / Explosão no Beat'
                    : el.spawnAreaType === 'DnaHelix'
                    ? 'Hélice DNA Dupla 3D'
                    : el.spawnAreaType === 'MatrixRain'
                    ? 'Chuva Digital (Data Stream)'
                    : el.spawnAreaType === 'AuroraRibbons'
                    ? 'Fitas Aurora (Seda Cósmica)'
                    : el.spawnAreaType === 'MetaballsGoo'
                    ? 'Gelatina Metaballs (Lava Lamp)'
                    : el.spawnAreaType === 'AmoebaBlob'
                    ? 'Ameba Elástica 360° (Jiggle)'
                    : el.spawnAreaType === 'GooeyOrbiters'
                    ? 'Gotas Viscosas em Órbita'
                    : el.spawnAreaType === 'SynapseGoo'
                    ? 'Sinapses Vivas (Teia de Plasma)'
                    : el.spawnAreaType === 'OrganicFloat'
                    ? 'Flutuante Orgânica (Simplex Noise)'
                    : el.spawnAreaType === 'BoilingOrbit'
                    ? 'Partículas Fervendo (Subindo)'
                    : el.spawnAreaType === 'CircleOrbit' || el.spawnAreaType === 'Circle'
                    ? 'Órbita Central Giratória'
                    : el.perspectiveDepth > 1
                    ? `Túnel 3D (${el.countLimit} pts)`
                    : `Campo 2D (${el.countLimit} pts)`;
            return {
                name: el.name || `Partículas (${modeDesc})`,
                summary: `${modeDesc} · Blend ${el.blendMode}${compTag}`,
                colors,
            };
        }
        case 'Image': {
            const c0 = rgbaToHex(el.color);
            const c1 = rgbaToHex(el.colorTo);
            let kind = 'Camada de Imagem';
            if (el.role === 'center') kind = 'Disco / Logo Central';
            else if (el.role === 'background') kind = 'Fundo / Ambiência';
            else if (el.customImage.includes('lens_flare')) kind = 'Lens Flare Óptico';
            else if (el.customImage.includes('rainbow')) kind = 'Textura Arco-Íris';
            else if (el.customImage.includes('vignette')) kind = 'Vinheta Cinematográfica';
            else if (el.customImage.startsWith('composition:')) kind = ` Anel / Camada Composta (${el.customImage})`;
            return {
                name: el.name && el.name !== 'Imagem' ? el.name : kind,
                summary: `${kind} · Escala ${Math.round(el.scale[0] * 100)}% · ${el.blendMode}${compTag}`,
                colors: el.materialPalette && el.materialPalette.length > 0 ? el.materialPalette : [c0, c1],
            };
        }
        case 'BlurEffect': {
            return {
                name: el.name || 'Halo Neon Glow (Blur Stack)',
                summary: `Raio ${(el.blurRadius * el.blurMultiplier).toFixed(1)}x · 3 Halos UV · ${el.blendMode}`,
                colors: [rgbaToHex(el.layer1Color), rgbaToHex(el.layer2Color), rgbaToHex(el.layer3Color)],
            };
        }
        case 'MotionBlurEffect': {
            return {
                name: el.name || 'Motion Blur Radial no Beat',
                summary: `Zoom / Rastro Direcional 9-tap · ${el.blendMode}`,
                colors: [rgbaToHex(el.color)],
            };
        }
        case 'RgbSplitEffect': {
            return {
                name: el.name || 'Aberração Cromática RGB Split',
                summary: `Glitch 3 Canais no Grave · ${el.blendMode}`,
                colors: [rgbaToHex(el.splitColor0), rgbaToHex(el.splitColor1), rgbaToHex(el.splitColor2)],
            };
        }
        case 'MirrorEffect': {
            const mLabel =
                el.mirrorMode === 'HorizontalAndVertical'
                    ? 'Quádruplo 4x'
                    : el.mirrorMode === 'Horizontal'
                    ? 'Horizontal'
                    : 'Vertical';
            return {
                name: el.name || `Espelho ${mLabel}`,
                summary: `Simetria ${mLabel} (${el.targetImage}) · ${el.blendMode}`,
                colors: [rgbaToHex(el.color)],
            };
        }
        case 'Text': {
            return {
                name: el.name || `Texto (${el.text || 'Título'})`,
                summary: `"${el.text}" · Fonte ${el.fontSize}px`,
                colors: [rgbaToHex(el.color)],
            };
        }
    }
}

let cachedCatalog: PresetCatalogGroup[] | null = null;

export function getPresetComponentCatalog(): PresetCatalogGroup[] {
    if (cachedCatalog) return cachedCatalog;

    cachedCatalog = PULSE_PRESET_GALLERY.map((preset) => {
        const scene = preset.buildScene();
        const components: ExtractedPresetComponent[] = [];

        scene.compositions.forEach((comp, compIdx) => {
            comp.elements.forEach((el, elIdx) => {
                if (el.objType === 'AudioProvider') return;
                const desc = describeElement(el, compIdx);
                components.push({
                    uid: `${preset.id}::c${compIdx}::e${elIdx}`,
                    presetId: preset.id,
                    presetName: preset.name,
                    presetAccent: preset.accent,
                    presetCategory: preset.category,
                    sourceCompIdx: compIdx,
                    elementIndex: elIdx,
                    objType: el.objType,
                    typeLabel: TYPE_LABEL_MAP[el.objType],
                    name: desc.name,
                    summary: desc.summary,
                    previewColors: desc.colors.slice(0, 5),
                });
            });
        });

        return {
            presetId: preset.id,
            presetName: preset.name,
            subtitle: preset.subtitle,
            accent: preset.accent,
            category: preset.category,
            components,
        };
    });

    return cachedCatalog;
}

function parseCompIndex(ref: string): number {
    if (!ref || !ref.startsWith('composition:')) return -1;
    const idx = Number(ref.split(':')[1]);
    return Number.isFinite(idx) ? Math.round(idx) : -1;
}

function makeUniqueId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function cloneSubCompTree(
    sourceScene: PulseScene,
    draftScene: PulseScene,
    srcCompIdx: number,
    visitedMap: Map<number, number>
): number {
    if (srcCompIdx <= 0 || srcCompIdx >= sourceScene.compositions.length) return 1;
    if (visitedMap.has(srcCompIdx)) return visitedMap.get(srcCompIdx)!;

    const newCompIdx = draftScene.compositions.length;
    visitedMap.set(srcCompIdx, newCompIdx);

    const clonedElements: PulseSceneElement[] = JSON.parse(
        JSON.stringify(sourceScene.compositions[srcCompIdx].elements)
    );
    draftScene.compositions.push({
        index: newCompIdx,
        elements: clonedElements,
    });

    for (const el of clonedElements) {
        el.id = makeUniqueId(el.objType.toLowerCase());
        if (el.objType === 'Bars') {
            el.audioProviderIndex = 1;
        } else if (el.objType === 'BlurEffect' && el.sourceCompositionIndex > 0) {
            el.sourceCompositionIndex = cloneSubCompTree(sourceScene, draftScene, el.sourceCompositionIndex, visitedMap);
        } else if (el.objType === 'Image') {
            const cRef = parseCompIndex(el.customImage);
            if (cRef > 0) {
                el.customImage = `composition:${cloneSubCompTree(sourceScene, draftScene, cRef, visitedMap)}`;
            }
            const mRef = parseCompIndex(el.maskImage);
            if (mRef > 0) {
                el.maskImage = `composition:${cloneSubCompTree(sourceScene, draftScene, mRef, visitedMap)}`;
            }
        } else if (
            el.objType === 'MotionBlurEffect' ||
            el.objType === 'RgbSplitEffect' ||
            el.objType === 'MirrorEffect'
        ) {
            const tRef = parseCompIndex(el.targetImage);
            if (tRef > 0) {
                el.targetImage = `composition:${cloneSubCompTree(sourceScene, draftScene, tRef, visitedMap)}`;
            }
        }
    }

    return newCompIdx;
}

/**
 * Inserts a single individual component from ANY of the 23 presets into the user's current active scene
 * without wiping existing layers, remapping sub-compositions cleanly so everything renders & is editable!
 */
export function insertIndividualPresetComponent(
    targetScene: PulseScene,
    presetId: string,
    componentUid: string
): { scene: PulseScene; insertedId: string; insertedCompIdx: number } | null {
    const preset = PULSE_PRESET_GALLERY.find((p) => p.id === presetId);
    if (!preset) return null;

    const sourceScene = preset.buildScene();
    const parts = componentUid.split('::');
    const compIdx = Number((parts[1] || 'c0').replace('c', ''));
    const elIdx = Number((parts[2] || 'e0').replace('e', ''));

    const srcComp = sourceScene.compositions[compIdx];
    const srcEl = srcComp?.elements[elIdx];
    if (!srcEl || srcEl.objType === 'AudioProvider') return null;

    const draft = clonePulseScene(targetScene);
    const clonedEl: Exclude<PulseSceneElement, { objType: 'AudioProvider' }> = JSON.parse(JSON.stringify(srcEl));
    clonedEl.id = makeUniqueId(clonedEl.objType.toLowerCase());
    clonedEl.visible = true;

    const compMap = new Map<number, number>();
    const hasActiveComp1 =
        draft.compositions.length > 1 &&
        draft.compositions[1].elements.some((e) => e.objType !== 'AudioProvider' && e.visible);

    // 1. Bars: route into Comp[1] if target scene uses Comp[1] Glow pipeline and source element came from a sub-comp
    if (clonedEl.objType === 'Bars') {
        clonedEl.audioProviderIndex = 1;
        const comp0HasGlowOnComp1 = draft.compositions[0].elements.some(
            (e) =>
                (e.objType === 'BlurEffect' && e.sourceCompositionIndex === 1) ||
                (e.objType === 'Image' && e.customImage === 'composition:1')
        );
        if (compIdx > 0 && draft.compositions[1] && comp0HasGlowOnComp1) {
            draft.compositions[1].elements.unshift(clonedEl);
            return { scene: draft, insertedId: clonedEl.id, insertedCompIdx: 1 };
        }
        const centerIdx = draft.compositions[0].elements.findIndex((e) => e.objType === 'Image' && e.role === 'center');
        if (centerIdx >= 0) {
            draft.compositions[0].elements.splice(centerIdx, 0, clonedEl);
        } else {
            draft.compositions[0].elements.push(clonedEl);
        }
        return { scene: draft, insertedId: clonedEl.id, insertedCompIdx: 0 };
    }

    // 2. Post-effects referencing sub-compositions
    if (clonedEl.objType === 'BlurEffect') {
        if (hasActiveComp1) {
            clonedEl.sourceCompositionIndex = 1;
        } else if (clonedEl.sourceCompositionIndex > 0) {
            clonedEl.sourceCompositionIndex = cloneSubCompTree(
                sourceScene,
                draft,
                clonedEl.sourceCompositionIndex,
                compMap
            );
        }
        const mRef = parseCompIndex(clonedEl.maskImage);
        if (mRef > 0) {
            clonedEl.maskImage = hasActiveComp1
                ? 'composition:1'
                : `composition:${cloneSubCompTree(sourceScene, draft, mRef, compMap)}`;
        }
    } else if (
        clonedEl.objType === 'MotionBlurEffect' ||
        clonedEl.objType === 'RgbSplitEffect' ||
        clonedEl.objType === 'MirrorEffect'
    ) {
        const tRef = parseCompIndex(clonedEl.targetImage);
        if (tRef > 0) {
            clonedEl.targetImage = hasActiveComp1
                ? 'composition:1'
                : `composition:${cloneSubCompTree(sourceScene, draft, tRef, compMap)}`;
        }
    } else if (clonedEl.objType === 'Image') {
        const cRef = parseCompIndex(clonedEl.customImage);
        if (cRef > 0) {
            clonedEl.customImage = `composition:${cloneSubCompTree(sourceScene, draft, cRef, compMap)}`;
        }
        const mRef = parseCompIndex(clonedEl.maskImage);
        if (mRef > 0) {
            clonedEl.maskImage = hasActiveComp1
                ? 'composition:1'
                : `composition:${cloneSubCompTree(sourceScene, draft, mRef, compMap)}`;
        }
        if (
            clonedEl.role === 'background' &&
            draft.compositions[0].elements.some((e) => e.objType === 'Image' && e.role === 'background')
        ) {
            clonedEl.role = 'overlay';
            clonedEl.name = `${clonedEl.name} (Overlay)`;
            if (clonedEl.color.a > 0.85) clonedEl.color.a = 0.55;
        }
    }

    // Insert into Comp[0] at the proper visual depth (before Center Logo for particles/effects, on top for flares/text)
    const comp0 = draft.compositions[0];
    const centerIdx = comp0.elements.findIndex((e) => e.objType === 'Image' && e.role === 'center');
    const placeOnTop =
        clonedEl.objType === 'Text' ||
        (clonedEl.objType === 'Image' && clonedEl.customImage.includes('lens_flare'));

    if (!placeOnTop && centerIdx >= 0) {
        comp0.elements.splice(centerIdx, 0, clonedEl);
    } else {
        comp0.elements.push(clonedEl);
    }

    return { scene: draft, insertedId: clonedEl.id, insertedCompIdx: 0 };
}

/**
 * Merges all modular visual layers (waves, particles, flares, effects) of a chosen preset
 * into the user's current scene while keeping the user's active Background & Center Orb intact!
 */
export function mergePresetLayersIntoScene(
    targetScene: PulseScene,
    presetId: string
): { scene: PulseScene; addedCount: number } | null {
    const preset = PULSE_PRESET_GALLERY.find((p) => p.id === presetId);
    if (!preset) return null;

    const sourceScene = preset.buildScene();
    const draft = clonePulseScene(targetScene);
    const compMap = new Map<number, number>();
    let addedCount = 0;

    // Clone all sub-compositions of sourceScene first so their effects/bars work without colliding with Comp[1]
    for (let ci = 1; ci < sourceScene.compositions.length; ci++) {
        cloneSubCompTree(sourceScene, draft, ci, compMap);
    }

    const comp0 = draft.compositions[0];
    const hasBg = comp0.elements.some((e) => e.objType === 'Image' && e.role === 'background');
    const hasCenter = comp0.elements.some((e) => e.objType === 'Image' && e.role === 'center');

    for (const rawEl of sourceScene.compositions[0].elements) {
        if (rawEl.objType === 'AudioProvider') continue;
        if (rawEl.objType === 'Image' && rawEl.role === 'background' && hasBg) continue;
        if (rawEl.objType === 'Image' && rawEl.role === 'center' && hasCenter) continue;

        const el: Exclude<PulseSceneElement, { objType: 'AudioProvider' }> = JSON.parse(JSON.stringify(rawEl));
        el.id = makeUniqueId(el.objType.toLowerCase());
        el.name = `${el.name} [${preset.name.split('—')[0].trim()}]`;

        if (el.objType === 'Bars') {
            el.audioProviderIndex = 1;
        } else if (el.objType === 'BlurEffect' && el.sourceCompositionIndex > 0) {
            el.sourceCompositionIndex =
                compMap.get(el.sourceCompositionIndex) ??
                cloneSubCompTree(sourceScene, draft, el.sourceCompositionIndex, compMap);
        } else if (el.objType === 'Image') {
            const cRef = parseCompIndex(el.customImage);
            if (cRef > 0) {
                el.customImage = `composition:${
                    compMap.get(cRef) ?? cloneSubCompTree(sourceScene, draft, cRef, compMap)
                }`;
            }
            const mRef = parseCompIndex(el.maskImage);
            if (mRef > 0) {
                el.maskImage = `composition:${
                    compMap.get(mRef) ?? cloneSubCompTree(sourceScene, draft, mRef, compMap)
                }`;
            }
        } else if (
            el.objType === 'MotionBlurEffect' ||
            el.objType === 'RgbSplitEffect' ||
            el.objType === 'MirrorEffect'
        ) {
            const tRef = parseCompIndex(el.targetImage);
            if (tRef > 0) {
                el.targetImage = `composition:${
                    compMap.get(tRef) ?? cloneSubCompTree(sourceScene, draft, tRef, compMap)
                }`;
            }
        }

        const cIdx = comp0.elements.findIndex((e) => e.objType === 'Image' && e.role === 'center');
        if (cIdx >= 0 && el.objType !== 'Text') {
            comp0.elements.splice(cIdx, 0, el);
        } else {
            comp0.elements.push(el);
        }
        addedCount++;
    }

    return { scene: draft, addedCount };
}
