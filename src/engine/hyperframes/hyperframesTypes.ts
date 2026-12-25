export interface HyperFramesWord {
    id: string;
    text: string;
    start: number;
    end: number;
}

export interface HyperFramesPhrase {
    id: string;
    start: number;
    end: number;
    text: string;
    words: HyperFramesWord[];
}

export type KaraokeStyleId = 'neon-fill' | 'hf-pop' | 'glass-pill' | 'cinema-clean';

export interface KaraokeConfig {
    enabled: boolean;
    style: KaraokeStyleId;
    positionY: number;          // 12..92 (% from top, default 82)
    fontSize: number;           // 24..88 (px @ 1080p reference)
    primaryColor: string;       // Active highlight / sweep color
    secondaryColor: string;     // Upcoming word color
    sungColor: string;          // Completed word color
    bgOpacity: number;          // 0..0.90 scrim opacity
    maxWordsPerPhrase: number;  // 2..7
    timeOffsetSec: number;      // -3..+3 fine sync adjustment
    showUpcomingPreview: boolean;
    words: HyperFramesWord[];
    phrases: HyperFramesPhrase[];
}

export type OverlayWidgetKind = 'title-card' | 'progress-timer' | 'social-badge';

export interface HyperFramesWidget {
    id: string;
    kind: OverlayWidgetKind;
    name: string;
    visible: boolean;
    x: number;          // 5..95 (% horizontal anchor)
    y: number;          // 5..95 (% vertical anchor)
    scale: number;      // 0.6..1.8
    accentColor: string;
    primaryText: string;
    secondaryText: string;
    imageUrl?: string | null;
}

export const DEFAULT_KARAOKE_CONFIG: KaraokeConfig = {
    enabled: false,
    style: 'neon-fill',
    positionY: 83,
    fontSize: 52,
    primaryColor: '#fde047',
    secondaryColor: '#f8fafc',
    sungColor: '#a3e635',
    bgOpacity: 0.48,
    maxWordsPerPhrase: 5,
    timeOffsetSec: 0,
    showUpcomingPreview: true,
    words: [],
    phrases: [],
};

export function regroupWordsToPhrases(
    words: HyperFramesWord[],
    maxWords = 5,
    pauseThreshold = 0.26
): HyperFramesPhrase[] {
    const cleanMax = Math.max(2, Math.min(8, Math.round(maxWords)));
    const phrases: HyperFramesPhrase[] = [];
    let current: HyperFramesWord[] = [];

    const flush = () => {
        if (current.length === 0) return;
        const idx = phrases.length;
        phrases.push({
            id: `p${idx}`,
            start: Number(current[0].start.toFixed(3)),
            end: Number(Math.max(current[current.length - 1].end, current[0].start + 0.18).toFixed(3)),
            text: current.map((w) => w.text).join(' '),
            words: [...current],
        });
        current = [];
    };

    for (const w of words) {
        if (current.length > 0) {
            const prev = current[current.length - 1];
            const gap = w.start - prev.end;
            const endsSentence = /[.!?;]$/.test(prev.text);
            const endsClause = /[,:]$/.test(prev.text) && current.length >= 3;
            if (current.length >= cleanMax || gap >= pauseThreshold || endsSentence || endsClause) {
                flush();
            }
        }
        current.push(w);
    }
    flush();
    return phrases;
}

function parseTimecode(tc: string): number {
    const clean = tc.trim().replace(',', '.');
    const parts = clean.split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
}

/**
 * Parses `.srt`, `.vtt`, `.lrc`, HyperFrames `transcript.json`, or plain lyric lines into `HyperFramesWord[]`.
 */
