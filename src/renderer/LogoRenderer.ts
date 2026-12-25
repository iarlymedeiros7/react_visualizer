
import type { IRenderer, RenderContext, LogoConfig } from './types';
import type { AudioFrame } from '../engine/audio/AudioEngine';

export class LogoRenderer implements IRenderer {
    private image: HTMLImageElement | null = null;
    private reactiveRotation = 0;
    config: LogoConfig;

    constructor(config: LogoConfig) {
        this.config = config;
    }

    setImage(img: HTMLImageElement | null) {
        this.image = img;
    }

    setConfig(config: LogoConfig) {
        this.config = config;
    }

    getCurrentRadius(width: number, height: number, audioData: AudioFrame): number {
        // AudioFrame is 0-1. Normalized.
        const pulseAmount = Math.pow(audioData.bass, 2) * this.config.pulse * 0.3;
        const baseSize = Math.min(width, height) * 0.25 * this.config.size;
        const finalSize = baseSize * (1 + pulseAmount);
        const borderSize = (finalSize * 0.5) + (this.config.borderWidth || 0);

        // Return the outer boundary (including border)
        return borderSize;
    }

    draw(rc: RenderContext) {
        if (this.config.visible === false) return; // User requested to hide logo
        const { ctx, width, height, centerX, centerY, audioData } = rc;

        // Organic Spec: STABILITY vs REACTIVITY
        // User requested Pulse back ("A logo parou de pulsar").
        // We will re-enable the pulse but keep it smoothed/organic if possible, 
        // controlled by the 'pulse' config slider.

        // 1. Calculate Reactivity
        // AudioFrame is 0-1.
        const bassEnergy = audioData.bass;

        // 2. Pulse Calculation (Size)
        // If config.pulse is 0, it stays stable.
        // We use a smoothed curve (power) to avoid jitter.
        const pulseAmount = Math.pow(bassEnergy, 2) * this.config.pulse * 0.3;

        // 3. Organic Glow (Audio Driven + Breathing)
        // Mix time-breath with bass-hit
        const breath = Math.sin(rc.time * 2.0) * 0.5 + 0.5; // 0..1
        const organicGlowStr = (this.config.glow * 0.4) + (this.config.glow * 0.3 * breath) + (bassEnergy * this.config.glow * 0.5);

        const baseSize = Math.min(width, height) * 0.25 * this.config.size;
        const finalSize = baseSize * (1 + pulseAmount); // Pulse is back!

        ctx.save();
        ctx.translate(centerX, centerY);

        const band = this.config.reactiveRotationBand || 'mid';
        const bandEnergy = band === 'bass' ? audioData.bass : band === 'treble' ? audioData.treble : audioData.mid;
        if (this.config.reactiveRotationEnabled) {
            const maxDeg = this.config.reactiveRotationMaxDeg ?? 12;
            const speed = this.config.reactiveRotationSpeed ?? 2;
            const maxRad = (Math.PI / 180) * maxDeg;
            const targetRotation = Math.sin(rc.time * speed) * maxRad * Math.min(1, bandEnergy * 1.4);
            this.reactiveRotation += (targetRotation - this.reactiveRotation) * 0.2;
            ctx.rotate(this.reactiveRotation);
        } else {
            this.reactiveRotation *= 0.85;
        }

        // Draw Border / Glow (Energy Field)
        const borderSize = (finalSize * 0.5) + (this.config.borderWidth || 0);
        if (this.config.borderWidth > 0 || this.config.glow > 0) {
            ctx.beginPath();
            ctx.arc(0, 0, borderSize, 0, Math.PI * 2);

            if (this.config.glow > 0) {
                // Glow "Breathes" and never explodes.
                ctx.shadowBlur = organicGlowStr * 40;
                ctx.shadowColor = this.config.borderColor;
            }

            ctx.fillStyle = this.config.borderColor;
            ctx.fill();

            // Reset shadow
            ctx.shadowBlur = 0;
        }

        // Draw Image (Circular Mask)
        if (this.image) {
            // Organic Spec: Micro-saturation modulation
            // "Driver: beat_envelope... Modulations: micro_saturation"
            const saturation = 100 + (bassEnergy * 30); // 100% -> 130%
            const brightness = 100 + (bassEnergy * 10); // 100% -> 110%
            ctx.filter = `saturate(${saturation}%) brightness(${brightness}%)`;

            // Black backing behind image to prevent transparency issues
            ctx.beginPath();
            ctx.arc(0, 0, finalSize * 0.5, 0, Math.PI * 2);
            ctx.fillStyle = '#000';
            ctx.fill();

            // Clip
            ctx.beginPath();
            ctx.arc(0, 0, finalSize * 0.5, 0, Math.PI * 2);
            ctx.clip();

            // Draw Fit/Cover
            const imgW = this.image.width;
            const imgH = this.image.height;
            const aspect = imgW / imgH;

            let drawW = finalSize;
            let drawH = finalSize;

            if (this.config.objectFit === 'cover') {
                if (aspect > 1) drawW = drawH * aspect; else drawH = drawW / aspect;
            } else {
                if (aspect > 1) drawH = drawW / aspect; else drawW = drawH * aspect;
            }

            ctx.drawImage(this.image, -drawW / 2, -drawH / 2, drawW, drawH);
        } else {
            // Placeholder if no image
            ctx.beginPath();
            ctx.arc(0, 0, finalSize * 0.5, 0, Math.PI * 2);
            ctx.fillStyle = '#333';
            ctx.fill();
            ctx.fillStyle = '#aaa';
            ctx.font = '20px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText("LOGO", 0, 0);
        }

        ctx.restore();
    }
}
