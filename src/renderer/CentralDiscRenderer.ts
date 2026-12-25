
import type { IRenderer, RenderContext, DiscLayerConfig } from './types';

export class CentralDiscRenderer implements IRenderer {
    config: DiscLayerConfig;
    private image: HTMLImageElement | null = null;
    private lastImageUrl: string | undefined;

    constructor(config: DiscLayerConfig) {
        this.config = config;
    }

    draw(rc: RenderContext) {
        if (!this.config.visible) return;

        const { ctx, centerX, centerY, audioData, time } = rc;
        const {
            radius, imageUrl, scalePulse, rotationSpeed,
            color, borderWidth, borderColor, glow, blendMode
        } = this.config;

        // 1. Load Image if needed
        if (imageUrl && imageUrl !== this.lastImageUrl) {
            this.image = new Image();
            this.image.src = imageUrl;
            this.lastImageUrl = imageUrl;
        }

        ctx.save();
        ctx.translate(centerX, centerY);

        if (blendMode && blendMode !== 'normal') {
            ctx.globalCompositeOperation = blendMode as GlobalCompositeOperation;
        }

        // 2. Calculate Scale (Pulse)
        // Bass influence on scale
        // Smooth bass is 0..1
        const bass = audioData.bass;

        // Pulse: 1.0 + (bass * scalePulse * 0.2) 
        // Example: 1.0 -> 1.2 if max pulse
        const currentScale = 1.0 + (bass * scalePulse * 0.15); // Tuned for "subtle"

        ctx.scale(currentScale, currentScale);

        // Rotation?
        if (rotationSpeed !== 0) {
            ctx.rotate(time * rotationSpeed);
        }

        // 3. Draw Disc
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);

        // Glow
        if (glow > 0) {
            ctx.shadowBlur = glow * 30 * (0.8 + bass * 0.4);
            ctx.shadowColor = borderColor || color;
        }

        // Fill (Image or Color)
        if (this.image && this.image.complete) {
            ctx.save();
            ctx.clip(); // Clip to circle
            // Draw image centered
            // Cover mode logic
            const size = radius * 2;
            ctx.drawImage(this.image, -radius, -radius, size, size);
            ctx.restore();
        } else {
            ctx.fillStyle = color;
            ctx.fill();
        }

        // Border
        if (borderWidth > 0) {
            ctx.lineWidth = borderWidth;
            ctx.strokeStyle = borderColor;
            ctx.stroke();
        }

        // Inner Glow / Vignette (Optional "Badge" feel)
        // Draw a radial gradient overlay
        const grad = ctx.createRadialGradient(0, 0, radius * 0.8, 0, 0, radius);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(1, 'rgba(0,0,0,0.5)');
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.restore();
    }
}
