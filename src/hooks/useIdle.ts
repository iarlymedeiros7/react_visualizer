import { useState, useEffect } from 'react';

export function useIdle(timeout: number) {
    const [isIdle, setIsIdle] = useState(false);

    useEffect(() => {
        let timer: number;

        const resetTimer = () => {
            setIsIdle(false);
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setIsIdle(true), timeout);
        };

        window.addEventListener('mousemove', resetTimer);
        window.addEventListener('mousedown', resetTimer);
        window.addEventListener('keydown', resetTimer);
        window.addEventListener('scroll', resetTimer);
        window.addEventListener('touchstart', resetTimer);

        resetTimer();

        return () => {
            window.removeEventListener('mousemove', resetTimer);
            window.removeEventListener('mousedown', resetTimer);
            window.removeEventListener('keydown', resetTimer);
            window.removeEventListener('scroll', resetTimer);
            window.removeEventListener('touchstart', resetTimer);
            window.clearTimeout(timer);
        };
    }, [timeout]);

    return { isIdle, setIsIdle };
}
