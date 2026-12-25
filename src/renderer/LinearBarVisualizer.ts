
import type { IRenderer, RenderContext, LinearBarLayerConfig } from './types';

export class LinearBarVisualizer implements IRenderer {
    config: LinearBarLayerConfig;
    private barHeights: number[] = [];
    private barVelocities: number[] = [];

    constructor(config: LinearBarLayerConfig) {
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

    draw(rc: RenderContext) {
        if (!this.config.visible) return;

        const { ctx, width, height, audioData } = rc;
        const spectrum = audioData.spectrum;
        if (!spectrum) return;

        const count = this.config.barCount || 64;

        if (this.barHeights.length !== count) {
            this.barHeights = new Array(count).fill(0);
        }

        // --- FREQUENCY MAP ---
        // Use AudioEngine's logarithmic mapping
        const frequencies = rc.audioEngine.computeFrequencyData(
            spectrum,
            count,
            this.config.frequencyStart ?? 0,
            this.config.frequencyEnd ?? 1
        );

        // Initialize velocities if needed
        if (!this.barVelocities || this.barVelocities.length !== count) {
            this.barVelocities = new Array(count).fill(0);
        }

        for (let i = 0; i < count; i++) {
            const target = frequencies[i] * (this.config.maxHeight || 200);
            const current = this.barHeights[i];

            if (this.config.physics) {
                // PHYSICS MODE (Gravity)
                const gravity = this.config.gravity || 2;

                if (target > current) {
                    // Impulse / Jump
                    // If the new target is higher, we jump to it (or smooth to it fast)
                    const riseSpeed = this.config.smoothUp ?? 0.5; // 0 = instant, 1 = slow
                    this.barHeights[i] += (target - current) * (1 - riseSpeed);
                    this.barVelocities[i] = 0; // Reset velocity on impact/rise
                } else {
                    // Falling
                    this.barVelocities[i] += gravity;
                    this.barHeights[i] -= this.barVelocities[i];

                    // Floor collision
                    if (this.barHeights[i] < target) {
                        this.barHeights[i] = target;
                        this.barVelocities[i] = 0;
                    }
                }
            } else {
                // STANDARD MODE (Attack / Decay)
                const smoothUp = this.config.smoothUp ?? (this.config.smoothing ?? 0.5);
                const smoothDown = this.config.smoothDown ?? (this.config.smoothing ?? 0.5);

                if (target > current) {
                    // Rising
                    this.barHeights[i] += (target - current) * (1 - smoothUp);
                } else {
                    // Falling
                    this.barHeights[i] += (target - current) * (1 - smoothDown);
                }
            }
        }

        // --- DRAWING ---
        ctx.save();

        const yPos = height / 2 + (this.config.offsetY || 0); // Center + Offset

        // WIDTH CALCULATION
        const gap = this.config.gap ?? 2;
        let barW = this.config.barWidth || 6;

        if (this.config.autoFit) {
            const availableWidth = width - ((count - 1) * gap);
            barW = Math.max(1, availableWidth / count);
        }

        const totalVisualizerWidth = count * (barW + gap) - gap;

        // ALIGNMENT
        let startX = 0;
        if (this.config.alignment === 'center') {
            startX = (width - totalVisualizerWidth) / 2;
        } else if (this.config.alignment === 'right') {
            startX = width - totalVisualizerWidth;
        }
        // else 'left' -> 0

        const style = this.config.barStyle || 'bars';

        // LINE MODE
        if (style === 'line') {
            ctx.beginPath();
            ctx.lineWidth = 2;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';

            if (this.config.useGradient && this.config.gradientColors) {
                const gradient = ctx.createLinearGradient(startX, 0, startX + totalVisualizerWidth, 0);
                this.config.gradientColors.forEach((c, i) => {
                    gradient.addColorStop(i / (this.config.gradientColors!.length - 1), c);
                });
                ctx.strokeStyle = gradient;
            } else {
                ctx.strokeStyle = this.config.color;
            }

            if (this.config.glow > 0) {
                ctx.shadowBlur = this.config.glow * 10;
                ctx.shadowColor = (this.config.useGradient ? this.config.gradientColors?.[0] : this.config.color) || '#fff';
            }

            const drawLinePath = (yFn: (h: number, yPos: number) => number) => {
                for (let i = 0; i < count; i++) {
                    const h = Math.max(this.config.minHeight || 2, this.barHeights[i]);
                    const x = startX + i * (barW + gap) + barW / 2;
                    const y = yFn(h, yPos);
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
            };

            const variant = this.config.variant || 'up';
            let baseY = height;
            if (this.config.offsetY) baseY += this.config.offsetY;

            if (variant === 'up') {
                drawLinePath((h, _) => baseY - h);
            } else if (variant === 'down') {
                drawLinePath((h, _) => (this.config.offsetY || 0) + h);
            } else if (variant === 'both') {
                // Draw top line
                ctx.beginPath();
                drawLinePath((h, yp) => yp - h);
                ctx.stroke();
                // Draw bottom line
                ctx.beginPath();
                drawLinePath((h, yp) => yp + h);
            }
            ctx.stroke();

        } else if (style === 'liquid') {
            // LIQUID / WALL MODE
            ctx.beginPath();
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            const variant = this.config.variant || 'up';
            let baseY = height;
            if (this.config.offsetY) baseY += this.config.offsetY;

            // Helper to get Y for a given index and height
            const getY = (h: number) => {
                if (variant === 'down') return (this.config.offsetY || 0) + h;
                if (variant === 'both') return yPos - h;
                return baseY - h;
            };

            // SMOOTHING PASS (Remove "Bico Pontudo")
            // Create a temporary array of smoothed points
            const smoothedHeights = new Float32Array(count);
            for (let i = 0; i < count; i++) {
                const prev = this.barHeights[Math.max(0, i - 1)];
                const curr = this.barHeights[i];
                const next = this.barHeights[Math.min(count - 1, i + 1)];
                // Weighted average: 25% prev, 50% curr, 25% next
                smoothedHeights[i] = (prev * 0.25) + (curr * 0.5) + (next * 0.25);
            }

            // Start from bottom-left
            if (variant === 'down') ctx.moveTo(startX, this.config.offsetY || 0);
            else ctx.moveTo(startX, baseY);

            // Draw curves using SMOOTHED heights
            for (let i = 0; i < count; i++) {
                const h = Math.max(this.config.minHeight || 2, smoothedHeights[i]);
                const x = startX + i * (barW + gap) + barW / 2;
                const y = getY(h);

                if (i === 0) ctx.lineTo(x, y);
                else {
                    const prevH = Math.max(this.config.minHeight || 2, smoothedHeights[i - 1]);
                    const prevX = startX + (i - 1) * (barW + gap) + barW / 2;
                    const prevY = getY(prevH);

                    const midX = (prevX + x) / 2;
                    const midY = (prevY + y) / 2;

                    ctx.quadraticCurveTo(prevX, prevY, midX, midY);

                    // Add a tiny line to the actual point? No, just curve to midpoint
                    if (i === count - 1) ctx.lineTo(x, y);
                }
            }

            // Close path
            const finalX = startX + (count - 1) * (barW + gap) + barW;
            if (variant === 'down') {
                ctx.lineTo(finalX, this.config.offsetY || 0);
            } else {
                ctx.lineTo(finalX, baseY);
            }

            ctx.closePath();

            // Fill
            if (this.config.useGradient && this.config.gradientColors) {
                const gradient = ctx.createLinearGradient(startX, 0, startX + totalVisualizerWidth, 0);
                this.config.gradientColors.forEach((c, i) => {
                    gradient.addColorStop(i / (this.config.gradientColors!.length - 1), c);
                });
                ctx.fillStyle = gradient;
            } else {
                ctx.fillStyle = this.config.color;
            }

            if (this.config.glow > 0) {
                ctx.shadowBlur = this.config.glow * 10;
                ctx.shadowColor = (this.config.useGradient ? this.config.gradientColors?.[0] : this.config.color) || '#fff';
            }

            ctx.fill();

        } else {
            // SHAPE MODES (BARS, SHARP, ROUND)
            for (let i = 0; i < count; i++) {
                const h = Math.max(this.config.minHeight || 2, this.barHeights[i]);
                const x = startX + i * (barW + gap);

                // COLOR
                if (this.config.useGradient) {
                    const colors = this.config.gradientColors && this.config.gradientColors.length >= 2
                        ? this.config.gradientColors
                        : ['#ff0000', '#ffff00', '#0000ff'];

                    const t = i / (count - 1);
                    let color = '#fff';

                    if (colors.length === 2) {
                        color = this.lerpColor(colors[0], colors[1], t);
                    } else {
                        const segment = 1 / (colors.length - 1);
                        const idx = Math.min(Math.floor(t / segment), colors.length - 2);
                        const segmentT = (t - (idx * segment)) / segment;
                        color = this.lerpColor(colors[idx], colors[idx + 1], segmentT);
                    }
                    ctx.fillStyle = color;
                } else {
                    ctx.fillStyle = this.config.color || '#fff';
                }

                if (this.config.glow > 0) {
                    ctx.shadowBlur = this.config.glow * 10;
                    ctx.shadowColor = ctx.fillStyle as string;
                }

                const variant = this.config.variant || 'up';
                let baseY = height;
                if (this.config.offsetY) baseY += this.config.offsetY;

                const drawShape = (bx: number, by: number, bw: number, bh: number) => {
                    if (style === 'sharp-bars') {
                        ctx.beginPath();
                        if (variant === 'down') {
                            ctx.moveTo(bx, by);
                            ctx.lineTo(bx + bw / 2, by + bh);
                            ctx.lineTo(bx + bw, by);
                        } else { // up or both-up
                            ctx.moveTo(bx, by + bh);
                            ctx.lineTo(bx + bw / 2, by);
                            ctx.lineTo(bx + bw, by + bh);
                        }
                        ctx.fill();
                    } else if (style === 'round-bars') {
                        ctx.beginPath();
                        // Use standard rect for small bars where radius would be weird?
                        // roundRect(x, y, w, h, radii)
                        try {
                            // @ts-ignore
                            if (ctx.roundRect) {
                                // @ts-ignore
                                ctx.roundRect(bx, by, bw, bh, bw / 2);
                                ctx.fill();
                            } else {
                                ctx.fillRect(bx, by, bw, bh);
                            }
                        } catch (e) {
                            ctx.fillRect(bx, by, bw, bh);
                        }
                    } else {
                        // Default 'bars'
                        ctx.fillRect(bx, by, bw, bh);
                    }
                };

                if (variant === 'up') {
                    drawShape(x, baseY - h, barW, h);
                } else if (variant === 'down') {
                    let topY = 0;
                    if (this.config.offsetY) topY += this.config.offsetY;
                    drawShape(x, topY, barW, h);
                } else if (variant === 'both') {
                    // Centered
                    // Upper
                    if (style === 'sharp-bars') {
                        ctx.beginPath();
                        ctx.moveTo(x, yPos);
                        ctx.lineTo(x + barW / 2, yPos - h);
                        ctx.lineTo(x + barW, yPos);
                        ctx.fill();
                    } else if (style === 'round-bars') {
                        // @ts-ignore
                        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, yPos - h, barW, h, barW / 2); ctx.fill(); }
                        else ctx.fillRect(x, yPos - h, barW, h);
                    } else {
                        ctx.fillRect(x, yPos - h, barW, h);
                    }

                    // Lower
                    if (style === 'sharp-bars') {
                        ctx.beginPath();
                        ctx.moveTo(x, yPos);
                        ctx.lineTo(x + barW / 2, yPos + h);
                        ctx.lineTo(x + barW, yPos);
                        ctx.fill();
                    } else if (style === 'round-bars') {
                        // @ts-ignore
                        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, yPos, barW, h, barW / 2); ctx.fill(); }
                        else ctx.fillRect(x, yPos, barW, h);
                    } else {
                        ctx.fillRect(x, yPos, barW, h);
                    }
                }
            }
        }

        ctx.restore();
    }
}
