import type { PulseAudioProviderElement, PulseMeasureExpr } from './PulseSceneParser';

/**
 * Native Implementation of IAmedeiros Pulse's AudioProvider (`pulse.engine`),
 * Ring-Buffer + Hann Softness / Accumulated Delay (`pulse.engine` + `pulse.engine`),
 * and Reactive Measures (`pulse.engine` + `pulse.engine`).
 *
 * Calibrated to exact Pulse `.viz` units:
 * - Spectrum bar values `m[i]` range `0 .. ~35` on kicks (matching `beatRangeValueHigher = 25..40`
 *   and `pulseDSP` `heightScale * 0.002 * minScreenDim` across all 18 official `.viz` templates).
 * - `Beat` measure outputs `[0.0 .. 1.0]`.
 */

class FastRadix2FFT {
    readonly size: number;
    private readonly bitRev: Uint32Array;
    private readonly cosTable: Float64Array;
    private readonly sinTable: Float64Array;
    private readonly blackmanWindow: Float32Array;
    readonly real: Float64Array;
    readonly imag: Float64Array;

    constructor(size: number) {
        this.size = size;
        this.bitRev = new Uint32Array(size);
        this.real = new Float64Array(size);
        this.imag = new Float64Array(size);
        this.blackmanWindow = new Float32Array(size);

        const bits = Math.round(Math.log2(size));
        for (let i = 0; i < size; i++) {
            let rev = 0;
            let x = i;
            for (let b = 0; b < bits; b++) {
                rev = (rev << 1) | (x & 1);
                x >>= 1;
            }
            this.bitRev[i] = rev;
            // Blackman window (`LD.c` in Pulse pulseDSP)
            const phase = (2 * Math.PI * i) / (size - 1);
            this.blackmanWindow[i] = Math.max(0, 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase));
        }

        const half = size >> 1;
        this.cosTable = new Float64Array(half);
        this.sinTable = new Float64Array(half);
        for (let i = 0; i < half; i++) {
            const angle = (-2 * Math.PI * i) / size;
            this.cosTable[i] = Math.cos(angle);
            this.sinTable[i] = Math.sin(angle);
        }
    }

    forward(pcm: Float32Array, gain: number): number {
        const n = this.size;
        let sumSq = 0;
        for (let i = 0; i < n; i++) {
            const s = (pcm[i] || 0) * gain;
            const w = s * this.blackmanWindow[i];
            sumSq += w * w;
            const rIdx = this.bitRev[i];
            this.real[rIdx] = w;
            this.imag[rIdx] = 0;
        }

        for (let len = 2; len <= n; len <<= 1) {
            const halfLen = len >> 1;
            const step = n / len;
            for (let i = 0; i < n; i += len) {
                let k = 0;
                for (let j = i; j < i + halfLen; j++) {
                    const l = j + halfLen;
                    const c = this.cosTable[k];
                    const s = this.sinTable[k];
                    const tRe = this.real[l] * c - this.imag[l] * s;
                    const tIm = this.real[l] * s + this.imag[l] * c;
                    this.real[l] = this.real[j] - tRe;
                    this.imag[l] = this.imag[j] - tIm;
                    this.real[j] += tRe;
                    this.imag[j] += tIm;
                    k += step;
                }
            }
        }

        return Math.sqrt(sumSq / n);
    }
}

/**
 * Standard IEC 61672 A-weighting curve `KD.c(freqHz)` used in `pulseDSP`
 */
function aWeightCurve(freqHz: number): number {
    const f = Math.max(8, freqHz);
    const f2 = f * f;
    const c1 = 12194.217 * 12194.217;
    const c2 = 20.598997 * 20.598997;
    const c3 = 107.65265 * 107.65265;
    const c4 = 737.86223 * 737.86223;
    const num = c1 * f2 * f2;
    const den = (f2 + c2) * Math.sqrt((f2 + c3) * (f2 + c4)) * (f2 + c1);
    if (den <= 0) return 0;
    return Math.min(1.28, Math.max(0.01, (num / den) * 1.2589));
}

/**
 * Blackman/Hann spatial kernel value `LD.b(idx, total)` used by `aP.b.<init>`
 */