export function parseLyricsOrSubtitles(raw: string, fallbackDuration = 30): HyperFramesWord[] {
    const trimmed = raw.trim();
    if (!trimmed) return [];

    // 1. JSON (`assets/transcript.json` or `{ words: [...] }`)
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed);
            const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.words) ? parsed.words : [];
            if (arr.length > 0) {
                return arr.map((w: any, i: number) => ({
                    id: `w${i}`,
                    text: String(w.text || w.word || '').trim(),
                    start: Number(w.start || 0),
                    end: Number(w.end || Number(w.start || 0) + 0.35),
                })).filter((w: HyperFramesWord) => w.text.length > 0);
            }
        } catch {
            // fall through
        }
    }

    // 2. LRC (`[mm:ss.xx] Lyric line` or inline `<mm:ss.xx>word`)
    if (/^\[\d{1,2}:\d{2}/m.test(trimmed)) {
        const lineEntries: Array<{ time: number; line: string }> = [];
        for (const rawLine of trimmed.split(/\r?\n/)) {
            const m = /^\[(\d{1,2}:\d{2}(?:[.:]\d{1,3})?)\](.*)$/.exec(rawLine.trim());
            if (m) {
                const text = m[2].replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, ' ').trim();
                if (text) lineEntries.push({ time: parseTimecode(m[1]), line: text });
            }
        }
        if (lineEntries.length > 0) {
            lineEntries.sort((a, b) => a.time - b.time);
            const words: HyperFramesWord[] = [];
            lineEntries.forEach((entry, idx) => {
                const nextTime = idx + 1 < lineEntries.length ? lineEntries[idx + 1].time : entry.time + 3.2;
                const span = Math.max(0.4, Math.min(6.0, nextTime - entry.time - 0.08));
                const parts = entry.line.split(/\s+/).filter(Boolean);
                const step = span / Math.max(1, parts.length);
                parts.forEach((p, pi) => {
                    const s = entry.time + pi * step;
                    words.push({
                        id: `w${words.length}`,
                        text: p,
                        start: Number(s.toFixed(3)),
                        end: Number((s + step * 0.94).toFixed(3)),
                    });
                });
            });
            return words;
        }
    }

    // 3. SRT / WebVTT (`00:00:01,000 --> 00:00:03,500`)
    if (/-->/.test(trimmed)) {
        const blocks = trimmed.replace(/^WEBVTT[^\n]*\n+/i, '').split(/\r?\n\r?\n+/);
        const words: HyperFramesWord[] = [];
        for (const block of blocks) {
            const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            const arrowIdx = lines.findIndex((l) => l.includes('-->'));
            if (arrowIdx < 0) continue;
            const [sStr, eStr] = lines[arrowIdx].split('-->');
            const segStart = parseTimecode(sStr);
            const segEnd = Math.max(segStart + 0.25, parseTimecode(eStr.split(/\s+/)[0]));
            const text = lines.slice(arrowIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
            const parts = text.split(/\s+/).filter(Boolean);
            if (!parts.length) continue;
            const step = (segEnd - segStart) / parts.length;
            parts.forEach((p, pi) => {
                const ws = segStart + pi * step;
                words.push({
                    id: `w${words.length}`,
                    text: p,
                    start: Number(ws.toFixed(3)),
                    end: Number((ws + step * 0.95).toFixed(3)),
                });
            });
        }
        if (words.length > 0) return words;
    }

    // 4. Plain text lines evenly distributed over track duration
    const allWords = trimmed.split(/\s+/).filter(Boolean);
    const usableDur = Math.max(4, fallbackDuration - 1.0);
    const step = usableDur / Math.max(1, allWords.length);
    return allWords.map((tok, i) => ({
        id: `w${i}`,
        text: tok,
        start: Number((0.4 + i * step).toFixed(3)),
        end: Number((0.4 + (i + 0.92) * step).toFixed(3)),
    }));
}

export function exportPhrasesToSrt(phrases: HyperFramesPhrase[]): string {
    const fmt = (sec: number) => {
        const s = Math.max(0, sec);
        const hh = Math.floor(s / 3600).toString().padStart(2, '0');
        const mm = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
        const ss = Math.floor(s % 60).toString().padStart(2, '0');
        const ms = Math.round((s - Math.floor(s)) * 1000).toString().padStart(3, '0');
        return `${hh}:${mm}:${ss},${ms}`;
    };
    return phrases
        .map((p, i) => `${i + 1}\n${fmt(p.start)} --> ${fmt(p.end)}\n${p.text}\n`)
        .join('\n');
}

