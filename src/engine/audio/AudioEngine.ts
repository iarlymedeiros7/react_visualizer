import { DEFAULT_AUDIO_DSP, type AudioDspConfig } from '../../renderer/types';

export interface AudioMeasures {
    beat: number;           // Continuous smoothed beat energy (0..1.5)
    beatTransient: number;  // Sharp transient impulse (0..1)
    peakBarIndex: number;   // Normalized dominant frequency index (0..1)
    camShakeX: number;      // Deterministic pseudo-random camera shake X (-1..1)
    camShakeY: number;      // Deterministic pseudo-random camera shake Y (-1..1)
    camShakeRot: number;    // Deterministic rotational shake (-1..1)
}

export interface AudioFrame {
    time: number;
    deltaTime: number;
    sampleRate?: number;

    // 2048-bin processed spectrum (0..255 byte scale for backward compat) + float spectrum (0..2.5)
    spectrum: Uint8Array;
    floatSpectrum: Float32Array;
    waveform: Float32Array;

    // Band Energy (0.0 to 1.0+, smoothed)
    bass: number;
    mid: number;
    treble: number;

    // Features & Reactive Measures
    volume: number;
    beat: number;
    measures: AudioMeasures;
}

/**
 * In-place iterative Cooley-Tukey Radix-2 FFT implementation.
 * Deterministic across browsers, live WebAudio, and offline Puppeteer/FFmpeg export.
 */
class Radix2FFT {
    readonly size: number;
    private readonly bitRev: Uint32Array;
    private readonly cosTable: Float64Array;
    private readonly sinTable: Float64Array;
    private readonly window: Float32Array;
    readonly real: Float64Array;
    readonly imag: Float64Array;

    constructor(size: number) {
        if ((size & (size - 1)) !== 0) {
            throw new Error(`FFT size must be power of 2, got ${size}`);
        }
        this.size = size;
        this.bitRev = new Uint32Array(size);
        this.real = new Float64Array(size);
        this.imag = new Float64Array(size);
        this.window = new Float32Array(size);

        const bits = Math.round(Math.log2(size));
        for (let i = 0; i < size; i++) {
            let rev = 0;
            let x = i;
            for (let b = 0; b < bits; b++) {
                rev = (rev << 1) | (x & 1);
                x >>= 1;
            }
            this.bitRev[i] = rev;
            // Blackman-Harris 4-term window for low spectral leakage
            const phase = (2 * Math.PI * i) / (size - 1);
            this.window[i] =
                0.35875 -
                0.48829 * Math.cos(phase) +
                0.14128 * Math.cos(2 * phase) -
                0.01168 * Math.cos(3 * phase);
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

    forwardReal(pcm: Float32Array, gain: number): number {
        const n = this.size;
        let sumSq = 0;
        for (let i = 0; i < n; i++) {
            const sample = (pcm[i] || 0) * gain;
            sumSq += sample * sample;
            const j = this.bitRev[i];
            this.real[j] = sample * this.window[i];
            this.imag[j] = 0;
        }

        for (let len = 2; len <= n; len <<= 1) {
            const halfLen = len >> 1;
            const tableStep = n / len;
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
                    k += tableStep;
                }
            }
        }

        return Math.sqrt(sumSq / n);
    }
}

/**
 * Standard IEC 61672 A-weighting relative curve normalized around 1 kHz (0..1.25).
 */
function computeAWeightGain(freqHz: number): number {
    const f = Math.max(10, freqHz);
    const f2 = f * f;
    const c1 = 12194.217 * 12194.217;
    const c2 = 20.598997 * 20.598997;
    const c3 = 107.65265 * 107.65265;
    const c4 = 737.86223 * 737.86223;
    const num = c1 * f2 * f2;
    const den = (f2 + c2) * Math.sqrt((f2 + c3) * (f2 + c4)) * (f2 + c1);
    if (den <= 0) return 0;
    // 1.2589 normalizes 1000 Hz to ~1.0
    return Math.min(1.3, Math.max(0.02, (num / den) * 1.2589));
}

export class AudioEngine {
    private ctx: AudioContext | null = null;
    private analyser: AnalyserNode | null = null;
    private connectedElements = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

