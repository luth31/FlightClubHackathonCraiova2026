import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative, extname, sep } from 'node:path';

// Serve/package the existing standalone demo without changing its source or UI.
const operationsRoot = fileURLToPath(new URL('../docs/demo/flight-ops', import.meta.url));
const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
export default defineConfig({
  plugins: [react(), {
    name: 'existing-operations-demo',
    configureServer(server) {
      server.middlewares.use('/operations', (request, response, next) => {
        try {
          const requested = decodeURIComponent((request.url || '/').split('?')[0]);
          const path = resolve(operationsRoot, '.' + (requested === '/' || requested === '' ? '/index.html' : requested));
          if (!path.startsWith(operationsRoot + sep) || !statSync(path).isFile()) return next();
          response.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
          response.end(readFileSync(path));
        } catch { next(); }
      });
    },
    generateBundle() {
      const visit = (folder: string) => {
        for (const entry of readdirSync(folder, { withFileTypes: true })) {
          const path = resolve(folder, entry.name);
          if (entry.isDirectory()) { if (entry.name === 'assets') visit(path); }
          else if (folder !== operationsRoot || ['index.html', 'styles.css', 'app.js'].includes(entry.name)) {
            this.emitFile({ type: 'asset', fileName: 'operations/' + relative(operationsRoot, path).split(sep).join('/'), source: readFileSync(path) });
          }
        }
      };
      visit(operationsRoot);
    },
  }],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, proxy: { '/api': process.env.AERODESK_API_TARGET || 'http://127.0.0.1:8000' } },
});
