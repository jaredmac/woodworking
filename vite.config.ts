import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const geminiKey = env.VITE_GEMINI_API_KEY || env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';

  return {
    base: mode === 'production' ? '/woodworking/' : '/',
    plugins: [react()],
    define: {
      '__GEMINI_API_KEY__': JSON.stringify(geminiKey),
    },
    server: {
      port: 5173,
      host: true
    }
  };
});
