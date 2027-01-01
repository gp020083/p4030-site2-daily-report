import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const componentStubPath = path.resolve(__dirname, 'src/components/PrivateFeatureStub.tsx');
const utilStubPath = path.resolve(__dirname, 'src/utils/privateUtilsStub.ts');
const srcRootNormalized = path.resolve(__dirname, 'src').replace(/\\/g, '/').toLowerCase();

const RESTRICTED_COMPONENT_NAMES = new Set([
  'BlowCountPanel',
  'PreboreCalcPanel',
  'BlowcountSuggestionsModal',
  'PrivateOpsDashboard',
]);

const RESTRICTED_UTIL_NAMES = new Set([
  'blowcountDailySync',
  'opsAnalytics',
]);

function stripAerialForPublicBuild(outDir: string): Plugin {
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

function stampSwCacheVersionPlugin(outDir: string): Plugin {
  return {
    name: 'stamp-sw-cache-version',
    closeBundle() {
      const swPath = path.resolve(__dirname, outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = [
        now.getUTCFullYear(),
        pad(now.getUTCMonth() + 1),
        pad(now.getUTCDate()),
        pad(now.getUTCHours()),
        pad(now.getUTCMinutes()),
        pad(now.getUTCSeconds()),
      ].join('');
      const raw = fs.readFileSync(swPath, 'utf8');
      const next = raw.replace(
        /const CACHE_VERSION = '[^']+';/,
        `const CACHE_VERSION = 'p4030-s2-v${stamp}';`
      );
      if (next !== raw) {
        fs.writeFileSync(swPath, next, 'utf8');
      }
    },
  };
}

function restrictedPrivateAliasPlugin(): Plugin {
  return {
    name: 'restricted-private-alias',
    enforce: 'pre',
    resolveId(source, importer) {
      const cleanSource = source.split('?')[0];
      let resolvedPath = '';
      if (cleanSource.startsWith('.') && importer) {
        const cleanImporter = importer.split('?')[0];
        resolvedPath = path.resolve(path.dirname(cleanImporter), cleanSource);
      } else if (path.isAbsolute(cleanSource)) {
        resolvedPath = path.resolve(cleanSource);
      }

      if (resolvedPath) {
        const normalized = resolvedPath.replace(/\\/g, '/').toLowerCase();
        if (normalized.startsWith(srcRootNormalized + '/')) {
          const rel = normalized.slice(srcRootNormalized.length + 1);
          const compMatch = rel.match(/^components\/([^/]+?)(?:\.(?:ts|tsx))?$/i);
          if (compMatch) {
            const rawBase = path.basename(resolvedPath).replace(/\.(?:ts|tsx)$/i, '');
            if (RESTRICTED_COMPONENT_NAMES.has(rawBase)) {
              return componentStubPath;
            }
          }
          const utilMatch = rel.match(/^utils\/([^/]+?)(?:\.(?:ts|tsx))?$/i);
          if (utilMatch) {
            const rawBase = path.basename(resolvedPath).replace(/\.(?:ts|tsx)$/i, '');
            if (RESTRICTED_UTIL_NAMES.has(rawBase)) {
              return utilStubPath;
            }
          }
        }
      }

      return null;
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
      ...(isRestricted ? [restrictedPrivateAliasPlugin()] : []),
      react(),
      tailwindcss(),
      ...(isGas ? [viteSingleFile()] : [stampSwCacheVersionPlugin(outDir)]),
      ...(isRestricted ? [stripAerialForPublicBuild(outDir)] : []),
    ],
    define: {
      'import.meta.env.VITE_READONLY_PORTAL': JSON.stringify(isVercelPublic ? '1' : '0'),
      'import.meta.env.VITE_COLLEAGUE_DRAFT': JSON.stringify(isColleague ? '1' : '0'),
    },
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
        : {
            output: {
              manualChunks(id: string) {
                if (!id.includes('node_modules')) return undefined;
                const normalized = id.replace(/\\/g, '/');
                if (
                  normalized.includes('/node_modules/react/') ||
                  normalized.includes('/node_modules/react-dom/') ||
                  normalized.includes('/node_modules/scheduler/')
                ) {
                  return 'vendor-react';
                }
                if (
                  normalized.includes('/node_modules/motion/') ||
                  normalized.includes('/node_modules/framer-motion/') ||
                  normalized.includes('/node_modules/pulsoicon-react/') ||
                  normalized.includes('/node_modules/pulsoicon-core/')
                ) {
                  return 'vendor-ui';
                }
                return undefined;
              },
            },
          },
    },
  };
});
