import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 相对基址：构建产物可放到任意静态目录 / 子路径下托管。
// 多页入口：校样台 / 与沿缝检查 /seam.html。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'esnext',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        seam: new URL('./seam.html', import.meta.url).pathname,
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