    private readonly FFT_SIZE = 4096;
    private readonly BIN_COUNT = 2048;
    private readonly fft = new Radix2FFT(4096);

    private dspConfig: AudioDspConfig = { ...DEFAULT_AUDIO_DSP };

    // Reusable PCM & Spectral Buffers
    private pcmWindow = new Float32Array(this.FFT_SIZE);
    private rawMagnitudes = new Float32Array(this.BIN_COUNT);
    private spatialFiltered = new Float32Array(this.BIN_COUNT);
    private smoothedBins = new Float32Array(this.BIN_COUNT);
    private byteSpectrum = new Uint8Array(this.BIN_COUNT);

    // Asymmetric AGC state (pre-FFT dynamic range stabilizer)
    private envMin = -0.15;
    private envMax = 0.15;

    // Frame-rate independent envelope followers
    private bassSmooth = 0;
    private midSmooth = 0;
    private trebleSmooth = 0;
    private volumeSmooth = 0;
    private beatSmoothState = 0;
    private beatCutoff = 0.22;
    private peakBarSmooth = 0.15;
    private clockTime = 0;
    private lastPerfTime = 0;
    private currentSampleRate = 44100;

    // Live Sample-Accurate Direct PCM Playback (100% immune to Chromium AudioContext suspension after file dialogs!)
    private liveMonoPcm: Float32Array | null = null;
    private liveSampleRate = 44100;
    private liveMediaEl: HTMLMediaElement | null = null;

    // Offline Export Pre-decoded Mono PCM cache
    private offlineMonoPcm: Float32Array | null = null;
    private offlineSampleRate = 44100;
    private offlineLastFrameIndex = -1;

    // Delayed audio history (for multi-layer echo)
    private history: AudioFrame[] = [];
    private readonly MAX_HISTORY = 180; // 3s @ 60fps

    setDspConfig(partial: Partial<AudioDspConfig>) {
        this.dspConfig = { ...this.dspConfig, ...partial };
    }

    getDspConfig(): AudioDspConfig {
        return this.dspConfig;
    }

    resetState() {
        this.rawMagnitudes.fill(0);
        this.spatialFiltered.fill(0);
        this.smoothedBins.fill(0);
        this.byteSpectrum.fill(0);
        this.envMin = -0.15;
        this.envMax = 0.15;
        this.bassSmooth = 0;
        this.midSmooth = 0;
        this.trebleSmooth = 0;
        this.volumeSmooth = 0;
        this.beatSmoothState = 0;
        this.beatCutoff = 0.22;
        this.peakBarSmooth = 0.15;
        this.clockTime = 0;
        this.lastPerfTime = 0;
        this.offlineLastFrameIndex = -1;
        this.history = [];
    }

    init(element: HTMLMediaElement) {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
            this.analyser = this.ctx.createAnalyser();
            this.analyser.fftSize = this.FFT_SIZE;
            this.analyser.smoothingTimeConstant = 0; // We perform deterministic delta-time DSP ourselves!
            this.analyser.connect(this.ctx.destination);
            this.currentSampleRate = this.ctx.sampleRate || 44100;
        }

        this.resume();

        if (!this.analyser || !this.ctx) return;

