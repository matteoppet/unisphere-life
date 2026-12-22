import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || '.', './src'),
      },
    },
    build: {
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: path.resolve(import.meta.dirname || '.', 'index.html'),
          login: path.resolve(import.meta.dirname || '.', 'pages/login.html'),
          privacy: path.resolve(import.meta.dirname || '.', 'pages/privacy.html'),
          terms: path.resolve(import.meta.dirname || '.', 'pages/terms.html'),
          dashboard: path.resolve(import.meta.dirname || '.', 'pages/dashboard.html'),
          courses: path.resolve(import.meta.dirname || '.', 'pages/courses.html'),
          logs: path.resolve(import.meta.dirname || '.', 'pages/logs.html'),
          assignments: path.resolve(import.meta.dirname || '.', 'pages/assignments.html'),
          squads: path.resolve(import.meta.dirname || '.', 'pages/squads.html'),
          settings: path.resolve(import.meta.dirname || '.', 'pages/settings.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,key}',
          '**/.git/**',
          'firestore.rules',
          'server.ts',
          'vercel.json',
          'package.json',
          'bun.lock',
          'tsconfig.json',
          'firebase-blueprint.json',
          'firebase-applet-config.json',
        ],
      },
    },
  };
});
