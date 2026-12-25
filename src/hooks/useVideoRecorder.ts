import { useState, useRef, useCallback } from 'react';

export const useVideoRecorder = () => {
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const [isRecording, setIsRecording] = useState(false);

    const startRecording = useCallback((canvas: HTMLCanvasElement) => {
        chunksRef.current = [];

        // Capture stream at 60fps (or system max)
        const stream = canvas.captureStream(60);

        // Create MediaRecorder
        // Prefer higher quality codecs if avaiable
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
            ? 'video/webm;codecs=vp9'
            : 'video/webm';

        // bps: 5Mbps for high quality
        const recorder = new MediaRecorder(stream, {
            mimeType,
            videoBitsPerSecond: 5000000
        });

        recorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
        };

        recorder.start();
        setIsRecording(true);
        mediaRecorderRef.current = recorder;
    }, []);

    const stopRecording = useCallback(() => {
        const recorder = mediaRecorderRef.current;
        if (!recorder) return;

        return new Promise<void>((resolve) => {
            recorder.onstop = () => {
                const blob = new Blob(chunksRef.current, { type: 'video/webm' });
                const url = URL.createObjectURL(blob);

                // Auto download
                const a = document.createElement('a');
                a.href = url;
                a.download = `visualizer-export-${Date.now()}.webm`;
                a.click();

                setIsRecording(false);
                resolve();
            };
            recorder.stop();
        });
    }, []);

    return { startRecording, stopRecording, isRecording };
};
