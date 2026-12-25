
import type { IRenderer, RenderContext, CircularBarLayerConfig } from './types';

export class CircularBarVisualizer implements IRenderer {
    config: CircularBarLayerConfig;
    private barHeights: number[] = [];
    private barVelocities: number[] = [];
    private rotationOffset: number = 0; // Physics rotation state

    // Liquid Physics State
    private springs: { height: number; velocity: number; target: number }[] = [];

    constructor(config: CircularBarLayerConfig) {
        this.config = config;
    }

    private lerpColor(a: string, b: string, amount: number): string {
        const ah = parseInt(a.replace(/#/g, ''), 16),
            ar = ah >> 16, ag = ah >> 8 & 0xff, ab = ah & 0xff,
            bh = parseInt(b.replace(/#/g, ''), 16),
            br = bh >> 16, bg = bh >> 8 & 0xff, bb = bh & 0xff,
            rr = ar + amount * (br - ar),
            rg = ag + amount * (bg - ag),
            rb = ab + amount * (bb - ab);

        return '#' + ((1 << 24) + (rr << 16) + (rg << 8) + rb | 0).toString(16).slice(1);
    }

    private clamp(value: number, min: number, max: number): number {
        return Math.max(min, Math.min(max, value));
    }

    private getCompositeOperation(mode: CircularBarLayerConfig['blendMode']): GlobalCompositeOperation {
        if (mode === 'add') return 'lighter';
        if (mode === 'screen') return 'screen';
        if (mode === 'overlay') return 'overlay';
        return 'source-over';
    }

    private getGradientColors(): string[] {
        return this.config.gradientColors?.filter(Boolean) ?? [];
    }

    draw(rc: RenderContext) {
        if (!this.config.visible) return;

        const { ctx, centerX, centerY, audioData } = rc;
        const spectrum = audioData.spectrum;
        if (!spectrum || spectrum.length === 0) return;

        const style = this.config.barStyle || 'bars';

        ctx.save();
        ctx.globalAlpha = this.clamp(this.config.opacity ?? 1, 0, 1);
        ctx.globalCompositeOperation = this.getCompositeOperation(this.config.blendMode);
        ctx.translate(centerX, centerY);
        ctx.rotate(rc.time * (this.config.rotationSpeed || 0));

        const logoRadius = rc.minLayerRadius || 0;
        const configRadius = this.config.radius || 100;
        const radius = (this.config.lockAroundLogo !== false) ? Math.max(configRadius, logoRadius) : configRadius;

        if (style === 'liquid') {
            // --- LIQUID PHYSICS MODE ---
            const pointCount = Math.max(16, Math.floor(this.config.pointCount || 128));

            // Init Springs if count changes
            if (this.springs.length !== pointCount) {
                this.springs = Array.from({ length: pointCount }, () => ({ height: 0, velocity: 0, target: 0 }));
            }

            // 1. ROTATING SPECTRUM (Texture Movement)
            // Increment rotation offset to make frequencies travel around the ring
            this.rotationOffset = (this.rotationOffset + ((this.config.rotationSpeed || 0.2) * 0.5)) % pointCount;

            // Get Frequency Data mapped to point count
            const frequencies = rc.audioEngine.computeFrequencyData(
                spectrum,
                pointCount,
                this.config.frequencyStart ?? 0,
                this.config.frequencyEnd ?? 1
            );

            // 2. GLOBAL BREATHING (Bass Pulse)
            // Calculate average energy in the bass range (approx first 10% of spectrum)
            let bassEnergy = 0;
            const bassCount = Math.floor(spectrum.length * 0.1) || 1;
            for (let i = 0; i < bassCount; i++) bassEnergy += spectrum[i] || 0;
            bassEnergy = this.clamp((bassEnergy / bassCount) / 255, 0, 1);


            // Mirror if needed
            let audioInput = frequencies;
            if (this.config.mirror) {
                const mirrored = new Float32Array(pointCount);
                const half = Math.floor(pointCount / 2);
                for (let i = 0; i < half; i++) {
                    mirrored[i] = frequencies[i];
                    mirrored[pointCount - 1 - i] = frequencies[i];
                }
                if (pointCount % 2 === 1) {
                    mirrored[half] = frequencies[half];
                }
                audioInput = mirrored;
            }

            // Physics Parameters
            const tension = this.clamp(this.config.tension ?? 0.5, 0.01, 1);
            const friction = this.clamp(this.config.friction ?? 0.9, 0.5, 0.995);
            const elasticity = this.clamp(this.config.elasticity ?? 0.1, 0.01, 1);
            const maxHeight = Math.max(1, this.config.maxHeight || 120);
            const sensitivity = Math.max(0.05, this.config.sensitivity ?? 1.0);
            const impulseScale = maxHeight * sensitivity * 0.12;
            const velocityLimit = maxHeight * 0.8;
            const heightLimit = maxHeight * 1.25;
            const globalDrive = Math.max(0, (audioData.volume * 0.45) + (bassEnergy * 0.35));

            // Apply Audio Force (Impulse)
            for (let i = 0; i < pointCount; i++) {
                // Rotate mapped index
                const mappingIndex = Math.floor((i + this.rotationOffset) % pointCount);
                const rawAudio = audioInput[mappingIndex < 0 ? mappingIndex + pointCount : mappingIndex];

                // 3. PEAK EXAGGERATION (Rabbit Ears)
                // Use cubic function to suppress noise and exaggerate peaks
                const safeAudio = this.clamp(rawAudio, 0, 2);
                const spikyAudio = Math.pow(safeAudio, 2.2);

                // Audio pushes velocity outwards
                this.springs[i].velocity += spikyAudio * impulseScale;

                // Keep every segment alive: tiny global impulse with phase variation.
                const phase = (i / pointCount) * Math.PI * 2;
                const phaseWeight = 0.6 + (0.4 * Math.abs(Math.sin(phase + rc.time * 0.8)));
                this.springs[i].velocity += globalDrive * phaseWeight * maxHeight * 0.008;

                this.springs[i].velocity = this.clamp(this.springs[i].velocity, -velocityLimit, velocityLimit);
            }

            // Physics Steps (Multiple passes for stability)
            const passes = 2;
            for (let p = 0; p < passes; p++) {
                const heights = this.springs.map(s => s.height);

                for (let i = 0; i < pointCount; i++) {
                    const spring = this.springs[i];

                    // Neighbors (Cyclic)
                    const iPrev = (i - 1 + pointCount) % pointCount;
                    const iNext = (i + 1) % pointCount;

                    const hPrev = heights[iPrev];
                    const hNext = heights[iNext];

                    // Force 1: Tension (Laplacian smoothing)
                    const forceTension = (hPrev + hNext - 2 * spring.height) * tension;

                    // Force 2: Elasticity
                    const forceElasticity = -spring.height * elasticity;

                    // Apply Forces
                    spring.velocity += forceTension + forceElasticity;

                    // Force 3: Friction/Damping
                    spring.velocity *= friction;
                    spring.velocity = this.clamp(spring.velocity, -velocityLimit, velocityLimit);

                    // Update Position
                    spring.height += spring.velocity;
                    spring.height = this.clamp(spring.height, -maxHeight * 0.2, heightLimit);
                }
            }

            // --- DRAWING THE BLOB ---
            // Draw Outer Wave
            const margin = this.config.margin ?? 2;
            // 4. APPLY GLOBAL BREATHING TO BASE RADIUS
            // Base radius pulses with bass energy
            const breathingAmount = 20 * sensitivity; // 20px expansion at max volume
            const baseR = radius + Math.max(0, margin) + (bassEnergy * breathingAmount);

            // Spatial smoothing helps prevent spikes and "rabbit ears" artifacts.
            const smoothedHeights = new Float32Array(pointCount);
            for (let i = 0; i < pointCount; i++) {
                const prev = this.springs[(i - 1 + pointCount) % pointCount].height;
                const curr = this.springs[i].height;
                const next = this.springs[(i + 1) % pointCount].height;
                smoothedHeights[i] = (prev + curr * 2 + next) / 4;
            }

            const getPoint = (i: number) => {
                const angle = (i / pointCount) * Math.PI * 2 - Math.PI / 2;
                // Ensure r is at least baseR to avoid crossing logo
                const h = Math.max(0, smoothedHeights[i]);
                const r = baseR + h;
                return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
            };

            // Move to first point average to start smooth
            const p0 = getPoint(0);
            const pLast = getPoint(pointCount - 1);
            const midStart = { x: (pLast.x + p0.x) / 2, y: (pLast.y + p0.y) / 2 };

            ctx.beginPath();
            ctx.moveTo(midStart.x, midStart.y);

            for (let i = 0; i < pointCount; i++) {
                const nextI = (i + 1) % pointCount;
                const pCurr = getPoint(i);
                const pNext = getPoint(nextI);

                const midX = (pCurr.x + pNext.x) / 2;
                const midY = (pCurr.y + pNext.y) / 2;

                ctx.quadraticCurveTo(pCurr.x, pCurr.y, midX, midY);
            }

            // Inner Circle (Hole)
            ctx.arc(0, 0, radius, 0, Math.PI * 2, true);
            ctx.closePath();

            // Fill
            const gradientColors = this.getGradientColors();
            if (this.config.useGradient && gradientColors.length >= 2) {
                const gradient = ctx.createRadialGradient(0, 0, radius, 0, 0, radius + maxHeight);
                const denom = Math.max(gradientColors.length - 1, 1);
                gradientColors.forEach((c, i) => {
                    gradient.addColorStop(i / denom, c);
                });
                ctx.fillStyle = gradient;
            } else {
                ctx.fillStyle = this.config.color || '#fff';
            }

            if (this.config.glow > 0) {
                ctx.shadowBlur = this.config.glow * 10;
                ctx.shadowColor = (this.config.useGradient ? gradientColors[0] : this.config.color) || '#fff';
            }
            ctx.fill('evenodd');

        } else {
            // --- TRADITIONAL BARS MODE (Legacy & New Features) ---
            const count = this.config.barCount || 64;

            if (this.barHeights.length !== count) {
                this.barHeights = new Array(count).fill(0);
            }
            if (!this.barVelocities || this.barVelocities.length !== count) {
                this.barVelocities = new Array(count).fill(0);
            }

            const frequencies = rc.audioEngine.computeFrequencyData(
                spectrum,
                count,
                this.config.frequencyStart ?? 0,
                this.config.frequencyEnd ?? 1
            );

            let mappedData = frequencies;
            if (this.config.mirror) {
                const mirrored = new Float32Array(count);
                const half = Math.floor(count / 2);
                for (let i = 0; i < half; i++) {
                    const val = frequencies[i];
                    mirrored[i] = val;
                    mirrored[count - 1 - i] = val;
                }
                if (count % 2 === 1) {
                    mirrored[half] = frequencies[half];
                }
                mappedData = mirrored;
            }

            const angleStep = (Math.PI * 2) / count;
            const maxHeight = Math.max(1, this.config.maxHeight || 200);
            const minHeight = Math.max(0, this.config.minHeight || 2);

            // Physics / Smoothing for Bars
            for (let i = 0; i < count; i++) {
                const safeInput = this.clamp(mappedData[i], 0, 2);
                const target = safeInput * maxHeight;
                const current = this.barHeights[i];

                if (this.config.physics) {
                    const gravity = this.config.gravity || 2;
                    if (target > current) {
                        const riseSpeed = this.config.smoothUp ?? 0.5;
                        this.barHeights[i] += (target - current) * (1 - riseSpeed);
                        this.barVelocities[i] = 0;
                    } else {
                        this.barVelocities[i] += gravity;
                        this.barHeights[i] -= this.barVelocities[i];
                        if (this.barHeights[i] < target) {
                            this.barHeights[i] = target;
                            this.barVelocities[i] = 0;
                        }
                    }
                } else {
                    const smoothUp = this.config.smoothUp ?? (this.config.smoothing ?? 0.5);
                    const smoothDown = this.config.smoothDown ?? (this.config.smoothing ?? 0.5);
                    if (target > current) {
                        this.barHeights[i] += (target - current) * (1 - smoothUp);
                    } else {
                        this.barHeights[i] += (target - current) * (1 - smoothDown);
                    }
                }

                this.barHeights[i] = this.clamp(this.barHeights[i], 0, maxHeight * 1.5);
            }

            const gradientColors = this.getGradientColors();
            const colorForIndex = (i: number) => {
                if (this.config.useGradient) {
                    const colors = gradientColors.length >= 2
                        ? gradientColors
                        : ['#ff0000', '#ffff00', '#0000ff'];
                    const t = count <= 1 ? 0 : i / (count - 1);
                    if (colors.length === 2) {
                        return this.lerpColor(colors[0], colors[1], t);
                    }
                    const segment = 1 / (colors.length - 1);
                    const idx = Math.min(Math.floor(t / segment), colors.length - 2);
                    const segmentT = (t - (idx * segment)) / segment;
                    return this.lerpColor(colors[idx], colors[idx + 1], segmentT);
                }
                if (this.config.colorSecondary && i % 2 === 1) {
                    return this.config.colorSecondary;
                }
                return this.config.color || '#fff';
            };

            if (style === 'line') {
                ctx.beginPath();
                for (let i = 0; i < count; i++) {
                    const h = Math.max(minHeight, this.barHeights[i]);
                    const angle = i * angleStep - (Math.PI / 2);
                    const ringRadius = radius + h;
                    const x = Math.cos(angle) * ringRadius;
                    const y = Math.sin(angle) * ringRadius;
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.closePath();

                if (this.config.useGradient) {
                    const colors = gradientColors.length >= 2 ? gradientColors : ['#ff0000', '#0000ff'];
                    const gradient = ctx.createLinearGradient(-radius - maxHeight, 0, radius + maxHeight, 0);
                    const denom = Math.max(colors.length - 1, 1);
                    colors.forEach((c, idx) => {
                        gradient.addColorStop(idx / denom, c);
                    });
                    ctx.strokeStyle = gradient;
                } else {
                    ctx.strokeStyle = this.config.color || '#fff';
                }

                ctx.lineWidth = Math.max(1, this.config.barWidth || 2);
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';

                if (this.config.glow > 0) {
                    ctx.shadowBlur = this.config.glow * 10;
                    ctx.shadowColor = (this.config.useGradient ? gradientColors[0] : this.config.color) || '#fff';
                }

                ctx.stroke();
            } else {
                // Draw Bars
                for (let i = 0; i < count; i++) {
                    const h = Math.max(minHeight, this.barHeights[i]);
                    const angle = i * angleStep;

                    ctx.save();
                    ctx.rotate(angle);
                    ctx.translate(0, radius); // Start from updated radius
                    ctx.fillStyle = colorForIndex(i);

                    if (this.config.glow > 0) {
                        ctx.shadowBlur = this.config.glow * 10;
                        ctx.shadowColor = ctx.fillStyle as string;
                    }

                    const w = this.config.barWidth || 5;

                    if (style === 'sharp-bars') {
                        ctx.beginPath();
                        ctx.moveTo(-w / 2, 0);
                        ctx.lineTo(0, h);
                        ctx.lineTo(w / 2, 0);
                        ctx.fill();
                    } else if (style === 'round-bars') {
                        ctx.beginPath();
                        // @ts-ignore
                        if (ctx.roundRect) ctx.roundRect(-w / 2, 0, w, h, w / 2);
                        else ctx.fillRect(-w / 2, 0, w, h);
                        ctx.fill();
                    } else {
                        // Default bars
                        ctx.fillRect(-w / 2, 0, w, h);
                    }

                    ctx.restore();
                }
            }
        }

        ctx.restore();
    }
}
