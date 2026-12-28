import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const stubPath = path.resolve(__dirname, 'src/components/PrivateFeatureStub.tsx');

function stripAerialForPublicBuild(outDir: string) {
  return {
    name: 'strip-aerial-for-public',
    closeBundle() {
      const aerialDir = path.resolve(__dirname, outDir, 'aerial');
      if (fs.existsSync(aerialDir)) {
        fs.rmSync(aerialDir, { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const isGas = mode === 'gas';
  const isGh = mode === 'ghpages';
  const isVercelPublic = mode === 'vercelpublic';
  const isColleague = mode === 'colleague';
  const isRestricted = isVercelPublic || isColleague;
  const outDir = isGas
    ? 'dist-gas'
    : isGh
      ? 'dist-gh'
      : isVercelPublic
        ? 'dist-vercel-public'
        : isColleague
          ? 'dist-vercel-colleague'
          : 'dist';
  return {
    base: isGh ? '/p4030-site2-daily-report/' : '/',
    plugins: [
      react(),
      tailwindcss(),
      ...(isGas ? [viteSingleFile()] : []),
      ...(isRestricted ? [stripAerialForPublicBuild(outDir)] : []),
    ],
    resolve: isRestricted
      ? {
          alias: [
            { find: /^\.\/components\/BlowCountPanel$/, replacement: stubPath },
            { find: /^\.\/components\/PreboreCalcPanel$/, replacement: stubPath },
            { find: /^\.\/components\/BlowcountSuggestionsModal$/, replacement: stubPath },
            { find: /^\.\/utils\/blowcountDailySync$/, replacement: stubPath },
            { find: path.resolve(__dirname, 'src/components/BlowCountPanel'), replacement: stubPath },
            { find: path.resolve(__dirname, 'src/components/PreboreCalcPanel'), replacement: stubPath },
            { find: path.resolve(__dirname, 'src/components/BlowcountSuggestionsModal'), replacement: stubPath },
            { find: path.resolve(__dirname, 'src/utils/blowcountDailySync'), replacement: stubPath },
          ],
        }
      : undefined,
    define: isVercelPublic
      ? { 'import.meta.env.VITE_READONLY_PORTAL': JSON.stringify('1') }
      : isColleague
        ? { 'import.meta.env.VITE_COLLEAGUE_DRAFT': JSON.stringify('1') }
        : undefined,
    build: {
      outDir,
      copyPublicDir: !isGas,
      assetsInlineLimit: isGas ? 100000000 : undefined,
      target: 'esnext',
      minify: 'terser',
      rollupOptions: isGas
        ? {
            output: {
              inlineDynamicImports: true,
            },
          }
        : undefined,
    },
  };
});
