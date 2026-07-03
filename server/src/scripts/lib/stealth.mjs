/** Init script injected into every page/context to reduce automation signals. */
export const STEALTH_INIT_SCRIPT = `
(() => {
  if (window.__watchBookingStealthInstalled) return;
  window.__watchBookingStealthInstalled = true;

  try {
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined,
      configurable: true,
    });
  } catch {
    // ignore
  }

  if (!window.chrome) {
    window.chrome = {};
  }
  if (!window.chrome.runtime) {
    window.chrome.runtime = {};
  }

  if (navigator.plugins && navigator.plugins.length === 0) {
    try {
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
        configurable: true,
      });
    } catch {
      // ignore
    }
  }

  if (!navigator.languages || navigator.languages.length === 0) {
    try {
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
        configurable: true,
      });
    } catch {
      // ignore
    }
  }

  const originalQuery = window.navigator.permissions?.query?.bind(window.navigator.permissions);
  if (originalQuery) {
    window.navigator.permissions.query = (parameters) =>
      parameters.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission })
        : originalQuery(parameters);
  }
})();
`;

/**
 * @param {import('playwright').BrowserContext} context
 * @param {import('playwright').Page[]} pages
 * @param {string} mouseTrackerScript
 */
export async function applyStealth(context, pages, mouseTrackerScript) {
  await context.addInitScript(mouseTrackerScript);
  await context.addInitScript(STEALTH_INIT_SCRIPT);

  for (const page of pages) {
    await page.addInitScript(mouseTrackerScript).catch(() => {});
    await page.addInitScript(STEALTH_INIT_SCRIPT).catch(() => {});
  }
}
