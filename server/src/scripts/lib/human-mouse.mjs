/** @typedef {{ x: number, y: number }} Point */

const lastPosByPage = new WeakMap();

function cubicBezier(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return {
    x: mt ** 3 * p0.x + 3 * mt ** 2 * t * p1.x + 3 * mt * t ** 2 * p2.x + t ** 3 * p3.x,
    y: mt ** 3 * p0.y + 3 * mt ** 2 * t * p1.y + 3 * mt * t ** 2 * p2.y + t ** 3 * p3.y,
  };
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * @param {import('playwright').Page} page
 * @returns {Promise<Point>}
 */
export async function getMousePosition(page) {
  const tracked = lastPosByPage.get(page);
  if (tracked) return { ...tracked };

  const pos = await page
    .evaluate(() => ({
      x: window.__watchBookingMouseX ?? window.innerWidth / 2,
      y: window.__watchBookingMouseY ?? window.innerHeight / 2,
    }))
    .catch(() => ({ x: 640, y: 360 }));

  lastPosByPage.set(page, pos);
  return { ...pos };
}

/**
 * @param {import('playwright').Page} page
 * @param {Point} pos
 */
function setMousePosition(page, pos) {
  lastPosByPage.set(page, { x: pos.x, y: pos.y });
}

/**
 * @param {import('playwright').Page} page
 * @param {Point} from
 * @param {Point} to
 * @param {{ overshoot?: boolean }} [opts]
 */
export async function humanMouseMove(page, from, to, opts = {}) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(20, Math.min(90, Math.round(dist / 6)));
  const bow = (Math.random() - 0.5) * Math.max(60, dist * 0.25);
  const ctrl1 = { x: from.x + (to.x - from.x) * 0.33 + bow, y: from.y + (to.y - from.y) * 0.33 - bow };
  const ctrl2 = { x: from.x + (to.x - from.x) * 0.66 - bow, y: from.y + (to.y - from.y) * 0.66 + bow };

  let destination = to;
  if (opts.overshoot !== false && dist > 40 && Math.random() < 0.85) {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const overshootDist = randomBetween(5, 15);
    destination = {
      x: to.x + Math.cos(angle) * overshootDist,
      y: to.y + Math.sin(angle) * overshootDist,
    };
  }

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const eased = easeInOut(t);
    const { x, y } = cubicBezier(from, ctrl1, ctrl2, destination, eased);
    const jitterX = x + (Math.random() - 0.5) * 1.5;
    const jitterY = y + (Math.random() - 0.5) * 1.5;
    await page.mouse.move(jitterX, jitterY);
    setMousePosition(page, { x: jitterX, y: jitterY });
    await page.waitForTimeout(4 + Math.random() * 10 + dist / 500);
  }

  if (destination !== to) {
    await page.waitForTimeout(randomBetween(30, 80));
    await humanMouseMove(page, destination, to, { overshoot: false });
    return;
  }

  await page.mouse.move(to.x, to.y);
  setMousePosition(page, to);
}

/**
 * Small drift near target before clicking.
 * @param {import('playwright').Page} page
 * @param {Point} near
 */
export async function hoverDrift(page, near) {
  const driftCount = 2 + Math.floor(Math.random() * 3);
  let current = await getMousePosition(page);
  for (let i = 0; i < driftCount; i++) {
    const target = {
      x: near.x + randomBetween(-8, 8),
      y: near.y + randomBetween(-8, 8),
    };
    await humanMouseMove(page, current, target, { overshoot: false });
    current = target;
    await page.waitForTimeout(randomBetween(20, 60));
  }
  await page.waitForTimeout(randomBetween(100, 300));
}

/**
 * @param {import('playwright').Page} page
 * @param {import('playwright').ElementHandle} element
 * @returns {Promise<import('playwright').BoundingBox | null>}
 */
export async function scrollIntoViewAndMeasure(page, element) {
  await element.evaluate((el) => {
    el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  });
  await page.waitForTimeout(300 + Math.random() * 200);
  return element.boundingBox();
}

/**
 * @param {import('playwright').Page} page
 */
export async function idleFidgetMove(page) {
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  const from = await getMousePosition(page);
  const to = {
    x: Math.max(20, Math.min(viewport.width - 20, from.x + randomBetween(-80, 80))),
    y: Math.max(20, Math.min(viewport.height - 20, from.y + randomBetween(-60, 60))),
  };
  await humanMouseMove(page, from, to, { overshoot: false });
}

/**
 * @param {import('playwright').Page} page
 * @param {() => void} [onAbort]
 * @returns {{ stop: () => void }}
 */
export function startIdleMovement(page, onAbort) {
  let stopped = false;
  let timer = null;

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(async () => {
      if (stopped) return;
      try {
        await idleFidgetMove(page);
      } catch {
        // page may have closed
      }
      schedule();
    }, randomBetween(8000, 20000));
  };

  schedule();
  return {
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      onAbort?.();
    },
  };
}

/**
 * @param {import('playwright').Page} page
 * @param {import('playwright').ElementHandle} element
 * @param {{ label?: string }} [opts]
 */
export async function humanClickElement(page, element, opts = {}) {
  let box = await element.boundingBox();
  if (!box) {
    box = await scrollIntoViewAndMeasure(page, element);
  }
  if (!box) {
    console.warn("Could not get bounding box for target element.");
    return false;
  }

  const target = {
    x: box.x + box.width * (0.35 + Math.random() * 0.3),
    y: box.y + box.height * (0.35 + Math.random() * 0.3),
  };

  const label = opts.label ?? "target";
  console.log(`Moving mouse to ${label} (${Math.round(target.x)}, ${Math.round(target.y)})...`);

  const from = await getMousePosition(page);
  await humanMouseMove(page, from, target);
  await hoverDrift(page, target);

  if (Math.random() < 0.04) {
    await page.waitForTimeout(randomBetween(80, 180));
    await humanMouseMove(page, target, {
      x: target.x + randomBetween(-4, 4),
      y: target.y + randomBetween(-4, 4),
    }, { overshoot: false });
  }

  await page.waitForTimeout(randomBetween(80, 120));
  await page.mouse.down();
  await page.waitForTimeout(randomBetween(40, 100));
  await page.mouse.up();
  console.log(`Clicked ${label}.`);
  return true;
}

/** Track mouse position in-page for more realistic starting points. */
export const MOUSE_TRACKER_INIT_SCRIPT = `
  if (!window.__watchBookingMouseInstalled) {
    window.__watchBookingMouseInstalled = true;
    window.__watchBookingMouseX = window.innerWidth / 2;
    window.__watchBookingMouseY = window.innerHeight / 2;
    document.addEventListener('mousemove', (e) => {
      window.__watchBookingMouseX = e.clientX;
      window.__watchBookingMouseY = e.clientY;
    }, { passive: true });
  }
`;