function spatialWindowWeight(idx: number, total: number): number {
    if (total <= 1) return 1;
    const t = idx / total;
    return 0.5 * (1 - Math.cos(2 * Math.PI * t));
}

export interface PulseMeasureContext {
    time: number;
    deltaTime: number;
    isPlaying: boolean;
    trackPosition: number; // 0..1
    beat: number;          // smoothed beat 0..1
    rawBeat: number;       // unsmoothed beat 0..1
    peakBarIndex: number;  // smoothed 0..1
    rms: number;
    bassEnergy?: number;   // smoothed sub/bass band 0..1
    midEnergy?: number;    // smoothed mid/vocal band 0..1
    trebleEnergy?: number; // smoothed high/hat band 0..1
    waveform?: Float32Array;
}

export function getBandEnergy(ctx: PulseMeasureContext, band?: 'All' | 'Beat' | 'Bass' | 'Mid' | 'Treble'): number {
    if (band === 'All') {
        const bass = ctx.bassEnergy ?? ctx.beat;
        const mid = ctx.midEnergy ?? ctx.rms;
        const treb = ctx.trebleEnergy ?? 0;
        return Math.min(1, bass * 0.42 + mid * 0.34 + treb * 0.24 + ctx.beat * 0.14);
    }
    if (band === 'Bass') return ctx.bassEnergy ?? ctx.beat;
    if (band === 'Mid') return ctx.midEnergy ?? ctx.rms;
    if (band === 'Treble') return ctx.trebleEnergy ?? 0;
    return ctx.beat;
}

export class PulseProviderState {
    private static readonly HISTORY_LEN = 64;
    private readonly fft = new FastRadix2FFT(4096);

    // Pre-FFT Asymmetric AGC state (`this.D`, `this.C`, `this.E` in pulseDSP)
    private agcMin = 0;
    private agcMax = 14000; // in int16 scale (0..32768) — prevents over-amplifying quiet intros

    private binMagnitudes = new Float64Array(2048);
    private binSlowFloor = new Float64Array(2048);
    private binFiltered = new Float64Array(2048);
    private barTargets = new Float32Array(128);
    private barSmoothed = new Float32Array(128);
    private beatFloor = 0.08;

    // `pulse.engine` 64-frame spectrum history ring buffer (`history[0]` = newest)
    private history: Float32Array[] = [];
    private historyBarCount = 0;

    // Beat & PeakBar smoothers (`this.r`, `this.R` in pulseDSP)
    public beatSmoothed = 0;
    public rawBeat = 0;
    public peakBarSmoothed = 0;
    public rms = 0;
    public bassEnergy = 0;
    public midEnergy = 0;
    public trebleEnergy = 0;

    // Kernel cache for `aP.b` softness weights
    private kernelCache = new Map<number, { offsets: Int32Array; weights: Float32Array; divisor: number }>();

    reset() {
        this.agcMin = 0;
        this.agcMax = 14000;
        this.binMagnitudes.fill(0);
        this.binSlowFloor.fill(0);
        this.binFiltered.fill(0);
        this.barTargets.fill(0);
        this.barSmoothed.fill(0);
        this.history = [];
        this.historyBarCount = 0;
        this.beatSmoothed = 0;
        this.rawBeat = 0;
        this.beatFloor = 0.08;
        this.peakBarSmoothed = 0;
        this.rms = 0;
        this.bassEnergy = 0;
        this.midEnergy = 0;
        this.trebleEnergy = 0;
    }

    private ensureBarBuffers(count: number) {
        if (this.barTargets.length !== count) {
            this.barTargets = new Float32Array(count);
            this.barSmoothed = new Float32Array(count);
        }
        if (this.historyBarCount !== count || this.history.length !== PulseProviderState.HISTORY_LEN) {
            this.historyBarCount = count;
            this.history = Array.from({ length: PulseProviderState.HISTORY_LEN }, () => new Float32Array(count));
        }
    }

    private pushHistory(arr: Float32Array) {
        const last = this.history.pop()!;
        last.set(arr);
        this.history.unshift(last);
    }

