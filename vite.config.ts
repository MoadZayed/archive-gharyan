import { frontendCsp } from "./scripts/frontend-csp";
import { BRAND } from "./shared/brand";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { fileURLToPath } from "url";
import { VitePWA } from "vite-plugin-pwa";
import { visualizer } from "rollup-plugin-visualizer";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename).replace(/\\/g, "/");

function frontendHeaders(): Plugin {
  let policy = "";
  return {
    name: "frontend-csp",
    apply: "build",
    configResolved(config) {
      policy = frontendCsp(config.env.VITE_API_URL, config.env.VITE_STORAGE_ORIGIN);
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "_headers", source: `/*\n  Content-Security-Policy: ${policy}\n` });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    frontendHeaders(),
    { name: "platform-brand", transformIndexHtml: (html) => html.replaceAll("__BRAND_NAME__", BRAND.nameAr).replaceAll("__BRAND_DESCRIPTION__", BRAND.description) },
    tailwindcss(),
    visualizer({ filename: "stats.json", template: "raw-data", gzipSize: true, brotliSize: true }),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['brand-mark.svg'],
      manifest: {
        name: BRAND.nameAr,
        short_name: BRAND.nameAr,
        description: BRAND.description,
        theme_color: '#1e40af',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [
          {
            src: BRAND.logo,
            sizes: 'any',
            type: 'image/svg+xml'
          },
          {
            src: BRAND.logo,
            sizes: 'any',
            type: 'image/svg+xml'
          },
          {
            src: BRAND.logo,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 3000000, // رفع الحد لـ 3MB لدعم ملفات الـ 3D
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ],
  root: path.resolve(__dirname, "client"),
  build: {
    outDir: path.resolve(__dirname, "dist/public"),
    emptyOutDir: true,
    target: 'esnext', // تحسين أداء جافا سكريبت الحديثة
    minify: 'esbuild', // التأكد من استخدام esbuild للضغط والسرعة
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'radix': [
            '@radix-ui/react-dialog',
            '@radix-ui/react-select',
            '@radix-ui/react-popover',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-tooltip',
          ],
          'trpc': ['@trpc/client', '@trpc/react-query'],
        }
      }
    }
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom', 
      '@trpc/react-query',
      '@tanstack/react-query',
    ],
  },
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(__dirname, "client/src") },
      { find: "@shared", replacement: path.resolve(__dirname, "shared") },
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4001",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://127.0.0.1:4001",
        changeOrigin: true,
      },
    },
  },
});