        let source = this.connectedElements.get(element);
        if (!source) {
            try {
                source = this.ctx.createMediaElementSource(element);
                this.connectedElements.set(element, source);
                source.connect(this.analyser);
            } catch (e) {
                console.warn('AudioEngine: Element source bind warning:', e);
            }
        }
    }

    resume() {
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
    }

    getAudioData(): AudioFrame {
        return this.computeFrame();
    }

    bindLiveMediaElement(element: HTMLMediaElement | null) {
        this.liveMediaEl = element;
    }

    async loadLiveAudioFile(file: File): Promise<void> {
        // Skip full pre-decode only for massive >120MB video files; fallback to AnalyserNode for those
        if (file.size > 120 * 1024 * 1024) {
            this.liveMonoPcm = null;
            return;
        }
        try {
            const ab = await file.arrayBuffer();
            const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
            const decoderCtx = OfflineCtx
                ? new OfflineCtx(1, 1, 44100)
                : new (window.AudioContext || (window as any).webkitAudioContext)();
            const decoded = await decoderCtx.decodeAudioData(ab);

            const length = decoded.length;
            const channels = decoded.numberOfChannels;
            const mono = new Float32Array(length);
            if (channels === 1) {
                mono.set(decoded.getChannelData(0));
            } else if (channels >= 2) {
                const left = decoded.getChannelData(0);
                const right = decoded.getChannelData(1);
                for (let i = 0; i < length; i++) {
                    mono[i] = (left[i] + right[i]) * 0.5;
                }
            }
            this.liveMonoPcm = mono;
            this.liveSampleRate = decoded.sampleRate || 44100;
            this.currentSampleRate = this.liveSampleRate;
            if ('close' in decoderCtx && typeof (decoderCtx as any).close === 'function') {
                (decoderCtx as any).close().catch(() => {});
            }
        } catch (err) {
            console.warn('AudioEngine: Direct PCM decode fallback to AnalyserNode:', err);
            this.liveMonoPcm = null;
        }
    }

    /**
     * Real-time preview step: reads exact sample-accurate Float32 PCM at `liveMediaEl.currentTime`
     * (never blocked by suspended AudioContext!) or falls back to WebAudio AnalyserNode.
     */
    computeFrame(explicitDeltaTime?: number): AudioFrame {
        const now = performance.now() * 0.001;
        let dt = explicitDeltaTime ?? (this.lastPerfTime > 0 ? now - this.lastPerfTime : 1 / 60);
        this.lastPerfTime = now;
        dt = Math.max(1 / 240, Math.min(0.1, dt));
        this.clockTime += dt;

        // Path A: Sample-accurate direct PCM synchronized to HTMLMediaElement.currentTime!
        if (this.liveMonoPcm && this.liveMediaEl) {
            this.pcmWindow.fill(0);
            if (!this.liveMediaEl.paused) {
                const t = this.liveMediaEl.currentTime || 0;
                const centerSample = Math.floor(t * this.liveSampleRate);
                const startSample = centerSample - (this.FFT_SIZE >> 1);
                const total = this.liveMonoPcm.length;
                for (let i = 0; i < this.FFT_SIZE; i++) {
                    const idx = startSample + i;
                    if (idx >= 0 && idx < total) {
                        this.pcmWindow[i] = this.liveMonoPcm[idx];
                    }
                }
            }
            return this.processPcmWindow(this.pcmWindow, this.liveSampleRate, this.clockTime, dt);
        }

        // Path B: Fallback WebAudio AnalyserNode (e.g. >120MB video files)
        if (!this.analyser || !this.ctx) {
            return this.createEmptyFrame();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }

        this.analyser.getFloatTimeDomainData(this.pcmWindow);
        this.currentSampleRate = this.ctx.sampleRate || 44100;

        return this.processPcmWindow(this.pcmWindow, this.currentSampleRate, this.clockTime, dt);
    }

    /**
     * Pre-mixes an AudioBuffer to mono Float32 PCM once before headless export begins.
     * Guarantees O(1) slice lookup per frame with zero OfflineAudioContext overhead.
     */
    prepareOfflineBuffer(buffer: AudioBuffer) {
        const length = buffer.length;
        const channels = buffer.numberOfChannels;
        const mono = new Float32Array(length);

        if (channels === 1) {
            mono.set(buffer.getChannelData(0));
        } else if (channels >= 2) {
            const left = buffer.getChannelData(0);
            const right = buffer.getChannelData(1);
            for (let i = 0; i < length; i++) {
                mono[i] = (left[i] + right[i]) * 0.5;
            }
        }

        this.offlineMonoPcm = mono;
        this.offlineSampleRate = buffer.sampleRate || 44100;
        this.currentSampleRate = this.offlineSampleRate;
        this.resetState();
    }

    /**
     * Deterministic synchronous frame step for video export (inspired by Pulse pulseDSP !isRealtime).
     * Advances stateful AGC, EMA smoothing, beat detector, and delay history sequentially at exact 1/fps steps.
     */
    stepOfflineFrame(timeSeconds: number, fps: number = 60): AudioFrame {
        if (!this.offlineMonoPcm) {
            return this.createEmptyFrame();
        }

        const safeFps = Math.max(1, fps);
        const dt = 1 / safeFps;
        const targetFrameIdx = Math.max(0, Math.round(timeSeconds * safeFps));

        // If caller jumped forward by multiple frames (or seeked), warm up intermediate frames
        // so smoothing, AGC, and delay history match continuous playback 100%.
        if (this.offlineLastFrameIndex < 0) {
            const warmupStart = Math.max(0, targetFrameIdx - Math.min(targetFrameIdx, Math.ceil(safeFps * 0.5)));
            for (let f = warmupStart; f < targetFrameIdx; f++) {
                this.extractOfflineWindow(f / safeFps);
                this.processPcmWindow(this.pcmWindow, this.offlineSampleRate, f / safeFps, dt);
            }
        } else if (targetFrameIdx > this.offlineLastFrameIndex + 1 && targetFrameIdx - this.offlineLastFrameIndex <= 12) {
            for (let f = this.offlineLastFrameIndex + 1; f < targetFrameIdx; f++) {
                this.extractOfflineWindow(f / safeFps);
                this.processPcmWindow(this.pcmWindow, this.offlineSampleRate, f / safeFps, dt);
            }
        }

        this.offlineLastFrameIndex = targetFrameIdx;
        this.extractOfflineWindow(timeSeconds);
        return this.processPcmWindow(this.pcmWindow, this.offlineSampleRate, timeSeconds, dt);
    }

    /**
     * Backward-compatible async wrapper used by legacy callers.
     */
    async analyzeOffline(buffer: AudioBuffer, time: number, fps: number = 60): Promise<AudioFrame> {
        if (!this.offlineMonoPcm || this.offlineMonoPcm.length !== buffer.length) {
            this.prepareOfflineBuffer(buffer);
        }
        return this.stepOfflineFrame(time, fps);
    }

    private extractOfflineWindow(centerTimeSec: number) {
        this.pcmWindow.fill(0);
        if (!this.offlineMonoPcm) return;

        const centerSample = Math.floor(centerTimeSec * this.offlineSampleRate);
        const startSample = centerSample - (this.FFT_SIZE >> 1);
        const total = this.offlineMonoPcm.length;

        for (let i = 0; i < this.FFT_SIZE; i++) {
            const idx = startSample + i;
            if (idx >= 0 && idx < total) {
                this.pcmWindow[i] = this.offlineMonoPcm[idx];
            }
        }
    }

    /**
     * Core Pulse-inspired DSP Pipeline:
     * 1. Asymmetric Peak-Envelope AGC
     * 2. Windowed Radix-2 FFT
     * 3. Center-Surround Spatial Peak Sharpening + Cubic A-Weighting
     * 4. Frame-rate independent Temporal EMA (20 * dt * smooth)
     * 5. Band Energies & Deterministic Reactive Measures (Beat, Camera Shake, PeakBar)
     */
    private processPcmWindow(pcm: Float32Array, sampleRate: number, time: number, deltaTime: number): AudioFrame {
        const cfg = this.dspConfig;

        // 1. Measure min/max envelope for Asymmetric AGC
        let pcmMin = 0;
        let pcmMax = 0;
        for (let i = 0; i < pcm.length; i++) {
            const v = pcm[i];
            if (v < pcmMin) pcmMin = v;
            if (v > pcmMax) pcmMax = v;
        }

        let agcGain = cfg.outputMultiplier;
        if (cfg.agcEnabled) {
            // Fast attack on peaks, slow release so drops hit hard without clipping
            if (pcmMin < this.envMin) {
                this.envMin = this.envMin * 0.15 + pcmMin * 0.85;
            } else {
                this.envMin = this.envMin * 0.992 + pcmMin * 0.008;
            }

            if (pcmMax > this.envMax) {
                this.envMax = this.envMax * 0.15 + pcmMax * 0.85;
            } else {
                this.envMax = this.envMax * 0.992 + pcmMax * 0.008;
            }

            const span = Math.max(0.08, this.envMax - this.envMin);
            // Target normalized peak-to-peak span ~1.55
            const autoGain = Math.min(6.0, Math.max(0.45, 1.55 / span));
            agcGain *= autoGain;
        }

        // 2. Forward Windowed FFT
        const rms = this.fft.forwardReal(pcm, agcGain);

        // Convert complex bins to normalized log-compressed magnitudes
        const invN = 2.0 / this.FFT_SIZE;
        const binHz = sampleRate / this.FFT_SIZE;
        const aWeightAmt = Math.max(0, Math.min(1, cfg.aWeight));

        for (let k = 0; k < this.BIN_COUNT; k++) {
            const re = this.fft.real[k];
            const im = this.fft.imag[k];
            let mag = Math.hypot(re, im) * invN;

            // Gentle dB-like perceptual curve (matches dynamic feel of -75dB..-12dB)
            const db = 20 * Math.log10(mag + 1e-6);
            let norm = (db + 72) / 58;
            norm = norm > 0 ? norm : 0;

            if (aWeightAmt > 0.001) {
                const aw = computeAWeightGain(k * binHz);
                const awCubic = aw * aw * aw;
                norm *= (1 - aWeightAmt) + aWeightAmt * awCubic;
            }

            this.rawMagnitudes[k] = norm;
        }

        // 3. Center-Surround Spatial Peak Filter (makes individual harmonic bars pop cleanly)
        const radius = Math.max(0, Math.min(10, Math.round(cfg.filterRadius)));
        const strength = Math.max(0, Math.min(2.5, cfg.filterStrength));

        if (radius > 0 && strength > 0.01) {
            for (let k = 0; k < this.BIN_COUNT; k++) {
                const center = this.rawMagnitudes[k];
                let neighborSum = 0;
                let neighborCount = 0;
                const lo = Math.max(0, k - radius);
                const hi = Math.min(this.BIN_COUNT - 1, k + radius);
                for (let j = lo; j <= hi; j++) {
                    if (j === k) continue;
                    neighborSum += this.rawMagnitudes[j];
                    neighborCount++;
                }
                const neighborMean = neighborCount > 0 ? neighborSum / neighborCount : center;
                const sharpened = center + Math.max(0, center - neighborMean) * strength;
                this.spatialFiltered[k] = Math.max(0, sharpened);
            }
        } else {
            this.spatialFiltered.set(this.rawMagnitudes);
        }

        // 4. Frame-rate Independent Temporal Smoothing: m += (target - m) * clamp(20 * dt * smooth)
        const alpha = Math.min(1.0, Math.max(0.03, 20.0 * deltaTime * cfg.temporalSmooth));
        let peakVal = -1;
        let peakIdx = 0;

        for (let k = 0; k < this.BIN_COUNT; k++) {
            const target = this.spatialFiltered[k];
            const prev = this.smoothedBins[k];
            // Slightly faster attack than decay for crisp transients
            const kAlpha = target > prev ? Math.min(1, alpha * 1.35) : alpha * 0.78;
            const next = Math.max(0, prev + (target - prev) * kAlpha);
            this.smoothedBins[k] = next;
            this.byteSpectrum[k] = Math.min(255, Math.max(0, Math.round(next * 255)));

            if (k >= 2 && k < this.BIN_COUNT * 0.6 && next > peakVal) {
                peakVal = next;
                peakIdx = k;
            }
        }

        // 5. Band Energies & Pulse Reactive Measures
        const { bass: rawBass, mid: rawMid, treble: rawTreble } = this.calculateBandEnergies(
            this.smoothedBins,
            this.BIN_COUNT,
            sampleRate
        );

        const smoothEnv = (curr: number, target: number, att: number, rel: number) => {
            const rate = target > curr ? att : rel;
            const k = 1 - Math.pow(1 - rate, deltaTime * 60);
            return curr + (target - curr) * k;
        };

        this.bassSmooth = smoothEnv(this.bassSmooth, rawBass, 0.75, 0.18);
        this.midSmooth = smoothEnv(this.midSmooth, rawMid, 0.55, 0.2);
        this.trebleSmooth = smoothEnv(this.trebleSmooth, rawTreble, 0.65, 0.25);
        this.volumeSmooth = smoothEnv(this.volumeSmooth, Math.min(1.2, rms * 1.8), 0.5, 0.12);

        // Transient + Continuous Beat Measure
        let beatTransient = 0;
        if (rawBass > this.beatCutoff && rawBass > 0.26) {
            beatTransient = Math.min(1.0, (rawBass - 0.2) * 1.45);
            this.beatCutoff = rawBass * 1.06;
        } else {
            this.beatCutoff *= Math.pow(0.92, deltaTime * 60);
            this.beatCutoff = Math.max(this.beatCutoff, 0.14);
        }

        const beatTarget = Math.min(1.5, rawBass * 0.85 + beatTransient * 0.55);
        const beatK = 1 - Math.pow(1 - Math.min(0.95, Math.max(0.05, cfg.beatSmooth)), deltaTime * 60);
        this.beatSmoothState += (beatTarget - this.beatSmoothState) * beatK;

        const normPeak = peakIdx / Math.max(1, this.BIN_COUNT * 0.6);
        this.peakBarSmooth += (normPeak - this.peakBarSmooth) * Math.min(1, 8 * deltaTime);

        // Deterministic trigonometric camera-shake (identical in live preview and headless export!)
        const shakeMag = Math.max(0, this.beatSmoothState - 0.18) * 1.25;
        const camShakeX = (Math.sin(time * 37.7) * 0.6 + Math.cos(time * 63.1) * 0.4) * shakeMag;
        const camShakeY = (Math.cos(time * 43.3) * 0.6 + Math.sin(time * 71.9) * 0.4) * shakeMag;
        const camShakeRot = Math.sin(time * 19.3) * shakeMag;

        const measures: AudioMeasures = {
            beat: this.beatSmoothState,
            beatTransient,
            peakBarIndex: this.peakBarSmooth,
            camShakeX,
            camShakeY,
            camShakeRot,
        };

        const waveformCopy = new Float32Array(this.pcmWindow);
        const spectrumCopy = new Uint8Array(this.byteSpectrum);
        const floatCopy = new Float32Array(this.smoothedBins);

        const frame: AudioFrame = {
            time,
            deltaTime,
            sampleRate,
            spectrum: spectrumCopy,
            floatSpectrum: floatCopy,
            waveform: waveformCopy,
            bass: this.bassSmooth,
            mid: this.midSmooth,
            treble: this.trebleSmooth,
            volume: this.volumeSmooth,
            beat: Math.max(beatTransient, Math.min(1, this.beatSmoothState)),
            measures,
        };

        this.history.unshift(frame);
        if (this.history.length > this.MAX_HISTORY) {
            this.history.pop();
        }

        return frame;
    }

    private calculateBandEnergies(bins: Float32Array, bufferLength: number, sampleRate: number) {
        const nyquist = sampleRate / 2;
        const getEnergy = (minHz: number, maxHz: number): number => {
            const start = Math.max(1, Math.floor((minHz / nyquist) * bufferLength));
            const end = Math.min(bufferLength - 1, Math.ceil((maxHz / nyquist) * bufferLength));
            if (start > end) return 0;
            let sum = 0;
            let count = 0;
            for (let i = start; i <= end; i++) {
                sum += bins[i];
                count++;
            }
            return count > 0 ? sum / count : 0;
        };

        return {
            bass: getEnergy(20, 150),
            mid: getEnergy(150, 2200),
            treble: getEnergy(2200, 16000),
        };
    }

    getDelayedFrame(framesBack: number): AudioFrame | null {
        if (framesBack <= 0 || this.history.length === 0) return null;
        const idx = Math.min(framesBack, this.history.length - 1);
        return this.history[idx] || null;
    }

    private createEmptyFrame(): AudioFrame {
        return {
            time: 0,
            deltaTime: 1 / 60,
            sampleRate: this.currentSampleRate || 44100,
            spectrum: new Uint8Array(0),
            floatSpectrum: new Float32Array(0),
            waveform: new Float32Array(0),
            bass: 0,
            mid: 0,
            treble: 0,
            volume: 0,
            beat: 0,
            measures: {
                beat: 0,
                beatTransient: 0,
                peakBarIndex: 0,
                camShakeX: 0,
                camShakeY: 0,
                camShakeRot: 0,
            },
        };
    }

    /**
     * Hybrid Logarithmic-Linear Spectrum Mapper + Bandwidth Compensation (Pulse pulseDSP style).
     */
    computeFrequencyData(
        spectrum: Uint8Array,
        count: number,
        frequencyStart: number = 0,
        frequencyEnd: number = 1,
        mirror: boolean = false
    ): Float32Array {
        const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
        const result = new Float32Array(safeCount);
        if (safeCount === 0 || !spectrum || spectrum.length === 0) return result;

        const bufferLength = spectrum.length;
        const cfg = this.dspConfig;
        const sampleRate = this.currentSampleRate || 44100;
        const nyquist = sampleRate / 2;

        const lowFreq = Math.max(15, cfg.lowerHz || 20);
        const highFreq = Math.min(nyquist * 0.95, Math.max(lowFreq + 100, cfg.higherHz || 16000));

        const startPct = Math.min(Math.max(frequencyStart, 0), 1);
        const endPct = Math.min(Math.max(frequencyEnd, 0), 1);
        const r0 = Math.min(startPct, endPct);
        const r1 = Math.max(startPct, endPct);

        const logMin = Math.log(lowFreq);
        const logMax = Math.log(highFreq);
        const effLowHz = Math.exp(logMin + (logMax - logMin) * r0);
        const effHighHz = Math.exp(logMin + (logMax - logMin) * Math.max(r0 + 0.01, r1));

        const effLogMin = Math.log(effLowHz);
        const effLogMax = Math.log(effHighHz);
        const linFactor = Math.max(0, Math.min(1, cfg.hzLinearFactor ?? 0.12));

        // Subtle energy floor prevents dead segments
        let energyAccum = 0;
        const stride = Math.max(1, Math.floor(bufferLength / 24));
        let samplesCount = 0;
        for (let i = 1; i < bufferLength; i += stride) {
            energyAccum += spectrum[i] / 255;
            samplesCount++;
        }
        const globalEnergy = samplesCount > 0 ? energyAccum / samplesCount : 0;
        const globalFloor = 0.005 + globalEnergy * 0.018;

        const freqAt = (t: number) => {
            const logHz = Math.exp(effLogMin + t * (effLogMax - effLogMin));
            const linHz = effLowHz + t * (effHighHz - effLowHz);
            return logHz * (1 - linFactor) + linHz * linFactor;
        };

        for (let i = 0; i < safeCount; i++) {
            const t0 = i / safeCount;
            const t1 = (i + 1) / safeCount;
            const tMid = (t0 + t1) * 0.5;

            const fLo = freqAt(t0);
            const fHi = Math.max(fLo + 4, freqAt(t1));

            const binStart = Math.max(1, Math.floor((fLo / nyquist) * bufferLength));
            const binEnd = Math.min(bufferLength - 1, Math.max(binStart, Math.ceil((fHi / nyquist) * bufferLength)));

            let sum = 0;
            let n = 0;
            for (let b = binStart; b <= binEnd; b++) {
                sum += spectrum[b] / 255;
                n++;
            }

            let val = n > 0 ? sum / n : 0;

            // Pulse-inspired bandwidth boost so upper harmonics have crisp visual presence
            const deltaHz = Math.abs(fHi - fLo);
            const bwBoost = Math.min(2.35, 0.78 + Math.min(1.55, (deltaHz / 450) * 0.45));
            val *= bwBoost;

            // Dynamic peak contrast curve
            val = Math.pow(Math.max(0, val), 1.35);

            if (tMid < 0.12) {
                val *= 1.15;
            }

            const perBandFloor = globalFloor * (0.85 + tMid * 0.55);
            if (val < perBandFloor) {
                const bleed = i > 0 ? result[i - 1] * 0.16 : 0;
                val = Math.max(perBandFloor, bleed);
            }

            result[i] = Math.min(2.5, Math.max(0, Number.isFinite(val) ? val : 0));
        }

        if (mirror && safeCount > 1) {
            const half = Math.floor(safeCount / 2);
            for (let i = 0; i < half; i++) {
                result[safeCount - 1 - i] = result[i];
            }
        }

        return result;
    }
}
