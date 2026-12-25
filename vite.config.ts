import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const target = process.env.VITE_BACKEND_URL || 'http://localhost:1313';

export default defineConfig({
    plugins: [react()],
    server: {
        host: true,
        port: 1212,
        proxy: {
            '/render': { target, changeOrigin: true },
            '/exports': { target, changeOrigin: true },
            '/uploads': { target, changeOrigin: true },
            '/status': { target, changeOrigin: true },
            '/render-capabilities': { target, changeOrigin: true },
            '/transcribe': { target, changeOrigin: true },
            '/transcribe-status': { target, changeOrigin: true },
            '/preview-media': { target, changeOrigin: true },
            '/media': { target, changeOrigin: true },
        },
    },
});
