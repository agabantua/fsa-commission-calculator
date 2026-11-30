/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves a project site from /<repository-name>/, so assets must be
// repository-relative. Override with VITE_BASE_PATH (e.g. "/") for other hosts.
const base = process.env.VITE_BASE_PATH ?? '/fsa-commission-calculator/'

export default defineConfig({
  plugins: [react()],
  base,
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
