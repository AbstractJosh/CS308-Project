import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development every /api call is forwarded to the Express backend; ws: true also
    // forwards the live chat's Socket.IO connection at /api/socket.io (SCRUM-123).
    proxy: { '/api': { target: 'http://localhost:4000', ws: true } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './tests/setup.js',
    include: ['tests/**/*.test.{js,jsx}'],
  },
});