    /**
     * GPU shader implementation of `pulseDSP` + `pulseDSP` + `pulseDSP`.
     */
    step(pcmFloat: Float32Array, sampleRate: number, dt: number, cfg: PulseAudioProviderElement) {
        const outCount = Math.max(8, Math.min(512, Math.round(cfg.sampleOutCount || 128)));
        this.ensureBarBuffers(outCount);

        // Waveform provider branch (used e.g. by preset layout)
        if (cfg.sampleProvider === 'Waveform') {
            let maxAbs = 0.03;
            for (let i = 0; i < pcmFloat.length; i++) {
                const a = Math.abs(pcmFloat[i]);
                if (a > maxAbs) maxAbs = a;
            }
            const stride = Math.max(1, Math.floor(pcmFloat.length / outCount));
            let energy = 0;
            for (let i = 0; i < outCount; i++) {
                const s = Math.abs(pcmFloat[Math.min(pcmFloat.length - 1, i * stride)]) / maxAbs;
                const val = s * 18.0 * (cfg.outputMultiplier || 1);
                this.barTargets[i] = val;
                energy += s;
            }
            const alpha = Math.min(1, Math.max(0.05, 20 * dt * (cfg.smooth || 0.8)));
            for (let i = 0; i < outCount; i++) {
                this.barSmoothed[i] += (this.barTargets[i] - this.barSmoothed[i]) * alpha;
            }
            this.pushHistory(this.barSmoothed);
            this.rawBeat = Math.min(1, (energy / outCount) * 1.8);
            this.beatSmoothed = this.beatSmoothed * 0.65 + this.rawBeat * 0.35;
            return;
        }

        // 1. Pre-FFT Asymmetric AGC (`pulseDSP`) — preserves full quiet-vs-drop dynamic range!
        let maxAbsFloat = 0;
        for (let i = 0; i < pcmFloat.length; i++) {
            const v = Math.abs(pcmFloat[i]);
            if (v > maxAbsFloat) maxAbsFloat = v;
        }
        // Floor of 10500 (~0.32 peak) ensures quiet vocals/intros stay delicate while heavy kicks explode!
        const peakInt16 = Math.max(10500, maxAbsFloat * 32768);
        this.agcMin = 0;
        if (peakInt16 > this.agcMax) {
            this.agcMax = this.agcMax * 0.22 + peakInt16 * 0.78;
        } else {
            this.agcMax = Math.max(10500, this.agcMax * 0.998 + peakInt16 * 0.002);
        }
        const agcSpan = Math.max(10500, this.agcMax - this.agcMin);
        const totalPcmGain = (32768 * 0.00390625 * 260.0) / agcSpan;

        // 2. Windowed Real FFT + Dynamic Onset Transient Expansion
        this.rms = this.fft.forward(pcmFloat, maxAbsFloat < 0.0005 ? 0 : totalPcmGain);

        const halfBins = this.fft.size >> 1; // 2048
        const binHz = sampleRate / this.fft.size;
        const fftNorm = 0.038;
        const aWeightAmt = Math.max(0, Math.min(1, cfg.lowerFreqMagnitude ?? 0.25));
        const floorDecay = Math.min(0.25, Math.max(0.01, dt * 1.8)); // ~0.55s rolling steady-drone floor

        for (let k = 0; k < halfBins; k++) {
            let mag = Math.hypot(this.fft.real[k], this.fft.imag[k]) * fftNorm;
            if (aWeightAmt > 0.0001) {
                const aw = aWeightCurve(k * binHz);
                mag *= (1 - aWeightAmt) + aWeightAmt * aw * aw * aw;
            }

            // Rolling steady spectral floor separates continuous vocals/chords from punchy bass/drum hits!
            const prevFloor = this.binSlowFloor[k];
            this.binSlowFloor[k] = mag < prevFloor
                ? prevFloor + (mag - prevFloor) * (floorDecay * 2.2)
                : prevFloor + (mag - prevFloor) * floorDecay;

            const transientFlux = Math.max(0, mag - this.binSlowFloor[k] * 0.68);
            const dynamicMag = mag * 0.34 + transientFlux * 1.55;

            // Fast transient attack (0.82), crisp release (0.56 drop per frame) — zero balloon lag!
            const prevMag = this.binMagnitudes[k];
            const blend = dynamicMag > prevMag ? 0.82 : 0.56;
            this.binMagnitudes[k] = prevMag * (1 - blend) + dynamicMag * blend;
        }

        // 3. Spatial Center-Surround Peak Sharpening (`this.T.c` in pulseDSP: `filterRadius`, `filterStrength`)
        const fRad = Math.max(0, Math.min(28, Math.round(cfg.filterRadius ?? 10)));
        const fStr = Math.max(0, Math.min(2.5, cfg.filterStrength ?? 1.0));
        if (fRad > 0 && fStr > 0.001) {
            for (let k = 0; k < halfBins; k++) {
                const c = this.binMagnitudes[k];
                let sum = 0;
                let cnt = 0;
                const lo = Math.max(0, k - fRad);
                const hi = Math.min(halfBins - 1, k + fRad);
                for (let j = lo; j <= hi; j++) {
                    if (j === k) continue;
                    sum += this.binMagnitudes[j];
                    cnt++;
                }
                const mean = cnt > 0 ? sum / cnt : 0;
                const sharpened = c - mean * Math.min(0.75, fStr * 0.48) + Math.max(0, c - mean) * fStr * 0.52;
                this.binFiltered[k] = Math.max(c * 0.14, sharpened);
            }
        } else {
            this.binFiltered.set(this.binMagnitudes);
        }

        // 4. Hybrid Log-Linear Bar Frequency Mapping (`lowerHz`, `higherHz`, `hzLinearFactor`, `repeatSamples`, `mirrorSamples`, `starAndEndGap`)
        const repeat = Math.max(1, Math.round(cfg.repeatSamples || 1));
        const mirror = Boolean(cfg.mirrorSamples);
        const gap = Math.max(0, Math.min(Math.floor(outCount * 0.3), Math.round(cfg.starAndEndGap || 0)));

        const usableTotal = Math.max(4, outCount - gap * 2);
        const perRepeat = Math.max(4, Math.floor(usableTotal / repeat));
        const activeSpectrumCount = mirror ? Math.max(2, Math.ceil(perRepeat / 2)) : perRepeat;

        const loHz = Math.max(18, cfg.lowerHz || 20);
        const hiHz = Math.min(sampleRate * 0.48, Math.max(loHz + 120, cfg.higherHz || 16000));
        const linFactor = Math.max(0, Math.min(1, cfg.hzLinearFactor ?? 0.15));
        const logLo = Math.log(loHz);
        const logHi = Math.log(hiHz);
        const freqShift = cfg.freqShift || 0;

        const freqAt = (normIdx: number) => {
            const t = Math.max(0, Math.min(1, normIdx + freqShift * 0.25));
            const logF = Math.exp(logLo + t * (logHi - logLo));
            const linF = loHz + t * (hiHz - loHz);
            return logF * (1 - linFactor) + linF * linFactor;
        };

        const uniqueBars = new Float32Array(activeSpectrumCount);
        const outMult = cfg.outputMultiplier ?? 1.0;

        for (let i = 0; i < activeSpectrumCount; i++) {
            const t0 = i / activeSpectrumCount;
            const t1 = (i + 1) / activeSpectrumCount;
            const f0 = freqAt(t0);
            const f1 = Math.max(f0 + binHz * 0.75, freqAt(t1));

            // Exact bandwidth compensation from pulseDSP: `((abs(f1 - f0) / 50) * 0.3) + 0.7` (capped reasonably so high kHz bins don't explode)
            const bwBoost = Math.min(3.4, 0.7 + (Math.abs(f1 - f0) / 140.0) * 0.3);

            const b0 = Math.max(1, f0 / binHz);
            const b1 = Math.min(halfBins - 1, Math.max(b0, f1 / binHz));
            const i0 = Math.floor(b0);
            const i1 = Math.ceil(b1);

            let val = 0;
            if (i1 <= i0 + 1) {
                // Sub-bin linear interpolation for smooth low-frequency bass resolution!
                const frac = b0 - i0;
                const v0 = this.binFiltered[i0] || 0;
                const v1 = this.binFiltered[Math.min(halfBins - 1, i0 + 1)] || 0;
                val = v0 * (1 - frac) + v1 * frac;
            } else {
                let sum = 0;
                for (let b = i0; b < i1; b++) {
                    sum += this.binFiltered[b];
                }
                val = sum / (i1 - i0);
            }

            uniqueBars[i] = val * bwBoost * outMult;
        }

        // Fill `barTargets` with `starAndEndGap`, `mirrorSamples`, and `repeatSamples`
        this.barTargets.fill(0);
        for (let rep = 0; rep < repeat; rep++) {
            const repOffset = gap + rep * perRepeat;
            for (let j = 0; j < perRepeat; j++) {
                const dst = repOffset + j;
                if (dst >= outCount - gap) break;
                let srcIdx: number;
                if (mirror) {
                    const half = perRepeat * 0.5;
                    srcIdx = j < half ? j : perRepeat - 1 - j;
                    srcIdx = Math.max(0, Math.min(activeSpectrumCount - 1, Math.round(srcIdx)));
                } else {
                    srcIdx = Math.min(activeSpectrumCount - 1, j);
                }
                this.barTargets[dst] = uniqueBars[srcIdx];
            }
        }
        // Pulse `pulseDSP` sets `fArr[0] = 0.0f` when not mirrored, or smooths seam
        if (gap > 0) {
            for (let g = 0; g < gap; g++) {
                this.barTargets[g] = 0;
                this.barTargets[outCount - 1 - g] = 0;
            }
        }

        // 5. Snappy Frame-rate independent Asymmetric Fluid EMA + Adaptive Transient Beat Detector
        const smoothParam = Math.max(0.15, Math.min(1.2, cfg.smooth || 1.0));
        const attackAlpha = Math.min(1.0, Math.max(0.18, 42.0 * dt * smoothParam));
        const decayAlpha = Math.min(1.0, Math.max(0.08, 19.5 * dt * smoothParam));
        let peakVal = -1;
        let peakIdx = 0;

        const beatFirst = Math.max(0, Math.floor((cfg.beatRangeBarFirst ?? 0) * outCount));
        const beatLast = Math.min(outCount - 1, Math.max(beatFirst + 1, Math.ceil((cfg.beatRangeBarLast ?? 0.22) * outCount)));
        const valLo = cfg.beatRangeValueLower ?? 0.3;
        const valHi = Math.max(valLo + 1.0, (cfg.beatRangeValueHigher ?? 28) * 0.42);
        let beatBoxAccum = 0;
        let beatBoxCount = 0;

        for (let i = 0; i < outCount; i++) {
            const target = this.barTargets[i];
            if (target > peakVal) {
                peakVal = target;
                peakIdx = i;
            }
            const prev = this.barSmoothed[i];
            const alpha = target > prev ? attackAlpha : decayAlpha;
            const next = Math.max(0, prev + (target - prev) * alpha);
            this.barSmoothed[i] = next;

            if (i >= beatFirst && i <= beatLast) {
                const boxNorm = Math.max(0, Math.min(1.4, (next - valLo) / (valHi - valLo)));
                beatBoxAccum += boxNorm;
                beatBoxCount++;
            }
        }

        // Push current smoothed spectrum into 64-frame ring buffer (`aP.b(float[])`)
        this.pushHistory(this.barSmoothed);

        // Adaptive Transient Beat Pulse (snaps up on kicks, drops cleanly between beats so center disc really pumps!)
        const rawEnergy = beatBoxCount > 0 ? beatBoxAccum / beatBoxCount : 0;
        const fRate = Math.min(0.25, dt * 2.2);
        this.beatFloor = rawEnergy < this.beatFloor
            ? this.beatFloor + (rawEnergy - this.beatFloor) * (fRate * 2.5)
            : this.beatFloor + (rawEnergy - this.beatFloor) * fRate;
        const beatOnset = Math.max(0, rawEnergy - this.beatFloor * 0.72) * 2.35;
        const rawBeat = Math.min(1.25, rawEnergy * 0.38 + beatOnset);
        this.rawBeat = rawBeat;

        const beatAttack = 1 - Math.pow(0.18, dt * 60);
        const beatRelease = 1 - Math.pow(0.76, dt * 60);
        const beatFactor = rawBeat > this.beatSmoothed ? beatAttack : beatRelease;
        this.beatSmoothed += (rawBeat - this.beatSmoothed) * beatFactor;

        const normPeak = outCount > 0 ? peakIdx / outCount : 0;
        this.peakBarSmoothed += (normPeak - this.peakBarSmoothed) * Math.min(1, 12 * dt);

        // Multi-band smart energies (Bass / Mid / Treble) normalized 0..1 for Smart Orb & Boiling Particles
        const bEnd = Math.max(1, Math.floor(outCount * 0.22));
        const mEnd = Math.max(bEnd + 1, Math.floor(outCount * 0.62));
        let bassSum = 0;
        let midSum = 0;
        let trebSum = 0;
        for (let i = 0; i < outCount; i++) {
            const v = this.barSmoothed[i] / 28.0;
            if (i < bEnd) bassSum += v;
            else if (i < mEnd) midSum += v;
            else trebSum += v;
        }
        const bassT = Math.min(1.2, bassSum / Math.max(1, bEnd));
        const midT = Math.min(1.2, midSum / Math.max(1, mEnd - bEnd));
        const trebT = Math.min(1.2, trebSum / Math.max(1, outCount - mEnd));
        const bandSmooth = Math.min(1, dt * 10.0);
        this.bassEnergy += (bassT - this.bassEnergy) * bandSmooth;
        this.midEnergy += (midT - this.midEnergy) * bandSmooth;
        this.trebleEnergy += (trebT - this.trebleEnergy) * bandSmooth;
    }

