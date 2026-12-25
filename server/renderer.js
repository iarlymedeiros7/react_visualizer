import puppeteer from 'puppeteer';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStaticPath from 'ffmpeg-static';
import fs from 'fs';
import path from 'path';
import { PassThrough } from 'stream';

function resolveBrowserExecutablePath() {
    if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
        return process.env.CHROME_PATH;
    }
    try {
        const bundled = puppeteer.executablePath();
        if (bundled && fs.existsSync(bundled)) {
            return bundled;
        }
    } catch {
        // Fallback below
    }
    const candidates = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : '',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
    ].filter(Boolean);

    return candidates.find((p) => fs.existsSync(p)) || undefined;
}

/**
 * HyperFrames Deterministic Frame-Stepping Renderer (`hf-seek` + CDP Direct Surface Capture + FFmpeg).
 * - Seeks exact frame timecodes `t = startTime + Math.floor(frame) / fps`
 * - Dispatches `hf-seek` (`e.detail.time`) so WebGL Multi-Comp `.viz` + HyperFrames Karaoke DOM
 *   render in strict frame-accurate lockstep
 * - Captures directly from GPU surface via CDP `Page.captureScreenshot` (`fromSurface: true`)
 */
export async function renderVideo({
    jobId,
    audioPath,
    outputPath,
    config,
    encoderCodec,
    frontendUrl,
    backendBaseUrl,
    ffmpegPath,
    onProgress,
}) {
    const width = Math.max(16, Number(config?.width || 1920));
    const height = Math.max(16, Number(config?.height || 1080));
    const fps = Math.max(1, Number(config?.fps || 60));
    const startTime = Math.max(0, Number(config?.startTime || 0));
    const duration = Math.max(0.1, Number(config?.duration || 10));
    const qualityProfile = String(config?.qualityProfile || 'looks'); // draft | looks | delivery
    const videoBitrateMbps = Math.max(2, Math.min(80, Number(config?.videoBitrate || (qualityProfile === 'delivery' ? 18 : 12))));
    const audioBitrateKbps = Math.max(64, Math.min(320, Number(config?.audioBitrate || 192)));
    const includeAudio = config?.includeAudio !== false;

    const totalFrames = Math.max(1, Math.ceil(duration * fps));
    const visualizerConfig = config?.visualizerConfig || {};

    const resolvedFfmpeg = (ffmpegPath && ffmpegPath.trim()) || ffmpegStaticPath || 'ffmpeg';
    ffmpeg.setFfmpegPath(resolvedFfmpeg);

    const audioUrl = `${backendBaseUrl}/job-audio/${encodeURIComponent(jobId)}`;
    const appUrl = `${frontendUrl}/?mode=headless&fps=${fps}&audio=${encodeURIComponent(audioUrl)}`;

    console.log(
        `[Job ${jobId}] HyperFrames hf-seek render: ${width}x${height} @ ${fps}fps (${totalFrames} frames, start=${startTime.toFixed(2)}s, dur=${duration.toFixed(2)}s, profile=${qualityProfile})`
    );

    const executablePath = resolveBrowserExecutablePath();
    const browser = await puppeteer.launch({
        headless: true,
        ...(executablePath ? { executablePath } : {}),
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            `--window-size=${width},${height}`,
            '--autoplay-policy=no-user-gesture-required',
            '--use-gl=angle',
            '--enable-webgl',
            '--ignore-gpu-blocklist',
            '--disable-background-timer-throttling',
            '--disable-renderer-backgrounding',
        ],
    });

    const page = await browser.newPage();
    page.on('console', (msg) => {
        if (msg.type() === 'error') console.error(`[Job ${jobId}] BROWSER ERR: ${msg.text()}`);
    });
    page.on('pageerror', (err) => console.error(`[Job ${jobId}] PAGE ERROR:`, err));
    await page.setViewport({ width, height, deviceScaleFactor: 1 });

    // Direct Chrome DevTools Protocol session for fast surface capture
    const cdp = await page.createCDPSession();

    const imageStream = new PassThrough();
    let ffmpegStarted = false;
    let ffmpegDoneResolve;
    let ffmpegDoneReject;
    const ffmpegDone = new Promise((resolve, reject) => {
        ffmpegDoneResolve = resolve;
        ffmpegDoneReject = reject;
    });

    const codec = (encoderCodec || 'libx264').trim();
    const outputOptions = ['-map 0:v:0'];
    if (includeAudio) {
        outputOptions.push('-map 1:a:0', '-c:a aac', `-b:a ${audioBitrateKbps}k`);
    }
    outputOptions.push(`-c:v ${codec}`, '-pix_fmt yuv420p', '-shortest', '-movflags +faststart');

    if (codec === 'libx264') {
        const crf = qualityProfile === 'delivery' ? '15' : qualityProfile === 'draft' ? '23' : '16';
        const preset = qualityProfile === 'draft' ? 'veryfast' : 'medium';
        outputOptions.push('-preset', preset, '-crf', crf, `-maxrate ${Math.round(videoBitrateMbps * 1.45)}M`, `-bufsize ${Math.round(videoBitrateMbps * 2)}M`);
    } else {
        outputOptions.push(`-b:v ${videoBitrateMbps}M`, `-maxrate ${Math.round(videoBitrateMbps * 1.5)}M`, `-bufsize ${Math.round(videoBitrateMbps * 2.2)}M`);
    }

    const ffmpegCommand = ffmpeg()
        .input(imageStream)
        .inputFPS(fps)
        .inputFormat('image2pipe')
        .inputOption('-vcodec mjpeg');

    if (includeAudio) {
        ffmpegCommand.input(audioPath);
        const audioInputOpts = [];
        if (startTime > 0.005) audioInputOpts.push(`-ss ${startTime.toFixed(3)}`);
        audioInputOpts.push(`-t ${duration.toFixed(3)}`);
        ffmpegCommand.inputOptions(audioInputOpts);
    }

    ffmpegCommand
        .outputOptions(outputOptions)
        .output(outputPath)
        .on('start', (cmd) => {
            ffmpegStarted = true;
            console.log(`[Job ${jobId}] FFmpeg command: ${cmd}`);
        })
        .on('stderr', (line) => {
            if (line && /error/i.test(line)) {
                console.error(`[Job ${jobId}] FFmpeg: ${line}`);
            }
        })
        .on('error', (err) => ffmpegDoneReject(err))
        .on('end', () => ffmpegDoneResolve());

    const jpegQuality = qualityProfile === 'draft' ? 86 : qualityProfile === 'delivery' ? 98 : 95;

    try {
        await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });

        await page.waitForFunction(
            'window.ANTIGRAVITY_READY === true || Boolean(window.ANTIGRAVITY_ERROR)',
            { timeout: 120000 }
        );
        const bootErr = await page.evaluate(() => window.ANTIGRAVITY_ERROR || null);
        if (bootErr) {
            throw new Error(`Headless audio decode failed: ${bootErr}`);
        }

        await page.waitForFunction(
            'typeof window.loadConfig === "function" && typeof window.seekTo === "function"',
            { timeout: 60000 }
        );

        await page.evaluate(async (vizConfig) => {
            await window.loadConfig(vizConfig);
        }, visualizerConfig);

        await page.waitForFunction('window.ANTIGRAVITY_CONFIG_APPLIED === true', { timeout: 30000 });

        ffmpegCommand.run();

        // HyperFrames Deterministic Frame Loop (`t = startTime + i / fps` -> `hf-seek` + `seekTo`)
        for (let i = 0; i < totalFrames; i++) {
            const t = startTime + i / fps;
            await page.evaluate(
                async (timeSec, targetFps) => {
                    await window.seekTo(timeSec, targetFps);
                },
                t,
                fps
            );

            const { data } = await cdp.send('Page.captureScreenshot', {
                format: 'jpeg',
                quality: jpegQuality,
                fromSurface: true,
                captureBeyondViewport: false,
                optimizeForSpeed: true,
            });

            const buf = Buffer.from(data, 'base64');
            if (!imageStream.write(buf)) {
                await new Promise((resolve) => imageStream.once('drain', resolve));
            }

            if (onProgress && (i % 5 === 0 || i === totalFrames - 1)) {
                onProgress(((i + 1) / totalFrames) * 100);
            }
        }
    } finally {
        imageStream.end();
        if (ffmpegStarted) {
            await ffmpegDone.catch((ffErr) => {
                console.error(`[Job ${jobId}] FFmpeg finalization error:`, ffErr?.message || ffErr);
                throw ffErr;
            });
        }
        await cdp.detach().catch(() => {});
        try {
            await browser.close();
        } catch (closeErr) {
            // On Windows, Chrome temp profile lockfile may occasionally throw EBUSY after render finishes
            console.warn(`[Job ${jobId}] browser.close warning (ignored):`, closeErr?.message || closeErr);
        }
    }

    console.log(`[Job ${jobId}] HyperFrames render finished: ${outputPath}`);
    return outputPath;
}
