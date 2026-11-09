import { build } from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, 'dist');

async function buildExtension() {
  await fs.rm(distDir, { recursive: true, force: true });

  // 1. Build Content Script (IIFE autonome pour compatibilité Manifest V3 universelle)
  await build({
    configFile: false,
    root: __dirname,
    build: {
      outDir: path.join(distDir, 'content'),
      emptyOutDir: false,
      lib: {
        entry: path.resolve(__dirname, 'src/content/index.ts'),
        name: 'WebArcadeContent',
        formats: ['iife'],
        fileName: () => 'index.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 2. Build Background Service Worker (ESM)
  await build({
    configFile: false,
    root: __dirname,
    build: {
      outDir: path.join(distDir, 'background'),
      emptyOutDir: false,
      lib: {
        entry: path.resolve(__dirname, 'src/background/service-worker.ts'),
        formats: ['es'],
        fileName: () => 'service-worker.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 3. Build Popup Script
  await build({
    configFile: false,
    root: __dirname,
    build: {
      outDir: path.join(distDir, 'popup'),
      emptyOutDir: false,
      lib: {
        entry: path.resolve(__dirname, 'src/popup/popup.ts'),
        formats: ['es'],
        fileName: () => 'popup.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 4. Copie manifest.json et les fichiers statiques du Popup
  await fs.copyFile(
    path.resolve(__dirname, 'manifest.json'),
    path.join(distDir, 'manifest.json')
  );
  await fs.copyFile(
    path.resolve(__dirname, 'src/popup/index.html'),
    path.join(distDir, 'popup/index.html')
  );
  await fs.copyFile(
    path.resolve(__dirname, 'src/popup/popup.css'),
    path.join(distDir, 'popup/popup.css')
  );

  console.log('✅ [WebArcade Extension] Build terminé dans extension/dist/');
}

buildExtension().catch((err) => {
  console.error(err);
  process.exit(1);
});
