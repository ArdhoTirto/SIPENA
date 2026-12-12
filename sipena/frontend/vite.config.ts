import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Saat development, request /api diteruskan ke backend FastAPI (port 8000)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:8000' },
  },
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
});