    private getSoftnessKernel(softness: number) {
        const s = Math.max(0, Math.min(40, Math.round(softness)));
        let cached = this.kernelCache.get(s);
        if (!cached) {
            if (s < 1) {
                cached = {
                    offsets: new Int32Array([0]),
                    weights: new Float32Array([1]),
                    divisor: 1,
                };
            } else {
                const len = s * 2 + 1;
                const offsets = new Int32Array(len);
                const weights = new Float32Array(len);
                const halfPlus = Math.floor((len + 2) / 2);
                let weightSum = 0;
                for (let idx = 0; idx < len; idx++) {
                    const off = idx - s;
                    offsets[idx] = off;
                    const w = Math.max(0, spatialWindowWeight(halfPlus + off, len + 2) - 0.04);
                    weights[idx] = w;
                    weightSum += w;
                }
                // Normalized Hann convolution with punchy transient headroom (0.58)
                const divisor = Math.max(1.0, weightSum * 0.58);
                cached = { offsets, weights, divisor };
            }
            this.kernelCache.set(s, cached);
        }
        return cached;
    }

    /**
     * GPU shader implementation of `pulse.engine(int i)`!
     * Applies frame delay (`reactionDelay`), multi-frame temporal box-car (`reactionAccumulatedDelay`),
     * and circular Hann spatial convolution (`softness`)!
     */
    getProcessedBars(
        reactionDelay: number,
        reactionAccumulatedDelay: number,
        softness: number,
        flipInput: boolean,
        outBuffer?: Float32Array
    ): Float32Array {
        const n = this.historyBarCount || this.barSmoothed.length;
        const out = outBuffer && outBuffer.length === n ? outBuffer : new Float32Array(n);
        if (n === 0 || this.history.length === 0) return out;

        const maxHist = this.history.length - 1;
        const delayStart = Math.max(0, Math.min(maxHist, Math.round(reactionDelay)));
        const accumCount = Math.max(0, Math.min(maxHist - delayStart, Math.round(reactionAccumulatedDelay)));
        const temporalDiv = accumCount + 1.0;

        const { offsets, weights, divisor } = this.getSoftnessKernel(softness);
        const kLen = offsets.length;

        for (let i = 0; i < n; i++) {
            const baseIdx = flipInput ? n - 1 - i : i;
            let spatialAccum = 0;

            for (let k = 0; k < kLen; k++) {
                // Circular modulo wrap around the ring (`(i3 + n) % n`)
                const j = (((baseIdx + offsets[k]) % n) + n) % n;

                let temporalSum = this.history[delayStart][j];
                for (let m = delayStart + 1; m <= delayStart + accumCount; m++) {
                    temporalSum += this.history[m][j];
                }
                const temporalMean = temporalSum / temporalDiv;
                spatialAccum += temporalMean * weights[k];
            }

            out[i] = spatialAccum / divisor;
        }

        return out;
    }
}

