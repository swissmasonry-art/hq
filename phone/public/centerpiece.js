import { createMascot } from './clawd-center.js';

export function createCenterpiece(canvas, getAmp) {
  const stage = canvas.parentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mascot = createMascot(canvas, getAmp, reduced);
  let center, corner, side = false, at;
  let visible = !document.hidden;

  function place(nextSide) {
    const glide = side !== nextSide;
    side = nextSide;
    const spot = side ? corner : center;
    if (!spot) return;
    const scale = Math.max(1, Math.floor(spot.r * 1.24 / 16));
    const x = Math.round(spot.x), y = Math.round(spot.y);
    if (at?.x === x && at?.y === y && at.scale === scale) return;
    stage.classList.toggle('gliding', Boolean(at && glide));
    if (at && glide) mascot.glide();
    at = { x, y, scale };
    // Keep the canvas at its native size. The compositor moves and scales the same pixel surface.
    stage.style.transform = `translate(${x - 12}px, ${y - 12}px) scale(${scale})`;
    stage.classList.add('placed');
  }

  function syncActivity() {
    const active = visible && Boolean(at);
    stage.classList.toggle('moving', active);
    mascot.setActive(active);
  }

  return {
    ...mascot,
    setPlaces(home, chat, nextSide = side) {
      center = home;
      corner = chat;
      place(nextSide);
      syncActivity();
    },
    setSide: place,
    setVisible(on) {
      visible = on;
      syncActivity();
    },
    debug: () => ({ ...mascot.debug(), x: at?.x, y: at?.y, reduced: reduced.matches, side: Number(side) }),
  };
}
