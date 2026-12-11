import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const target =
    mode === 'local-live'
      ? 'http://127.0.0.1:3200'
      : mode === 'remote-live'
        ? 'https://api.evakuaksi.my.id'
        : 'http://127.0.0.1:3201'

  return {
    plugins: [react(), tailwindcss()],

    server: {
      host: '127.0.0.1',
      port: 5183,
      strictPort: true,

      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          secure: true,
        },
      },
    },

    preview: {
      host: '127.0.0.1',
      port: 4183,
      strictPort: true,
      proxy: {},
    },
  }
})