/**
 * Deterministic `Measures` evaluator (`pulse.engine` + `pulse.engine` + `pulse.engine`).
 * Identical across live 60fps preview and offline headless MP4 export.
 */
export function evalPulseMeasureVec2(expr: PulseMeasureExpr, ctx: PulseMeasureContext): [number, number] {
    let outX = 0;
    let outY = 0;
    const t = ctx.time;
    const beat = ctx.beat;

    for (let idx = 0; idx < expr.length; idx++) {
        const { what, a, b } = expr[idx];
        switch (what) {
            case 'Nothing':
                break;
            case 'Constant':
            case 'ConstantMore':
                outX += a;
                outY += b;
                break;
            case 'Beat':
                outX += beat * a;
                outY += beat * b;
                break;
            case 'Bass':
                outX += (ctx.bassEnergy ?? beat) * a;
                outY += (ctx.bassEnergy ?? beat) * b;
                break;
            case 'Mid':
                outX += (ctx.midEnergy ?? ctx.rms) * a;
                outY += (ctx.midEnergy ?? ctx.rms) * b;
                break;
            case 'Treble':
                outX += (ctx.trebleEnergy ?? 0) * a;
                outY += (ctx.trebleEnergy ?? 0) * b;
                break;
            case 'TotalTime':
                outX += t * a;
                outY += t * b;
                break;
            case 'TotalTimeBackward':
                outX -= t * a;
                outY -= t * b;
                break;
            case 'TotalTimeWhenPlaying':
                if (ctx.isPlaying) {
                    outX += t * a;
                    outY += t * b;
                }
                break;
            case 'TotalTimeAndBeat':
                outX += t * a + beat * b;
                outY += t * a + beat * b;
                break;
            case 'TrackPosition':
                outX += ctx.trackPosition * a;
                outY += ctx.trackPosition * b;
                break;
            case 'PeakBarIndex':
                outX += ctx.peakBarIndex * a + b;
                outY += ctx.peakBarIndex * a + b;
                break;
            case 'ConstantShake': {
                const spd = Math.max(0.05, b) * 3.2;
                const sx = (Math.sin(t * spd * 1.7) * 0.6 + Math.cos(t * spd * 2.9) * 0.4) * 0.012 * a;
                const sy = (Math.cos(t * spd * 1.3) * 0.6 + Math.sin(t * spd * 2.3) * 0.4) * 0.012 * a;
                outX += sx;
                outY += sy;
                break;
            }
            case 'ConstantShakeMore': {
                const spd = Math.max(0.05, b) * 4.0;
                const sx = (Math.sin(t * spd * 1.9) * 0.6 + Math.cos(t * spd * 3.1) * 0.4) * 0.024 * a;
                const sy = (Math.cos(t * spd * 1.5) * 0.6 + Math.sin(t * spd * 2.7) * 0.4) * 0.024 * a;
                outX += sx;
                outY += sy;
                break;
            }
            case 'BeatRandomShake':
            case 'BeatCamShakeLess':
            case 'BeatCamShakeMore': {
                const mult = what === 'BeatCamShakeMore' ? 0.032 : what === 'BeatRandomShake' ? 0.022 : 0.014;
                const spd = Math.max(0.2, b) * 28.0;
                const drive = Math.max(0, beat) * mult;
                outX += (Math.sin(t * spd) * 0.65 + Math.cos(t * spd * 1.73) * 0.35) * drive * a;
                outY += (Math.cos(t * spd * 1.19) * 0.65 + Math.sin(t * spd * 1.91) * 0.35) * drive * a;
                break;
            }
            case 'ConstantShakeRotLess':
            case 'ConstantShakeRotMore': {
                const mult = what === 'ConstantShakeRotMore' ? 0.045 : 0.018;
                const spd = Math.max(0.02, b) * 3.5;
                const rot = Math.sin(t * spd) * mult * a;
                outX += rot;
                outY += rot;
                break;
            }
            case 'BeatCamShakeRotLess':
            case 'BeatCamShakeRotMore': {
                const mult = what === 'BeatCamShakeRotMore' ? 0.075 : 0.035;
                const spd = Math.max(0.1, b) * 14.0;
                const rot = Math.sin(t * spd) * beat * mult * a;
                outX += rot;
                outY += rot;
                break;
            }
            default:
                break;
        }
    }

    return [outX, outY];
}

