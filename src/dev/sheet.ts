/** Dev only: draw many film times into one contact sheet, at any size, without scrolling. */
import type { World } from '../film/world';
export function sheet(world: World, times: number[], cols = 3, cell = 480) {
  document.querySelector('#sheet')?.remove();
  const src = world.renderer.domElement, ch = Math.round((cell * src.height) / src.width), c = document.createElement('canvas');
  c.id = 'sheet'; c.width = cols * cell; c.height = Math.ceil(times.length / cols) * ch;
  c.style.cssText = 'position:fixed;inset:0;margin:auto;z-index:99;max-width:100vw;max-height:100vh;background:#fff';
  const g = c.getContext('2d')!; g.font = '600 15px sans-serif';
  times.forEach((T, i) => {
    for (let k = 0; k < 4; k++) world.render(T, 12 + k * 0.5, 0.5, { beat: 0, still: false, fade: 1 });
    const x = (i % cols) * cell, y = Math.floor(i / cols) * ch;
    g.drawImage(src, x, y, cell, ch); g.fillStyle = '#fff'; g.fillText(`T ${T}`, x + 8, y + 18);
  });
  document.body.append(c);
  return `${c.width}x${c.height}`;
}
