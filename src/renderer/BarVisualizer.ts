
import type { IRenderer, RenderContext, ComponentLayerConfig } from './types';

export class BarVisualizer implements IRenderer {
    config: ComponentLayerConfig;
    private barHeights: number[] = [];

    constructor(config: ComponentLayerConfig) {
        this.config = config;
    }

    draw(rc: RenderContext) {
        if (!this.config.visible) return;

        const { ctx, centerX, centerY, audioData, width } = rc;
        const spectrum = audioData.spectrum; // Uint8Array 0..255
        if (!spectrum) return;

        const count = this.config.barCount || 64;

        // Resize heights array if needed
        if (this.barHeights.length !== count) {
            this.barHeights = new Array(count).fill(0);
        }

        // 1. Process Spectrum to Bars
        // Use shared logarithmic mapping so all frequency layers behave consistently.
        const frequencies = rc.audioEngine.computeFrequencyData(spectrum, count, 0, 1);

        for (let i = 0; i < count; i++) {
            const normalized = Math.max(0, Math.min(2.5, frequencies[i] || 0));

            // Smoothing
            const smoothFactor = this.config.smoothing ?? 0.5;
            const target = normalized * (this.config.maxHeight || 200);

            // Attack / Decay
            if (target > this.barHeights[i]) {
                this.barHeights[i] += (target - this.barHeights[i]) * (1 - smoothFactor);
            } else {
                this.barHeights[i] += (target - this.barHeights[i]) * (1 - smoothFactor) * 0.5; // Slower decay
            }
        }

        // 2. Draw
        ctx.save();

        if (this.config.mode === 'circle') {
            ctx.translate(centerX, centerY);
            // Rotation
            ctx.rotate(rc.time * (this.config.rotationSpeed || 0));

            const radius = this.config.radius || 100;
            const angleStep = (Math.PI * 2) / count;

            for (let i = 0; i < count; i++) {
                const h = Math.max(this.config.minHeight || 2, this.barHeights[i]);
                const angle = i * angleStep;

                ctx.save();
                ctx.rotate(angle);
                ctx.translate(0, radius); // Move to edge of ring

                ctx.fillStyle = this.config.color || '#fff';
                if (this.config.colorSecondary && i % 2 === 1) {
                    ctx.fillStyle = this.config.colorSecondary;
                }

                // Glow
                if (this.config.glow > 0) {
                    ctx.shadowBlur = this.config.glow * 10;
                    ctx.shadowColor = ctx.fillStyle as string;
                }

                // Draw Bar radiating outwards
                const w = this.config.barWidth || 5;
                // Center the bar on the angle
                ctx.fillRect(-w / 2, 0, w, h);

                ctx.restore();
            }

        } else if (this.config.mode === 'line' || this.config.mode === 'mirror') {
            // Linear Layout
            // Position: Center + OffsetY
            const yPos = centerY + (this.config.offsetY || 0);

            // Width of entire visualizer
            const totalW = width * 0.8; // 80% width
            const startX = centerX - (totalW / 2);
            const w = (totalW / count) * 0.8; // gap
            const step = totalW / count;

            if (this.config.mode === 'mirror') {
                // Center-out mirror
                // We use half the bars for each side? Or duplicate entire set?
                // Usually duplicate: Left <--- Center ---> Right
                // 0 index at center.
                // Let's assume barHeights[0] is bass (center).

                const midX = centerX;

                for (let i = 0; i < count; i++) {
                    const h = Math.max(this.config.minHeight || 2, this.barHeights[i]);
                    const xOffset = i * (w + 2); // Tight packing

                    ctx.fillStyle = this.config.color || '#fff';
                    // Glow
                    if (this.config.glow > 0) {
                        ctx.shadowBlur = this.config.glow * 10;
                        ctx.shadowColor = ctx.fillStyle as string;
                    }

                    // Right
                    ctx.fillRect(midX + xOffset, yPos - h, w, h);
                    // Left
                    ctx.fillRect(midX - xOffset - w, yPos - h, w, h);
                }

            } else {
                // Standard Line (Left to Right)
                for (let i = 0; i < count; i++) {
                    const h = Math.max(this.config.minHeight || 2, this.barHeights[i]);
                    const x = startX + (i * step);

                    ctx.fillStyle = this.config.color || '#fff';
                    if (this.config.glow > 0) {
                        ctx.shadowBlur = this.config.glow * 10;
                        ctx.shadowColor = ctx.fillStyle as string;
                    }

                    // Bottom aligned usually? Or Center aligned?
                    // Let's align bottom to yPos
                    ctx.fillRect(x, yPos - h, w, h);
                }
            }
        }

        ctx.restore();
    }
}
