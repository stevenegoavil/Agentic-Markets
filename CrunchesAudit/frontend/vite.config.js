import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// The Tachi daemon is called through same-origin /rpc so the browser never needs CORS.
// Dev: proxied here. Production: vercel.json rewrites /rpc/* to the same host.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
    dedupe: ['react', 'react-dom'],
  },
  server: {
    proxy: {
      '/rpc': {
        target: 'https://rpc-signet.tachibtc.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/rpc/, ''),
      },
    },
  },
})
