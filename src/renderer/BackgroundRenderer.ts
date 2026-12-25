
import type { IRenderer, RenderContext, ImageLayerConfig } from './types';

export class BackgroundRenderer implements IRenderer {
    config: ImageLayerConfig;
    private media: HTMLImageElement | HTMLVideoElement | null = null;
    private lastImageUrl: string | undefined;

    constructor(config: ImageLayerConfig) {
        this.config = config;
    }

    setImage(media: HTMLImageElement | HTMLVideoElement | null) {
        this.media = media;
    }

    setConfig(config: ImageLayerConfig) {
        this.config = config;
    }

    draw(rc: RenderContext) {
        if (!this.config.visible) {
            return;
        }

        const { ctx, width, height, centerX, centerY, time } = rc;
        const { imageUrl, opacity, blur, vignette, scale, animationMode, amplitude, speed, pulseAmount } = this.config;

        // 2. Load Image if needed (if media wasn't set directly)
        if (imageUrl && imageUrl !== this.lastImageUrl) {
            if (imageUrl.endsWith('.mp4') || imageUrl.endsWith('.webm') || imageUrl.includes('video')) {
                const video = document.createElement('video');
                video.crossOrigin = 'anonymous';
                video.src = imageUrl;
                video.loop = true;
                video.muted = true;
                video.play().catch(() => {});
                this.media = video;
            } else {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.src = imageUrl;
                this.media = img;
            }
            this.lastImageUrl = imageUrl;
        }

        if (this.media) {
            const isVideo = this.media instanceof HTMLVideoElement;
            const mediaW = isVideo ? (this.media as HTMLVideoElement).videoWidth : (this.media as HTMLImageElement).width;
            const mediaH = isVideo ? (this.media as HTMLVideoElement).videoHeight : (this.media as HTMLImageElement).height;
            if (!mediaW || !mediaH) return;

            ctx.save();

            // Audio Response
            const bass = rc.audioData.bass;
            // const flow = Math.sin(time * (speed || 0.1));

            // Animation Logic
            let currentScale = scale;
            let translateX = 0;
            let translateY = 0;

            const amp = amplitude || 1.0;

            // Pulse (Bass)
            if (pulseAmount > 0) {
                currentScale += (bass * 0.08 * pulseAmount);
            }

            // Animation Modes
            if (animationMode === 'zoom') {
                currentScale += Math.sin(time * speed) * 0.05 * amp;
            } else if (animationMode === 'shake') {
                if (bass > 0.5) {
                    const shake = (bass - 0.5) * 20 * amp;
                    translateX = (Math.random() - 0.5) * shake;
                    translateY = (Math.random() - 0.5) * shake;
                }
            } else if (animationMode === 'pan') {
                // Simple pan? User didn't specify direction in new config, assuming horizontal flow or reuse 'drift'
                translateX = Math.sin(time * speed) * 50 * amp;
            }

            // Apply Filters
            // Brightness reacts to bass?
            const brightness = 50 + (bass * 20 * opacity);
            ctx.filter = `brightness(${brightness}%) blur(${blur}px)`;
            ctx.globalAlpha = opacity;

            // Calculate Aspect Ratio Cover
            const mediaAspect = mediaW / mediaH;
            const canvasAspect = width / height;
            let drawW = width * currentScale;
            let drawH = height * currentScale;

            if (mediaAspect > canvasAspect) {
                drawW = drawH * mediaAspect;
            } else {
                drawH = drawW / mediaAspect;
            }

            ctx.translate(centerX + translateX, centerY + translateY);
            ctx.drawImage(this.media, -drawW / 2, -drawH / 2, drawW, drawH);

            // Vignette
            if (vignette > 0) {
                // Reset transform for fixed overlay
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                const grad = ctx.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, height * 0.8);
                grad.addColorStop(0, 'transparent');
                grad.addColorStop(1, `rgba(0,0,0,${vignette})`);
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, width, height);
            }

            ctx.restore();
        }
    }
}

