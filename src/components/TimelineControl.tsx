
import React from 'react';
import { Play, Pause, Repeat, SkipBack, SkipForward } from 'lucide-react';

interface TimelineControlProps {
    isPlaying: boolean;
    onTogglePlay: () => void;
    progress: number; // 0-100
    onSeek: (percent: number) => void;
    // Track info
    currentTime: number;
    duration: number;
    isLooping: boolean;
    onToggleLoop: () => void;
}

export const TimelineControl: React.FC<TimelineControlProps> = ({
    isPlaying, onTogglePlay, progress, onSeek,
    currentTime, duration, isLooping, onToggleLoop
}) => {

    const formatTime = (t: number) => {
        const min = Math.floor(t / 60);
        const sec = Math.floor(t % 60);
        return `${min}:${sec.toString().padStart(2, '0')}`;
    };

    return (
        <div className="h-24 bg-[#121212] border-t border-white/10 flex flex-col px-4 pb-4 select-none">
            {/* Scrubber Area */}
            <div
                className="group relative h-6 w-full cursor-pointer flex items-center"
                onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const p = (e.clientX - rect.left) / rect.width;
                    onSeek(p * 100);
                }}
            >
                {/* Track Background */}
                <div className="absolute h-1 w-full bg-white/10 rounded-full group-hover:h-1.5 transition-all"></div>
                {/* Progress */}
                <div
                    className="absolute h-1 bg-cyan-500 rounded-full group-hover:h-1.5 transition-all"
                    style={{ width: `${progress}%` }}
                ></div>
                {/* Handle (Head) */}
                <div
                    className="absolute h-3 w-3 bg-white rounded-full shadow opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{ left: `${progress}%`, transform: 'translateX(-50%)' }}
                ></div>
            </div>

            {/* Controls Row */}
            <div className="flex items-center justify-between flex-1">
                {/* Left: Time Info */}
                <div className="w-24 text-xs font-mono text-gray-400">
                    {formatTime(currentTime)} / {formatTime(duration)}
                </div>

                {/* Center: Transport */}
                <div className="flex items-center gap-4">
                    <button className="text-gray-400 hover:text-white transition-colors">
                        <SkipBack size={20} />
                    </button>
                    <button
                        onClick={onTogglePlay}
                        className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 hover:bg-cyan-400 transition-all shadow-lg shadow-cyan-500/20"
                    >
                        {isPlaying ? <Pause fill="currentColor" size={20} /> : <Play fill="currentColor" className="ml-0.5" size={20} />}
                    </button>
                    <button className="text-gray-400 hover:text-white transition-colors">
                        <SkipForward size={20} />
                    </button>
                </div>

                {/* Right: Extras */}
                <div className="w-24 flex justify-end gap-2">
                    <button
                        onClick={onToggleLoop}
                        className={`p-2 rounded-md transition-all ${isLooping ? 'text-cyan-400 bg-cyan-400/10' : 'text-gray-500 hover:text-white'}`}
                        title="Loop"
                    >
                        <Repeat size={18} />
                    </button>
                </div>
            </div>
        </div>
    );
};
