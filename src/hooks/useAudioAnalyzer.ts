import { useState, useRef, useCallback } from 'react';

export interface AudioData {
  spectrum: Uint8Array;
  waveform: Float32Array;
  bass: number;      // 20-150 Hz
  mid: number;       // 150-2000 Hz
  treble: number;    // 2000-16000 Hz
  volume: number;
  beat?: number;
}

export const useAudioAnalyzer = () => {
  const [audioData, setAudioData] = useState<AudioData>({
    spectrum: new Uint8Array(0),
    waveform: new Float32Array(0),
    bass: 0,
    mid: 0,
    treble: 0,
    volume: 0
  });

  const [isPlaying, setIsPlaying] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const initAudio = useCallback((audioElement: HTMLAudioElement) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = audioContextRef.current;

    // Prevent "HTMLMediaElement already connected" error
    if (sourceRef.current) {
      if (sourceRef.current.mediaElement === audioElement) {
        if (!analyserRef.current) {
          // Re-connect logic if needed
        }
        return;
      } else {
        try {
          sourceRef.current.disconnect();
        } catch (e) { console.warn("Error disconnecting old source", e); }
      }
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.6;

    try {
      const source = ctx.createMediaElementSource(audioElement);
      source.connect(analyser);
      analyser.connect(ctx.destination);

      sourceRef.current = source;
      analyserRef.current = analyser;
    } catch (e) {
      console.warn("MediaElementSource Error (Reusing existing?)", e);
    }
  }, []);

  const startAnalyzer = useCallback(() => {
    if (!analyserRef.current || !audioContextRef.current) return;
    setIsPlaying(true);
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }

    const bufferLength = analyserRef.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const waveformArray = new Float32Array(bufferLength);
    const sampleRate = audioContextRef.current.sampleRate;

    // Helper to get average energy in a frequency range
    const getEnergy = (minHz: number, maxHz: number) => {
      const nyquist = sampleRate / 2;
      const lowIndex = Math.floor((minHz / nyquist) * bufferLength);
      const highIndex = Math.floor((maxHz / nyquist) * bufferLength);

      let total = 0;
      let count = 0;

      const safeHigh = Math.min(highIndex, bufferLength - 1);

      for (let i = lowIndex; i <= safeHigh; i++) {
        total += dataArray[i];
        count++;
      }

      return count > 0 ? (total / count) / 255 : 0;
    };

    const update = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteFrequencyData(dataArray);
      analyserRef.current.getFloatTimeDomainData(waveformArray);

      // 3-Band Analysis
      const bass = getEnergy(20, 150);
      const mid = getEnergy(150, 2000);
      const treble = getEnergy(2000, 16000);

      // Calculate RMS Volume
      let sum = 0;
      for (let i = 0; i < waveformArray.length; i++) {
        sum += waveformArray[i] * waveformArray[i];
      }
      const volume = Math.sqrt(sum / waveformArray.length);

      setAudioData({
        spectrum: dataArray,
        waveform: waveformArray,
        bass,
        mid,
        treble,
        volume
      });

      rafIdRef.current = requestAnimationFrame(update);
    };

    update();
  }, []);

  const stopAnalyzer = useCallback(() => {
    setIsPlaying(false);
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
    }
  }, []);

  /* Offline / Headless Analysis Helpers */
  const audioBufferRef = useRef<AudioBuffer | null>(null);

  const loadAudioBuffer = useCallback(async (url: string) => {
    try {
      const response = await fetch(url);
      const arrayBuffer = await response.arrayBuffer();
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      audioBufferRef.current = decoded;
      console.log("Audio Buffer Loaded for Headless Mode", decoded.duration);
    } catch (e) {
      console.error("Failed to load audio buffer", e);
    }
  }, []);

  const analyzeFrame = useCallback(async (time: number) => {
    if (!audioBufferRef.current) return null;

    const ctx3 = new OfflineAudioContext(1, 4096, 44100);
    const source3 = ctx3.createBufferSource();
    source3.buffer = audioBufferRef.current;

    const analyser3 = ctx3.createAnalyser();
    analyser3.fftSize = 4096;
    analyser3.smoothingTimeConstant = 0;

    source3.connect(analyser3);
    analyser3.connect(ctx3.destination);

    source3.start(0, time);
    await ctx3.startRendering();

    const data = new Uint8Array(analyser3.frequencyBinCount);
    analyser3.getByteFrequencyData(data);
    const waveform = new Float32Array(analyser3.fftSize); // Empty/Mock for now or getFloatTimeDomainData if supported (not in offline usually same way)

    const bufferLength = analyser3.frequencyBinCount;
    const sampleRate3 = 44100;

    const getEnergy = (minHz: number, maxHz: number) => {
      const nyquist = sampleRate3 / 2;
      const lowIndex = Math.floor((minHz / nyquist) * bufferLength);
      const highIndex = Math.floor((maxHz / nyquist) * bufferLength);
      let total = 0; let count = 0;
      const safeHigh = Math.min(highIndex, bufferLength - 1);
      for (let i = lowIndex; i <= safeHigh; i++) {
        total += data[i]; count++;
      }
      return count > 0 ? (total / count) / 255 : 0;
    };

    const bass = getEnergy(20, 150);
    const mid = getEnergy(150, 2000);
    const treble = getEnergy(2000, 16000);

    // RMS approximation
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += (data[i] / 255) * (data[i] / 255);
    const volume = Math.sqrt(sum / data.length);

    const newData: AudioData = {
      spectrum: data,
      waveform: waveform,
      bass, mid, treble, volume
    };

    return newData;

  }, []);

  return { initAudio, startAnalyzer, stopAnalyzer, audioData, isPlaying, loadAudioBuffer, analyzeFrame };
};