/**
 * Generates a standalone HyperFrames-compliant `index.html` composition (`data-composition-id`,
 * `class="clip" data-start data-duration`, `data-track-kind="captions"`, `hf-seek` deterministic clock)
 * so creators can also open or render their Karaoke + Overlay timeline directly in HyperFrames CLI/Desktop!
 */
export function buildStandaloneHyperFramesHtml(opts: {
    projectName: string;
    width: number;
    height: number;
    fps: number;
    duration: number;
    karaoke: KaraokeConfig;
    widgets: HyperFramesWidget[];
}): string {
    const { projectName, width, height, fps, duration, karaoke } = opts;
    const phrasesJson = JSON.stringify(karaoke.phrases);

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${projectName.replace(/[<>&"]/g, '')} — HyperFrames Composition</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #050811; font-family: system-ui, -apple-system, sans-serif; }
    [data-composition-id="pulse-hyperframes-main"] {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: hidden;
    }
    .captions-host {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: visible;
    }
    .karaoke-group {
      position: absolute;
      left: 8%;
      right: 8%;
      top: ${karaoke.positionY}%;
      transform: translateY(-50%);
      text-align: center;
      overflow: visible;
    }
    .karaoke-pill {
      display: inline-flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.28em;
      padding: 0.32em 0.72em;
      border-radius: 0.55em;
      background: rgba(6, 10, 20, ${karaoke.bgOpacity});
      font-size: ${karaoke.fontSize}px;
      font-weight: 900;
      line-height: 1.22;
    }
    .kw { position: relative; display: inline-block; color: ${karaoke.secondaryColor}; }
    .kw-fill {
      position: absolute;
      left: 0;
      top: 0;
      white-space: nowrap;
      overflow: hidden;
      color: ${karaoke.primaryColor};
      text-shadow: 0 0 18px ${karaoke.primaryColor}88;
    }
  </style>
</head>
<body>
  <div
    data-composition-id="pulse-hyperframes-main"
    data-width="${width}"
    data-height="${height}"
    data-fps="${fps}"
    data-duration="${duration.toFixed(3)}"
  >
    <div id="captions-track" class="captions-host" data-track-index="1" data-track-kind="captions">
      ${karaoke.phrases
          .map(
              (p) => `<div id="clip-${p.id}" class="clip karaoke-group" data-start="${p.start}" data-duration="${Math.max(0.15, p.end - p.start).toFixed(3)}">
        <div class="karaoke-pill">
          ${p.words
              .map(
                  (w) =>
                      `<span class="kw" data-ws="${w.start}" data-we="${w.end}">${w.text}<span class="kw-fill" style="width:0%">${w.text}</span></span>`
              )
              .join('')}
        </div>
      </div>`
          )
          .join('\n      ')}
    </div>
  </div>
  <script>
    const PHRASES = ${phrasesJson};
    void PHRASES;
    function renderAt(t) {
      const adj = t - (${karaoke.timeOffsetSec});
      document.querySelectorAll('.clip.karaoke-group').forEach((grp) => {
        const s = Number(grp.getAttribute('data-start') || 0);
        const d = Number(grp.getAttribute('data-duration') || 0);
        const active = adj >= s - 0.08 && adj <= s + d + 0.12;
        grp.style.opacity = active ? '1' : '0';
        if (!active) return;
        grp.querySelectorAll('.kw').forEach((wEl) => {
          const ws = Number(wEl.getAttribute('data-ws') || 0);
          const we = Math.max(ws + 0.05, Number(wEl.getAttribute('data-we') || 0));
          const pct = adj <= ws ? 0 : adj >= we ? 100 : ((adj - ws) / (we - ws)) * 100;
          const fill = wEl.querySelector('.kw-fill');
          if (fill) fill.style.width = pct.toFixed(1) + '%';
        });
      });
    }
    window.addEventListener('hf-seek', (e) => renderAt(e.detail.time));
    renderAt(0);
  </script>
</body>
</html>`;
}
