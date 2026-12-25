import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';
import { renderVideo } from './renderer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');
const EXPORTS_DIR = path.join(ROOT_DIR, 'exports');
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');

const app = express();
const PORT = Number(process.env.PORT) || 1313;

app.use(cors());
app.use(express.json({ limit: '50mb' }));

const upload = multer({
    dest: UPLOADS_DIR,
    limits: {
        fileSize: 1024 * 1024 * 1024, // 1GB audio/video ceiling
        fieldSize: 50 * 1024 * 1024,
        fields: 25,
    },
});

app.use(
    '/exports',
    express.static(EXPORTS_DIR, {
        setHeaders: (res, filePath) => {
            res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
        },
    })
);
app.use('/uploads', express.static(UPLOADS_DIR));

const jobs = new Map();

const detectRenderCapabilities = () => {
    let encoderDump = '';
    const runProbe = (codec) => {
        try {
            const probe = spawnSync(
                'ffmpeg',
                [
                    '-hide_banner',
                    '-loglevel',
                    'error',
                    '-f',
                    'lavfi',
                    '-i',
                    'color=size=1280x720:rate=30:color=black',
                    '-frames:v',
                    '1',
                    '-c:v',
                    codec,
                    '-f',
                    'null',
                    '-',
                ],
                { encoding: 'utf8', timeout: 10000 }
            );
            const output = `${probe.stdout || ''}\n${probe.stderr || ''}`.trim();
            return { ok: probe.status === 0, message: output };
        } catch (err) {
            return { ok: false, message: err instanceof Error ? err.message : 'probe error' };
        }
    };

    try {
        const probe = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' });
        encoderDump = `${probe.stdout || ''}\n${probe.stderr || ''}`;
    } catch {
        encoderDump = '';
    }

    const candidates = [
        { codec: 'h264_nvenc', name: 'NVIDIA NVENC', type: 'gpu' },
        { codec: 'h264_amf', name: 'AMD AMF', type: 'gpu' },
        { codec: 'h264_qsv', name: 'Intel Quick Sync', type: 'gpu' },
    ];

    for (const candidate of candidates) {
        if (!new RegExp(`\\b${candidate.codec}\\b`, 'i').test(encoderDump)) continue;
        const probe = runProbe(candidate.codec);
        if (probe.ok) {
            return {
                renderBackend: 'Pulse Deterministic Renderer (WebGL + DOM)',
                renderBackendType: 'gpu',
                encoderCodec: candidate.codec,
                encoderName: candidate.name,
                encoderType: candidate.type,
                ffmpegDetected: true,
                hyperframesProtocol: true,
                summary: `Pulse WebGL Engine | Encode: GPU (${candidate.name})`,
            };
        }
    }

    return {
        renderBackend: 'Pulse Deterministic Renderer (WebGL + DOM)',
        renderBackendType: 'gpu',
        encoderCodec: 'libx264',
        encoderName: 'CPU x264 (CRF 16)',
        encoderType: 'cpu',
        ffmpegDetected: encoderDump.length > 0,
        hyperframesProtocol: true,
        summary: 'Pulse WebGL Engine | Encode: x264 (CRF 16)',
    };
};

const renderCapabilities = detectRenderCapabilities();

app.post('/render', upload.single('audio'), async (req, res) => {
    try {
        const audioPath = req.file
            ? path.isAbsolute(req.file.path)
                ? req.file.path
                : path.resolve(ROOT_DIR, req.file.path)
            : null;

        if (!audioPath) {
            return res.status(400).json({ error: 'Audio file is required' });
        }

        let renderConfig = {};
        if (req.body?.config) {
            try {
                renderConfig = JSON.parse(req.body.config);
            } catch {
                return res.status(400).json({ error: 'Invalid render config JSON' });
            }
        }

        const jobId = Date.now().toString();
        const outputPath = path.join(EXPORTS_DIR, `video_${jobId}.mp4`);
        if (!fs.existsSync(EXPORTS_DIR)) fs.mkdirSync(EXPORTS_DIR, { recursive: true });

        console.log(`[Job ${jobId}] Starting render: ${audioPath} -> ${outputPath}`);

        jobs.set(jobId, { status: 'pending', progress: 0, rendererInfo: renderCapabilities, audioPath });
        res.json({ jobId, rendererInfo: renderCapabilities });

        (async () => {
            const currentJob = jobs.get(jobId);
            if (currentJob) currentJob.status = 'running';
            try {
                const frontendUrl = (process.env.FRONTEND_URL || 'http://127.0.0.1:1212').replace(/\/$/, '');
                const backendBaseUrl = (process.env.BACKEND_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
                await renderVideo({
                    jobId,
                    audioPath,
                    outputPath,
                    config: renderConfig,
                    encoderCodec: renderCapabilities.encoderCodec,
                    frontendUrl,
                    backendBaseUrl,
                    ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
                    onProgress: (progress) => {
                        const runningJob = jobs.get(jobId);
                        if (runningJob) {
                            runningJob.progress = Math.max(0, Math.min(100, progress));
                        }
                    },
                });

                const finishedJob = jobs.get(jobId);
                if (finishedJob) {
                    finishedJob.status = 'completed';
                    finishedJob.progress = 100;
                    finishedJob.url = `/exports/video_${jobId}.mp4`;
                }
            } catch (jobErr) {
                console.error(`[Job ${jobId}] Render failed:`, jobErr);
                const failedJob = jobs.get(jobId);
                if (failedJob) {
                    failedJob.status = 'failed';
                    failedJob.error = jobErr instanceof Error ? jobErr.message : 'Render failed';
                }
            } finally {
                if (req.file && fs.existsSync(audioPath)) {
                    try {
                        fs.unlinkSync(audioPath);
                    } catch (cleanupErr) {
                        console.warn(`[Job ${jobId}] Failed to cleanup audio upload:`, cleanupErr);
                    }
                }
            }
        })();
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to start render job' });
    }
});

app.use((err, _req, res, next) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: `Upload error: ${err.code}` });
    }
    console.error('Unhandled server error:', err);
    return res.status(500).json({ error: 'Internal server error' });
});