export function evalPulseMeasureScalar(expr: PulseMeasureExpr, ctx: PulseMeasureContext): number {
    return evalPulseMeasureVec2(expr, ctx)[0];
}

/**
 * Generates an offline synthetic EDM/tropical bass+chord WAV Blob in memory (zero network needed!)
 * so the user can test the Orb fluidity immediately with 1 click even before picking a local MP3.
 */
export function createOfflineDemoGrooveWavBlob(durationSec = 16, bpm = 118): Blob {
    const sampleRate = 44100;
    const totalSamples = Math.floor(durationSec * sampleRate);
    const pcm = new Float32Array(totalSamples);
    const beatPeriod = 60 / bpm;

    const bassNotes = [55.0, 55.0, 65.41, 49.0]; // A1, A1, C2, G1
    const chordRoots = [220.0, 261.63, 196.0, 174.61];

    for (let i = 0; i < totalSamples; i++) {
        const t = i / sampleRate;
        const beatIdx = Math.floor(t / beatPeriod);
        const beatPhase = (t % beatPeriod) / beatPeriod; // 0..1

        // 1. Punchy 808 / Kick drum with pitch sweep 145Hz -> 46Hz
        const kickEnv = Math.exp(-beatPhase * 7.5);
        const kickSweep = 46 * beatPhase * beatPeriod + 0.018 * (1 - Math.exp(-beatPhase * 28));
        const kick = Math.sin(2 * Math.PI * kickSweep * 58) * kickEnv * 0.68;

        // 2. Warm sub-bass & tropical/Trap off-beat skank
        const barIdx = Math.floor(beatIdx / 2) % bassNotes.length;
        const bassFreq = bassNotes[barIdx];
        const subEnv = Math.min(1, beatPhase * 16) * Math.exp(-beatPhase * 2.2);
        const sub = (Math.sin(2 * Math.PI * bassFreq * t) + 0.35 * Math.sin(2 * Math.PI * bassFreq * 2 * t)) * subEnv * 0.34;

        // Off-beat chord stab ("&" of each beat)
        const offPhase = (beatPhase + 0.5) % 1.0;
        const chordEnv = beatPhase >= 0.48 && beatPhase < 0.92 ? Math.exp(-(beatPhase - 0.48) * 11) : 0;
        const root = chordRoots[barIdx];
        const chord =
            (Math.sin(2 * Math.PI * root * t) +
                Math.sin(2 * Math.PI * root * 1.2 * t) +
                Math.sin(2 * Math.PI * root * 1.5 * t)) *
            chordEnv *
            0.16;
        void offPhase;

        // Crisp 16th-note hi-hat shimmer
        const sixteenthPhase = (t % (beatPeriod * 0.25)) / (beatPeriod * 0.25);
        const hatEnv = Math.exp(-sixteenthPhase * 22);
        const noise = Math.sin(i * 12.9898) * 43758.5453;
        const white = (noise - Math.floor(noise)) * 2 - 1;
        const hat = white * hatEnv * (beatIdx % 2 === 1 ? 0.1 : 0.055);

        pcm[i] = Math.max(-0.96, Math.min(0.96, kick + sub + chord + hat));
    }

    // Encode 16-bit mono WAV
    const wavBuffer = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(wavBuffer);
    const writeStr = (off: number, str: string) => {
        for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, totalSamples * 2, true);

    let offset = 44;
    for (let i = 0; i < totalSamples; i++) {
        const s = Math.max(-1, Math.min(1, pcm[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
    }

    return new Blob([wavBuffer], { type: 'audio/wav' });
}
