import React, { useMemo } from 'react';
import type {
    HyperFramesPhrase,
    HyperFramesWidget,
    KaraokeConfig,
} from '../engine/hyperframes/hyperframesTypes';

interface HyperFramesOverlayStageProps {
    currentTime: number;
    duration: number;
    beat: number;
    stageHeight: number;
    karaoke: KaraokeConfig;
    widgets: HyperFramesWidget[];
    trackTitle: string;
    trackArtist: string;
}

function formatClock(sec: number): string {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Deterministic HyperFrames DOM Composition Overlay Layer (`hf-seek` synchronized).
 * Every visual property is a pure function of `(currentTime, duration, beat)` — zero timers,
 * guaranteeing 100% identical output in 60 FPS Live Preview, Fullscreen, and Headless MP4 Export!
 */
export const HyperFramesOverlayStage: React.FC<HyperFramesOverlayStageProps> = ({
    currentTime,
    duration,
    beat,
    stageHeight,
    karaoke,
    widgets,
    trackTitle,
    trackArtist,
}) => {
    // Proportional typography scaling relative to 1080p reference frame
    const scaleFactor = Math.max(0.32, (stageHeight || 720) / 1080);

    // Find active Karaoke phrase at `t = currentTime - timeOffsetSec`
    const adjTime = currentTime - (karaoke.timeOffsetSec || 0);

    const { activePhrase, nextPhrase } = useMemo(() => {
        if (!karaoke.enabled || karaoke.phrases.length === 0) {
            return { activePhrase: null as HyperFramesPhrase | null, nextPhrase: null as HyperFramesPhrase | null };
        }
        const list = karaoke.phrases;
        let foundIdx = -1;

        for (let i = 0; i < list.length; i++) {
            const p = list[i];
            const preLead = 0.16;
            const postHold = i + 1 < list.length ? Math.min(0.28, Math.max(0.05, (list[i + 1].start - p.end) * 0.6)) : 0.45;
            if (adjTime >= p.start - preLead && adjTime <= p.end + postHold) {
                foundIdx = i;
                break;
            }
        }

        if (foundIdx >= 0) {
            return {
                activePhrase: list[foundIdx],
                nextPhrase: foundIdx + 1 < list.length ? list[foundIdx + 1] : null,
            };
        }

        return { activePhrase: null, nextPhrase: null };
    }, [karaoke.enabled, karaoke.phrases, adjTime]);

    const fontPx = Math.max(15, Math.round(karaoke.fontSize * scaleFactor));

    // Smooth deterministic entrance/exit envelope (no CSS transitions that lag during frame-seeking!)
    let phraseOpacity = 1;
    let phraseOffsetY = 0;
    if (activePhrase) {
        const enterT = (adjTime - (activePhrase.start - 0.16)) / 0.16;
        if (enterT < 1) {
            const c = Math.max(0, Math.min(1, enterT));
            phraseOpacity = c;
            phraseOffsetY = (1 - c) * 10 * scaleFactor;
        } else if (adjTime > activePhrase.end) {
            const exitT = (adjTime - activePhrase.end) / 0.28;
            phraseOpacity = Math.max(0, 1 - Math.min(1, exitT));
        }
    }

    return (
        <div
            data-composition-id="pulse-hyperframes-overlay"
            className="absolute inset-0 pointer-events-none select-none overflow-hidden z-20"
        >
            {/* 1. EASILY ADDED HYPERFRAMES VISUAL WIDGETS */}
            {widgets
                .filter((w) => w.visible)
                .map((w) => {
                    const ws = w.scale * scaleFactor;
                    const beatPulse = 1 + Math.max(0, Math.min(0.08, beat * 0.045));

                    if (w.kind === 'title-card') {
                        const displayTitle = w.primaryText.trim() || trackTitle || 'Faixa Sem Título';
                        const displaySub = w.secondaryText.trim() || trackArtist || 'IAmedeiros Pulse';
                        return (
                            <div
                                key={w.id}
                                className="clip absolute flex items-center gap-3 rounded-2xl border border-white/15 backdrop-blur-md"
                                style={{
                                    left: `${w.x}%`,
                                    top: `${w.y}%`,
                                    transform: `translate(-50%, -50%) scale(${(ws * beatPulse).toFixed(3)})`,
                                    padding: '12px 20px',
                                    background: 'rgba(6, 10, 20, 0.72)',
                                    boxShadow: `0 12px 36px rgba(0,0,0,0.55), 0 0 24px ${w.accentColor}26`,
                                }}
                            >
                                <div
                                    style={{
                                        width: 5,
                                        height: 40,
                                        borderRadius: 999,
                                        backgroundColor: w.accentColor,
                                        boxShadow: `0 0 14px ${w.accentColor}`,
                                    }}
                                />
                                <div className="text-left">
                                    <div
                                        style={{
                                            fontSize: 13,
                                            fontWeight: 800,
                                            letterSpacing: '0.16em',
                                            textTransform: 'uppercase',
                                            color: w.accentColor,
                                        }}
                                    >
                                        {displaySub}
                                    </div>
                                    <div
                                        style={{
                                            fontSize: 24,
                                            fontWeight: 900,
                                            color: '#ffffff',
                                            lineHeight: 1.15,
                                            textShadow: '0 2px 10px rgba(0,0,0,0.75)',
                                        }}
                                    >
                                        {displayTitle}
                                    </div>
                                </div>
                            </div>
                        );
                    }

                    if (w.kind === 'progress-timer') {
                        const pct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
                        return (
                            <div
                                key={w.id}
                                className="clip absolute flex flex-col gap-1.5"
                                style={{
                                    left: `${w.x}%`,
                                    top: `${w.y}%`,
                                    width: `${Math.round(460 * ws)}px`,
                                    maxWidth: '84%',
                                    transform: 'translate(-50%, -50%)',
                                }}
                            >
                                <div
                                    className="flex justify-between font-mono font-bold"
                                    style={{
                                        fontSize: Math.max(11, Math.round(15 * ws)),
                                        color: '#e2e8f0',
                                        textShadow: '0 2px 8px rgba(0,0,0,0.9)',
                                    }}
                                >
                                    <span>{formatClock(currentTime)}</span>
                                    {w.primaryText && (
                                        <span className="truncate max-w-[60%] text-white/90 font-sans">
                                            {w.primaryText}
                                        </span>
                                    )}
                                    <span>{formatClock(duration)}</span>
                                </div>
                                <div
                                    style={{
                                        width: '100%',
                                        height: Math.max(4, Math.round(7 * ws)),
                                        borderRadius: 999,
                                        background: 'rgba(255,255,255,0.18)',
                                        overflow: 'hidden',
                                    }}
                                >
                                    <div
                                        style={{
                                            width: `${pct.toFixed(2)}%`,
                                            height: '100%',
                                            borderRadius: 999,
                                            background: `linear-gradient(90deg, ${w.accentColor}, #ffffff)`,
                                            boxShadow: `0 0 14px ${w.accentColor}`,
                                        }}
                                    />
                                </div>
                            </div>
                        );
                    }

                    if (w.kind === 'social-badge') {
                        return (
                            <div
                                key={w.id}
                                className="clip absolute flex items-center gap-2.5 rounded-full border border-white/15 backdrop-blur-md"
                                style={{
                                    left: `${w.x}%`,
                                    top: `${w.y}%`,
                                    transform: `translate(-50%, -50%) scale(${ws.toFixed(3)})`,
                                    padding: '8px 16px',
                                    background: 'rgba(5, 8, 18, 0.68)',
                                }}
                            >
                                {w.imageUrl ? (
                                    <img
                                        src={w.imageUrl}
                                        alt=""
                                        style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }}
                                    />
                                ) : (
                                    <span
                                        style={{
                                            width: 10,
                                            height: 10,
                                            borderRadius: '50%',
                                            backgroundColor: w.accentColor,
                                            boxShadow: `0 0 10px ${w.accentColor}`,
                                        }}
                                    />
                                )}
                                <span
                                    style={{
                                        fontSize: 17,
                                        fontWeight: 800,
                                        color: '#f8fafc',
                                        letterSpacing: '0.03em',
                                    }}
                                >
                                    {w.primaryText || '@seu.canal'}
                                </span>
                            </div>
                        );
                    }

                    return null;
                })}

            {/* 2. CAPTION / LYRICS OVERLAY TRACK (`data-track-kind="captions"`) */}
            {karaoke.enabled && activePhrase && (
                <div
                    data-track-kind="captions"
                    className="absolute left-[7%] right-[7%] text-center overflow-visible"
                    style={{
                        top: `${karaoke.positionY}%`,
                        transform: `translateY(calc(-50% + ${phraseOffsetY.toFixed(1)}px))`,
                        opacity: phraseOpacity,
                    }}
                >
                    <div
                        className="inline-flex flex-wrap items-center justify-center overflow-visible"
                        style={{
                            gap: `${Math.max(6, Math.round(fontPx * 0.27))}px`,
                            padding:
                                karaoke.style === 'cinema-clean' || karaoke.bgOpacity <= 0.02
                                    ? '4px 8px'
                                    : `${Math.round(fontPx * 0.24)}px ${Math.round(fontPx * 0.56)}px`,
                            borderRadius: `${Math.round(fontPx * 0.42)}px`,
                            background:
                                karaoke.style === 'cinema-clean' || karaoke.bgOpacity <= 0.02
                                    ? 'transparent'
                                    : `rgba(6, 10, 20, ${karaoke.bgOpacity})`,
                            backdropFilter:
                                karaoke.style === 'glass-pill' && karaoke.bgOpacity > 0.04 ? 'blur(12px)' : undefined,
                            border:
                                karaoke.style === 'glass-pill' && karaoke.bgOpacity > 0.04
                                    ? '1px solid rgba(255,255,255,0.14)'
                                    : undefined,
                            fontSize: `${fontPx}px`,
                            fontWeight: 900,
                            lineHeight: 1.2,
                            letterSpacing: '-0.01em',
                        }}
                    >
                        {activePhrase.words.map((word) => {
                            const wDur = Math.max(0.05, word.end - word.start);
                            const progress =
                                adjTime <= word.start ? 0 : adjTime >= word.end ? 1 : (adjTime - word.start) / wDur;
                            const isCurrent = adjTime >= word.start && adjTime <= word.end + 0.04;
                            const isSung = adjTime > word.end + 0.04;

                            // Style 1: HyperFrames Kinetic Bounce Pop (`hf-pop`)
                            if (karaoke.style === 'hf-pop') {
                                const popScale = isCurrent
                                    ? 1 + 0.16 * Math.sin(Math.min(1, progress * 1.6) * Math.PI * 0.65)
                                    : 1;
                                return (
                                    <span
                                        key={word.id}
                                        style={{
                                            display: 'inline-block',
                                            padding: isCurrent ? '0.06em 0.26em' : '0.06em 0.08em',
                                            borderRadius: '0.28em',
                                            backgroundColor: isCurrent ? karaoke.primaryColor : 'transparent',
                                            color: isCurrent
                                                ? '#060913'
                                                : isSung
                                                ? karaoke.sungColor
                                                : karaoke.secondaryColor,
                                            transform: `scale(${popScale.toFixed(3)})`,
                                            boxShadow: isCurrent ? `0 0 26px ${karaoke.primaryColor}88` : 'none',
                                            textShadow: isCurrent
                                                ? 'none'
                                                : '0 3px 12px rgba(0,0,0,0.88), 0 1px 3px rgba(0,0,0,0.95)',
                                        }}
                                    >
                                        {word.text}
                                    </span>
                                );
                            }

                            // Style 2, 3, 4: Progressive Karaoke Left-to-Right Liquid Sweep (`neon-fill`, `glass-pill`, `cinema-clean`)
                            const liftY = isCurrent ? -Math.max(1.5, fontPx * 0.055) : 0;
                            const fillPct = isSung ? 100 : isCurrent ? progress * 100 : 0;
                            const activeFillColor = isSung ? karaoke.sungColor : karaoke.primaryColor;
                            const strokeShadow =
                                karaoke.style === 'cinema-clean'
                                    ? '0 3px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 8px 22px rgba(0,0,0,0.9)'
                                    : '0 2px 10px rgba(0,0,0,0.85)';

                            return (
                                <span
                                    key={word.id}
                                    style={{
                                        position: 'relative',
                                        display: 'inline-block',
                                        color: karaoke.secondaryColor,
                                        opacity: isSung || isCurrent ? 1 : 0.78,
                                        transform: `translateY(${liftY.toFixed(1)}px) scale(${isCurrent ? 1.05 : 1})`,
                                        textShadow: strokeShadow,
                                    }}
                                >
                                    {word.text}
                                    {fillPct > 0 && (
                                        <span
                                            aria-hidden="true"
                                            style={{
                                                position: 'absolute',
                                                left: 0,
                                                top: 0,
                                                width: `${fillPct.toFixed(1)}%`,
                                                overflow: 'hidden',
                                                whiteSpace: 'nowrap',
                                                color: activeFillColor,
                                                textShadow: isCurrent
                                                    ? `0 0 20px ${karaoke.primaryColor}aa, ${strokeShadow}`
                                                    : strokeShadow,
                                            }}
                                        >
                                            {word.text}
                                        </span>
                                    )}
                                </span>
                            );
                        })}
                    </div>

                    {/* Optional subtle next-line karaoke cue */}
                    {karaoke.showUpcomingPreview && nextPhrase && nextPhrase.start - adjTime < 2.8 && (
                        <div
                            style={{
                                marginTop: Math.max(4, Math.round(fontPx * 0.16)),
                                fontSize: `${Math.max(12, Math.round(fontPx * 0.46))}px`,
                                fontWeight: 700,
                                color: 'rgba(226, 232, 240, 0.58)',
                                textShadow: '0 2px 8px rgba(0,0,0,0.92)',
                            }}
                        >
                            {nextPhrase.text}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
