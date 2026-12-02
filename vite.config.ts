import { defineConfig } from 'vite';
import { resolve } from 'path';
import { copyFileSync, mkdirSync, existsSync } from 'fs';

function copyPdfWorkerPlugin() {
  return {
    name: 'copy-pdf-worker',
    closeBundle() {
      const outDir = resolve(__dirname, 'dist');
      const workerSrc = resolve(__dirname, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
      const workerDestDir = resolve(outDir, 'assets');
      if (!existsSync(workerDestDir)) {
        mkdirSync(workerDestDir, { recursive: true });
      }
      copyFileSync(workerSrc, resolve(workerDestDir, 'pdf.worker.min.mjs'));
    }
  };
}

export default defineConfig({
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'src/popup/popup.html'),
        studio: resolve(__dirname, 'src/studio/studio.html'),
        'service-worker': resolve(__dirname, 'src/background/service-worker.ts')
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'service-worker') {
            return 'service-worker.js';
          }
          return 'assets/[name]-[hash].js';
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  },
  plugins: [copyPdfWorkerPlugin()]
});
