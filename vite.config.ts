import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const isGas = mode === 'gas';
  const isGh = mode === 'ghpages';
  const isVercelPublic = mode === 'vercelpublic';
  return {
    base: isGh ? '/p4030-site2-daily-report/' : '/',
    plugins: [react(), tailwindcss(), ...(isGas ? [viteSingleFile()] : [])],
    define: isVercelPublic
      ? { 'import.meta.env.VITE_READONLY_PORTAL': JSON.stringify('1') }
      : undefined,
    build: {
      outDir: isGas ? 'dist-gas' : isGh ? 'dist-gh' : isVercelPublic ? 'dist-vercel-public' : 'dist',
      copyPublicDir: !isGas,
      assetsInlineLimit: isGas ? 100000000 : undefined,
      target: 'esnext',
      minify: 'terser',
    },
  };
});
