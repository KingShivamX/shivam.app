import { defineConfig } from 'vite';
import { writeFileSync } from 'node:fs';
import { resume } from './scripts/resume.mjs';

/** Dev only: the page can hand rendered pictures (share image, icons) back to public/. */
const save = {
  name: 'save-picture', apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__save', (req, res) => {
      const name = (req.url ?? '').slice(1), parts = [];
      if (req.method !== 'POST' || !/^(og\.jpg|favicon-48\.png|apple-touch-icon\.png|sheet\.jpg)$/.test(name)) { res.statusCode = 400; return res.end(); }
      req.on('data', (d) => parts.push(d)); req.on('end', () => { writeFileSync(new URL(name === 'sheet.jpg' ? './node_modules/.cache/sheet.jpg' : `./public/${name}`, import.meta.url), Buffer.concat(parts)); res.end('saved'); });
    });
  },
};
export default defineConfig({
  plugins: [save, resume()],
  build: { target: 'es2022', modulePreload: { polyfill: false }, chunkSizeWarningLimit: 900, rollupOptions: { input: ['index.html', 'resume.html', '404.html'] } },
  server: { port: 4178, strictPort: true },
});
