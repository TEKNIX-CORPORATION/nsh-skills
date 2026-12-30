/* What all eight previews share: the theme and the replay that the page around them asks for, and one set of icons. */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  plus: "M12 5v14M5 12h14", minus: "M5 12h14", check: "M5 12.5l4.5 4.5L19 7.5", close: "M6 6l12 12M18 6L6 18",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1.2-3.6 4-5 7.5-5s6.3 1.4 7.5 5",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100",
  chart: "M5 20V11M12 20V4M19 20v-6", bell: "M6 16V11a6 6 0 1 1 12 0v5l1.500 2h-15zM10 21h4",
  arrow: "M5 12h14M13 6l6 6-6 6", back: "M19 12H5M11 6l-6 6 6 6", up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6",
  play: "M7 4.500v15l12-7.500z", pause: "M8 5v14M16 5v14", next: "M6 5v14l10-7zM19 5v14", prev: "M18 5v14L8 12zM5 5v14",
  heart: "M12 20S4 15 4 9.500A4.200 4.200 0 0 1 12 7.500 4.200 4.200 0 0 1 20 9.500C20 15 12 20 12 20z",
  book: "M5 5.500A2.500 2.500 0 0 1 7.500 3H19v15H7.500A2.500 2.500 0 0 0 5 20.500zM5 20.500A2.500 2.500 0 0 0 7.500 21H19v-3", bag: "M5 8h14l-1 12H6zM9 8V6.500a3 3 0 0 1 6 0V8",
  truck: "M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 19a1.800 1.800 0 1 0 0-3.600A1.800 1.800 0 0 0 7 19zM17.500 19a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600z",
  card: "M3 6h18v12H3zM3 10h18", swap: "M4 8h14l-4-4M20 16H6l4 4", speaker: "M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6", star: "M12 3.500l2.600 5.500 6 .8-4.400 4.200 1.100 6L12 17.100 6.700 20l1.100-6L3.400 9.800l6-.8z",
};
const icon = (name, size = 20) => `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
const root = document.documentElement;
const calm = () => root.classList.contains("calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
let paint = () => {};
/** Draws the look; the page around it may ask for that again, to see the motion once more. */
function look(render) { paint = render; render(); parent.postMessage({ ready: true }, "*"); }
addEventListener("message", ({ data }) => {
  if (!data || typeof data !== "object") return;
  if (data.theme === "light" || data.theme === "dark") { root.dataset.theme = data.theme; dispatchEvent(new Event("theme")); }
  if (typeof data.calm === "boolean") root.classList.toggle("calm", data.calm);
  if (data.replay) paint();
});
/** Moves a number to another one in `ms`, along `ease`. */
function tween(from, to, ms, step, ease = (t) => 1 - (1 - t) ** 4) {
  if (calm()) return step(to);
  const begin = performance.now();
  const tick = (now) => { const t = Math.min(1, (now - begin) / ms); step(from + (to - from) * ease(t)); if (t < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
/** One popup for all: a press outside and Escape close it. */
function popup(html) {
  const box = document.createElement("dialog");
  box.innerHTML = html;
  document.body.append(box);
  box.addEventListener("click", (event) => { if (event.target === box || event.target.closest("[data-close]")) box.close(); });
  box.addEventListener("close", () => box.remove());
  box.showModal();
  return box;
}
const money = (value) => value.toLocaleString("vi-VN");
