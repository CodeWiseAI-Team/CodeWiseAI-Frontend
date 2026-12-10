import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Tarayıcı her iki ortamda da aynı göreli yolu kullanır.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/cw-api/': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
        rewrite: path => path.slice('/cw-api'.length),
      },
    },
  },
});
