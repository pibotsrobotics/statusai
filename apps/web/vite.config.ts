import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Manual vendor chunking — keeps the heavy/route-specific stuff out of
        // the shared shell bundle so the dashboard doesn't pay for FullCalendar.
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('@fullcalendar')) return 'fullcalendar'
          if (id.includes('@radix-ui')) return 'radix'
          if (id.includes('@tanstack')) return 'tanstack-query'
          if (id.includes('lucide-react')) return 'icons'
          if (id.includes('cmdk') || id.includes('sonner')) return 'ui'
          if (
            /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)
          ) {
            return 'react-vendor'
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3099',
        changeOrigin: true,
        credentials: true,
      },
      // /health is registered on the API without a prefix; proxy it so the
      // connection-status hook can probe it through the dev server. Without
      // this, vite's SPA fallback returns the index HTML and the probe
      // incorrectly reports the server as "live."
      '/health': {
        target: 'http://localhost:3099',
        changeOrigin: true,
      },
    },
  },
})
