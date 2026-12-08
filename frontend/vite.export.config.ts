import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// The report as one file. This builds the read view on its own into
// dist/export/report.js and report.css, one script and one sheet with
// every asset inlined; the server writes both into the exported document
// next to the report's data.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  publicDir: false,
  build: {
    outDir: 'dist/export',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/export/main.tsx'),
      output: { format: 'iife', inlineDynamicImports: true, entryFileNames: 'report.js', assetFileNames: 'report[extname]' },
    },
  },
})
