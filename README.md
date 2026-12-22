# shivam.app

A scroll film. Every slab in it is one of 1,794 real Codeforces submissions.

```
npm install
npm run dev        # http://localhost:4178
npm run build      # type check, then dist/
npm run preview    # http://localhost:4179
npx vite preview --host   # same, reachable from a phone on the same wifi
```

**New resume:** replace `public/RESUME_SHIVAM_HIPPALGAVE.pdf` (keep the name) and push. The build redraws `/resume` from it.
If the PDF is missing or broken the build stops, and the live site stays as it was.

**New submissions data:** `npm run data`, then check the numbers in `index.html`.

**Links and projects:** plain HTML in `index.html`, near the bottom.

Hosting: static files from `dist/`. `vercel.json` sets clean urls, `/cv` and `/resume.pdf` redirects, headers and asset caching.
Add `?debug` to the address to get `window.__film` in the console; `?tier=0..3` forces a quality level.
`/phone.html?t=0,5.64,8.65` (dev only) shows phone frames side by side.
Film time T = chapter + progress: 0 title, 1 to 8 tests, 9 credits. Cameras and colours: `src/film/timeline.ts`. Shapes: `states.ts`. Shading: `shaders.ts`. Music: `src/audio.ts`.
