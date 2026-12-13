/**
 * Bundles the `shurikly` command line to out/cli/shurikly.js (CommonJS, Node 20+). Dependencies stay
 * external and load from node_modules, like the app's main process. Run with `npm run build:cli`.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string
}

export default defineConfig({
  // Nothing to style; don't load the app's PostCSS config.
  css: { postcss: {} },
  define: {
    __SHURIKLY_VERSION__: JSON.stringify(pkg.version)
  },
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'shared'),
      '@main': resolve(__dirname, 'electron/main')
    }
  },
  build: {
    ssr: resolve(__dirname, 'cli/index.ts'),
    outDir: resolve(__dirname, 'out/cli'),
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    sourcemap: false,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        format: 'cjs',
        entryFileNames: 'shurikly.js',
        banner: '#!/usr/bin/env node'
      }
    }
  }
})
