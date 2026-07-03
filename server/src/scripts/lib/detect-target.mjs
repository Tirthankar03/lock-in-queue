/**
 * @param {string} text
 */
export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * @param {import('playwright').Page} page
 * @param {string} text
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('playwright').ElementHandle>}
 */
export async function waitForTargetElement(page, text, signal) {
  const source = `^${escapeRegex(text)}$`;

  const waitPromise = page.waitForFunction(
    ({ source, flags }) => {
      const re = new RegExp(source, flags);
      const normalize = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();
      const looksInteractive = (el) => {
        if (el.tagName === "BUTTON" || el.tagName === "A") return true;
        const role = el.getAttribute("role");
        if (role === "button" || role === "link") return true;
        return getComputedStyle(el).cursor === "pointer";
      };
      const isVisible = (el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return false;
        const style = getComputedStyle(el);
        return style.visibility !== "hidden" && style.display !== "none";
      };

      for (const el of document.querySelectorAll("body *")) {
        if (!re.test(normalize(el))) continue;
        const childCarriesIt = [...el.children].some((child) => re.test(normalize(child)));
        if (!childCarriesIt && isVisible(el) && looksInteractive(el)) return el;
      }
      return null;
    },
    { source, flags: "i" },
    { timeout: 0, polling: "raf" }
  );

  if (!signal) {
    const handle = await waitPromise;
    const element = handle.asElement();
    if (!element) throw new Error("Target element handle was not an element.");
    return element;
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      waitPromise.catch(() => {});
      reject(new DOMException("Aborted", "AbortError"));
    };

    if (signal.aborted) {
      onAbort();
      return;
    }

    signal.addEventListener("abort", onAbort, { once: true });

    waitPromise
      .then((handle) => {
        signal.removeEventListener("abort", onAbort);
        const element = handle.asElement();
        if (!element) {
          reject(new Error("Target element handle was not an element."));
          return;
        }
        resolve(element);
      })
      .catch((err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      });
  });
}

/**
 * @param {import('playwright').Page} page
 * @returns {{ stop: () => void }}
 */
export function startCountdownDisplay(page) {
  const countdownLocator = page.locator("p", { hasText: /^\d{2}:\d{2}$/ }).first();
  let lastLogged = "";

  const pollHandle = setInterval(async () => {
    const text = await countdownLocator.textContent().catch(() => null);
    if (text && text !== lastLogged) {
      lastLogged = text;
      process.stdout.write(`\rCountdown: ${text}   `);
    }
  }, 1000);

  return {
    stop: () => clearInterval(pollHandle),
  };
}
