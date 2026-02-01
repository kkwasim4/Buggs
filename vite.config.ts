import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  define: {
    // Memastikan process.env terdefinisi dengan benar untuk penggunaan di browser
    'process.env': {
      API_KEY: JSON.stringify(process.env.API_KEY || ''),
      APP_PASSWORD: JSON.stringify(process.env.APP_PASSWORD || ''),
      NODE_ENV: JSON.stringify(process.env.NODE_ENV || 'production')
    },
    // Dukungan shorthand untuk kompatibilitas kode lama
    'process.env.API_KEY': JSON.stringify(process.env.API_KEY || ''),
    'process.env.APP_PASSWORD': JSON.stringify(process.env.APP_PASSWORD || ''),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false
  }
});