app.get('/render-capabilities', (_req, res) => {
    res.json(renderCapabilities);
});

app.get('/job-audio/:id', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job || !job.audioPath || !fs.existsSync(job.audioPath)) {
        return res.status(404).json({ error: 'Job audio not found' });
    }
    res.sendFile(job.audioPath);
});

app.get('/status/:id', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    res.json(job);
});

const PREVIEW_DIR = path.join(UPLOADS_DIR, 'preview');
const PREVIEW_MIME_MAP = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/ogg',
    '.flac': 'audio/flac',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
};

app.post('/preview-media', upload.single('media'), (req, res) => {
    try {
        if (!req.file || req.file.size <= 0) {
            if (req.file?.path && fs.existsSync(req.file.path)) {
                fs.unlinkSync(req.file.path);
            }
            return res.status(400).json({ error: 'Arquivo de mídia vazio (0 bytes).' });
        }

        if (!fs.existsSync(PREVIEW_DIR)) fs.mkdirSync(PREVIEW_DIR, { recursive: true });

        const origExt = path.extname(req.file.originalname || '').toLowerCase();
        const safeExt = PREVIEW_MIME_MAP[origExt] ? origExt : '.bin';
        const previewFilename = `preview_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${safeExt}`;
        const destPath = path.join(PREVIEW_DIR, previewFilename);

        fs.renameSync(req.file.path, destPath);

        // Keep only the 4 most recent preview files
        try {
            const entries = fs
                .readdirSync(PREVIEW_DIR)
                .map((name) => {
                    const fp = path.join(PREVIEW_DIR, name);
                    return { name, fp, mtime: fs.statSync(fp).mtimeMs };
                })
                .sort((a, b) => b.mtime - a.mtime);
            for (const stale of entries.slice(4)) {
                fs.unlinkSync(stale.fp);
            }
        } catch {
            // ignore cleanup race
        }

        return res.json({
            url: `/preview-media/${previewFilename}`,
            size: req.file.size,
        });
    } catch (err) {
        console.error('[preview-media] upload error:', err);
        return res.status(500).json({ error: 'Falha ao preparar stream local de preview.' });
    }
});

app.get('/preview-media/:filename', (req, res) => {
    const safeName = path.basename(String(req.params.filename || ''));
    const filePath = path.join(PREVIEW_DIR, safeName);
    if (!safeName || !fs.existsSync(filePath)) {
        return res.status(404).end();
    }

    const stat = fs.statSync(filePath);
    const total = stat.size;
    if (total <= 0) {
        return res.status(400).end();
    }

    const ext = path.extname(safeName).toLowerCase();
    const contentType = PREVIEW_MIME_MAP[ext] || 'application/octet-stream';
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');

    if (!range) {
        res.writeHead(200, {
            'Content-Length': total,
            'Content-Type': contentType,
        });
        return fs.createReadStream(filePath).pipe(res);
    }

    const match = /bytes=(\d*)-(\d*)/.exec(range);
    let start = match && match[1] ? parseInt(match[1], 10) : 0;
    let end = match && match[2] ? parseInt(match[2], 10) : total - 1;

    if (!Number.isFinite(start) || start < 0) start = 0;
    if (start >= total) start = Math.max(0, total - 1);
    if (!Number.isFinite(end) || end >= total || end < start) end = total - 1;

    const chunkSize = end - start + 1;
    res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': chunkSize,
        'Content-Type': contentType,
    });
    return fs.createReadStream(filePath, { start, end }).pipe(res);
});

if (!fs.existsSync(EXPORTS_DIR)) fs.mkdirSync(EXPORTS_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(PREVIEW_DIR)) fs.mkdirSync(PREVIEW_DIR, { recursive: true });

app.listen(PORT, () => {
    console.log(`IAmedeiros Pulse Render Server running at http://localhost:${PORT}`);
});
