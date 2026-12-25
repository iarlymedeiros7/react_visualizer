
import type { IRenderer, RenderContext, ParticleLayerConfig } from './types';

interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    life: number;
    maxLife: number;
    color: string;
    alpha: number;
    mode: 'free' | 'orbit';
    angle: number;
    radius: number;
    angularVelocity: number;
}

export class ParticleRenderer implements IRenderer {
    config: ParticleLayerConfig;
    private particles: Particle[] = [];

    constructor(config: ParticleLayerConfig) {
        this.config = config;
    }

    draw(rc: RenderContext) {
        if (!this.config.visible) return;

        const { ctx, width, height, centerX, centerY, audioData, time } = rc;
        const {
            speed, count,
            blendMode, opacity
        } = this.config;
        const mode: 'free' | 'orbit' = this.config.mode === 'orbit' ? 'orbit' : 'free';

        // 1. Spawn Logic
        // Normalize energy
        const beat = audioData.beat ?? 0;
        const energy = beat > 0.5 ? beat : audioData.volume * 2;

        // Spawn rate based on count and energy
        // If count is high, we want more particles alive.
        // We try to maintain 'count' particles alive *roughly*, or spawn burst?
        // "Quantity" usually implies max count or density.

        // Let's spawn if we are under limit
        if (this.particles.length < (count || 100)) {
            // Spawn chance
            if (Math.random() < 0.2 + (energy * 0.5)) {
                this.spawnParticle(width, height, centerX, centerY, energy, mode);
            }
        }

        // 2. Draw & Update
        if (blendMode && blendMode !== 'normal') {
            ctx.globalCompositeOperation = blendMode as GlobalCompositeOperation;
        } else {
            ctx.globalCompositeOperation = 'screen'; // Good default for particles
        }

        ctx.globalAlpha = opacity;

        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];

            p.life++;

            // Draw
            const lifePct = p.life / p.maxLife;
            if (lifePct >= 1 || p.x < -50 || p.x > width + 50 || p.y < -50 || p.y > height + 50) {
                this.particles.splice(i, 1);
                continue;
            }

            if (mode === 'orbit' || p.mode === 'orbit') {
                if (p.mode !== 'orbit') {
                    const dx = p.x - centerX;
                    const dy = p.y - centerY;
                    p.mode = 'orbit';
                    p.angle = Math.atan2(dy, dx);
                    p.radius = Math.max(1, Math.hypot(dx, dy));
                    p.angularVelocity = (this.config.orbitSpeed ?? 0.05) * ((this.config.orbitDirection || 'cw') === 'cw' ? 1 : -1);
                }

                const driftAmount = (this.config.drift || 0.5) * 2;
                const radialWave = Math.sin(time * 1.5 + i * 0.37) * driftAmount;
                const dynamicRadius = Math.max(1, p.radius + radialWave + (audioData.bass * 8));
                p.angle += p.angularVelocity * (1 + energy * 1.4);
                p.x = centerX + Math.cos(p.angle) * dynamicRadius;
                p.y = centerY + Math.sin(p.angle) * dynamicRadius;
            } else {
                // Free mode (legacy behavior)
                const timeFlow = time * 0.2;
                const seed = p.x * 0.01 + p.y * 0.01;
                const noise = Math.sin(timeFlow + seed);

                p.x += p.vx + (noise * 0.5);
                p.y += p.vy + (noise * 0.5);

                // Apply speed multiplier
                p.x += p.vx * (speed * energy);
                p.y += p.vy * (speed * energy);
            }

            const currentAlpha = p.alpha * (1 - lifePct);
            const currentSize = p.size * (1 - (lifePct * 0.5)); // Shrink slightly

            ctx.fillStyle = p.color;
            ctx.globalAlpha = currentAlpha * opacity;

            ctx.beginPath();
            ctx.arc(p.x, p.y, currentSize, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.globalCompositeOperation = 'source-over'; // Reset
        ctx.globalAlpha = 1.0;
    }

    private spawnParticle(w: number, h: number, centerX: number, centerY: number, energy: number, mode: 'free' | 'orbit') {
        if (mode === 'orbit') {
            const baseRadius = this.config.orbitRadius ?? 180;
            const spread = this.config.orbitSpread ?? 40;
            const angle = Math.random() * Math.PI * 2;
            const direction = (this.config.orbitDirection || 'cw') === 'cw' ? 1 : -1;
            const angularVelocity = (this.config.orbitSpeed ?? 0.05) * (0.5 + Math.random()) * direction;
            const radius = Math.max(1, baseRadius + ((Math.random() - 0.5) * spread * 2));
            this.particles.push({
                x: centerX + Math.cos(angle) * radius,
                y: centerY + Math.sin(angle) * radius,
                vx: 0,
                vy: 0,
                size: (this.config.size || 2) * (0.5 + Math.random()),
                life: 0,
                maxLife: 90 + Math.random() * 120,
                color: this.config.color,
                alpha: 0.45 + Math.random() * 0.45,
                mode: 'orbit',
                angle,
                radius,
                angularVelocity
            });
            return;
        }

        const angle = Math.random() * Math.PI * 2;
        const vel = (0.5 + Math.random()) * (this.config.speed + (energy * 2));

        this.particles.push({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: Math.cos(angle) * vel,
            vy: Math.sin(angle) * vel,
            size: (this.config.size || 2) * (0.5 + Math.random()),
            life: 0,
            maxLife: 60 + Math.random() * 60,
            color: this.config.color,
            alpha: 0.5 + Math.random() * 0.5,
            mode: 'free',
            angle: 0,
            radius: 0,
            angularVelocity: 0
        });
    }
}
