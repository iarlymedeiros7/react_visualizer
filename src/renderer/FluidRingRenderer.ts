
import type { IRenderer, RenderContext, FluidLayerConfig } from './types';

export class FluidRingRenderer implements IRenderer {
    config: FluidLayerConfig;
    private noiseOffset = 0;
    private points: { angle: number; r: number }[] = [];

    constructor(config: FluidLayerConfig) {
        this.config = config;
    }

    draw(rc: RenderContext) {
        if (!this.config.visible) return;

        const { ctx, centerX, centerY, audioData, time } = rc;
        const {
            radius, pointCount, band, reactivity,
            color, colorEnd, strokeWidth, filled,
            rotationSpeed, noiseIntensity, noiseSpeed,
            blendMode, glow, glowColor
        } = this.config;

        // 1. Get Audio Energy for selected band
        let energy = 0;
        if (band === 'bass') energy = audioData.bass;
        else if (band === 'mid') energy = audioData.mid;
        else if (band === 'treble') energy = audioData.treble;

        // 2. Update Noise State
        this.noiseOffset += noiseSpeed * 0.01;

        // 3. Calculate Points
        // We want N points around the circle.
        // Radius = base + (energy * reactivity) + (noise * noiseIntensity)

        // Lazy init points array
        if (this.points.length !== pointCount) {
            this.points = new Array(pointCount).fill(0).map((_, i) => ({
                angle: (i / pointCount) * Math.PI * 2,
                r: radius
            }));
        }

        // Apply Rotation
        const currentRotation = time * rotationSpeed;

        const calculatedPoints: { x: number, y: number }[] = [];

        for (let i = 0; i < pointCount; i++) {
            const angle = this.points[i].angle + currentRotation;

            // Pseudo-noise (Sine stacking for performance instead of full Perlin)
            // Use spatial frequency (i) and temporal frequency (noiseOffset)
            const n1 = Math.sin(i * 0.5 + this.noiseOffset);
            const n2 = Math.cos(i * 1.5 - this.noiseOffset * 2);
            const noiseVal = (n1 + n2) * 0.5; // -1 to 1

            // Audio Influence 
            // We can make specific points react more? Or uniform expansion?
            // "Pulse" usually has uniform expansion + wobbly bits.
            // Let's multiply noise by energy to make it "excited"
            const dynamicNoise = noiseVal * (1 + energy * 2);

            const r = radius
                + (energy * reactivity * 100) // Pulse
                + (dynamicNoise * noiseIntensity); // Wobble

            const x = centerX + Math.cos(angle) * r;
            const y = centerY + Math.sin(angle) * r;

            calculatedPoints.push({ x, y });
        }

        // 4. Draw Shape (Smooth Curve)
        ctx.save();

        // Blend Mode
        if (blendMode && blendMode !== 'normal') {
            ctx.globalCompositeOperation = blendMode as GlobalCompositeOperation;
        } else {
            // Default for neon is usually 'screen' or 'lighter' for additive look
            ctx.globalCompositeOperation = 'screen';
        }

        ctx.globalAlpha = this.config.opacity;

        // Glow
        if (glow > 0) {
            ctx.shadowBlur = glow * 20 * (0.8 + energy * 0.4); // Breath with energy
            ctx.shadowColor = glowColor || color;
        }

        // Gradient
        let fillStyle: string | CanvasGradient = color;
        if (colorEnd) {
            // Create radial or conic gradient?
            // Conic looks cool for rotating rings
            // Linear for "top to bottom"
            // Let's try Radial for "Core to Edge" glow feel, or just use solid for now
            // Actually, user asked for "Neon Multi-Layer Outline".
            // Gradient along the stroke is tricky in pure Canvas 2D without segmentation.
            // We'll stick to solid color + Glow for now, or Linear Gradient.
            const grad = ctx.createLinearGradient(centerX - radius, centerY - radius, centerX + radius, centerY + radius);
            grad.addColorStop(0, color);
            grad.addColorStop(1, colorEnd);
            fillStyle = grad;
        }

        ctx.strokeStyle = fillStyle;
        ctx.fillStyle = fillStyle;
        ctx.lineWidth = strokeWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        ctx.beginPath();

        // Draw Catmull-Rom or Quadratic Spline
        // We need to close the loop smoothly.
        // calculatedPoints is a circular buffer.

        if (calculatedPoints.length > 2) {
            // Move to average of last and first (to close loop hiddenly? no, just loop logic)
            // Standard approach: To draw smooth closed loop, we draw curves between midpoints.

            const len = calculatedPoints.length;

            // Start at midpoint between last and 0
            const pLast = calculatedPoints[len - 1];
            const p0 = calculatedPoints[0];
            const startX = (pLast.x + p0.x) / 2;
            const startY = (pLast.y + p0.y) / 2;

            ctx.moveTo(startX, startY);

            for (let i = 0; i < len; i++) {
                const p1 = calculatedPoints[i];
                const p2 = calculatedPoints[(i + 1) % len];

                // End point of curve is midpoint between p1 and p2
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;

                // Control point is p1
                ctx.quadraticCurveTo(p1.x, p1.y, midX, midY);
            }
        }

        if (filled) {
            ctx.fill();
        } else {
            ctx.stroke();
        }

        ctx.restore();
    }
}
