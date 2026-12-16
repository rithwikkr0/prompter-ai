import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
    sourcemap: false,
    rolldownOptions: {
      output: {
        entryFileNames: 'assets/[name].js',
        assetFileNames: asset => asset.names.includes('index.css')
          ? 'assets/index.css'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
