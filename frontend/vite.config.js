import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  appType: 'spa',
  server: { proxy: { '/api': 'http://localhost:4000', '/uploads': 'http://localhost:4000' } }
});
