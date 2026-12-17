import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const isGas = mode === 'gas';
  const isGh = mode === 'ghpages';
  return {
    base: isGh ? '/p4030-site2-daily-report/' : '/',
    plugins: [react(), tailwindcss(), ...(isGas ? [viteSingleFile()] : [])],
    build: {
      outDir: isGas ? 'dist-gas' : isGh ? 'dist-gh' : 'dist',
      assetsInlineLimit: isGas ? 100000000 : undefined,
      target: 'esnext',
      minify: 'terser',
    },
  };
});
