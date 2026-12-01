import { JSDOM } from "jsdom";

import { renderReaderHtml } from "../reader";
import { READER_PREFS_STORAGE_KEY } from "../readerTypography";

const renderSampleDom = (savedPrefs?: Record<string, unknown>): JSDOM => {
  const html = renderReaderHtml({
    title: "Lesbarer Artikel",
    domain: "example.com",
    originalUrl: "https://example.com/article",
    contentHtml:
      "<p>Lesen macht mit guten Abständen und klarer Übersicht viel mehr Spaß.</p>" +
      "<p>Inline <code>const x = 42;</code> bleibt unverändert.</p>" +
      "<pre><code>function demo() { return true; }</code></pre>",
    readingTimeMinutes: 3,
  });

  return new JSDOM(html, {
    url: "https://tldr.example.com/reader?url=https%3A%2F%2Fexample.com%2Farticle",
    runScripts: "dangerously",
    beforeParse: (window) => {
      if (savedPrefs) {
        window.localStorage.setItem(
          READER_PREFS_STORAGE_KEY,
          JSON.stringify(savedPrefs),
        );
      }
      // Polyfill matchMedia and fetch for JSDOM
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: () => {
          return { matches: false };
        },
      });
      Object.defineProperty(window, "fetch", {
        writable: true,
        value: () =>
          Promise.resolve({
            ok: true,
            json: () => Promise.resolve({}),
          }),
      });
    },
  });
};

describe("Reader typography & reading aids", () => {
  it("applies effortless defaults before interaction", () => {
    const dom = renderSampleDom();
    const { document } = dom.window;
    const root = document.documentElement;

    expect(root.dataset.readerFont).toBe("lexend");
    expect(root.dataset.readerSpacing).toBe("relaxed");
    expect(root.dataset.readerWidth).toBe("normal");
    expect(root.dataset.readerTheme).toBe("dark");
    expect(root.dataset.readerBionic).toBe("off");
    expect(root.dataset.readerFocus).toBe("off");
    expect(root.style.getPropertyValue("--reader-font-size")).toBe("19px");
    expect(document.getElementById("typo-size-val")?.textContent).toBe("19 px");
  });

  it("restores saved preferences from localStorage", () => {
    const dom = renderSampleDom({
      font: "literata",
      size: 23,
      spacing: "airy",
      width: "narrow",
      theme: "paper",
      bionic: true,
      focus: true,
    });
    const { document } = dom.window;
    const root = document.documentElement;

    expect(root.dataset.readerFont).toBe("literata");
    expect(root.dataset.readerSpacing).toBe("airy");
    expect(root.dataset.readerWidth).toBe("narrow");
    expect(root.dataset.readerTheme).toBe("paper");
    expect(root.dataset.readerBionic).toBe("on");
    expect(root.dataset.readerFocus).toBe("on");
    expect(root.style.getPropertyValue("--reader-font-size")).toBe("23px");
    expect(
      document.querySelectorAll(".article-body .br-fix").length,
    ).toBeGreaterThan(0);
    expect(
      document.querySelectorAll(".article-body > .is-focus-block").length,
    ).toBe(1);
  });

  it("opens and closes the popover, updates settings, persists, and resets", () => {
    const dom = renderSampleDom();
    const { document, localStorage } = dom.window;
    const root = document.documentElement;

    const btn = document.getElementById("typo-btn") as HTMLButtonElement;
    const popover = document.getElementById("typo-popover") as HTMLElement;
    expect(popover.hidden).toBe(true);

    btn.click();
    expect(popover.hidden).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("true");

    (document.getElementById("typo-size-inc") as HTMLButtonElement).click();
    (
      document.querySelector('[data-typo-font="atkinson"]') as HTMLButtonElement
    ).click();
    (
      document.querySelector('[data-typo-theme="warm"]') as HTMLButtonElement
    ).click();

    expect(root.style.getPropertyValue("--reader-font-size")).toBe("21px");
    expect(root.dataset.readerFont).toBe("atkinson");
    expect(root.dataset.readerTheme).toBe("warm");

    const stored = JSON.parse(
      localStorage.getItem(READER_PREFS_STORAGE_KEY) || "{}",
    ) as Record<string, unknown>;
    expect(stored).toMatchObject({
      size: 21,
      font: "atkinson",
      theme: "warm",
    });

    // Escape closes the popover
    dom.window.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(popover.hidden).toBe(true);

    // Reset restores defaults
    btn.click();
    (document.getElementById("typo-reset-btn") as HTMLButtonElement).click();
    expect(root.dataset.readerFont).toBe("lexend");
    expect(root.dataset.readerTheme).toBe("dark");
    expect(root.style.getPropertyValue("--reader-font-size")).toBe("19px");
  });

  it("toggles Bionic Reading reversibly while keeping code blocks untouched", () => {
    const dom = renderSampleDom();
    const { document } = dom.window;
    const articleBody = document.querySelector(".article-body") as HTMLElement;
    const originalText = articleBody.textContent;
    const toggle = document.getElementById(
      "typo-bionic-toggle",
    ) as HTMLButtonElement;

    toggle.click();
    expect(document.documentElement.dataset.readerBionic).toBe("on");
    expect(articleBody.querySelectorAll(".br-fix").length).toBeGreaterThan(5);
    expect(articleBody.querySelectorAll("code .br-fix").length).toBe(0);
    expect(articleBody.querySelectorAll("pre .br-fix").length).toBe(0);
    // Umlauts and full text stay intact
    expect(articleBody.textContent).toBe(originalText);

    toggle.click();
    expect(document.documentElement.dataset.readerBionic).toBe("off");
    expect(articleBody.querySelectorAll(".br-word").length).toBe(0);
    expect(articleBody.textContent).toBe(originalText);
  });

  it("toggles Paragraph Focus cleanly", () => {
    const dom = renderSampleDom();
    const { document } = dom.window;
    const toggle = document.getElementById(
      "typo-focus-toggle",
    ) as HTMLButtonElement;

    toggle.click();
    expect(document.documentElement.dataset.readerFocus).toBe("on");
    expect(
      document.querySelectorAll(".article-body > .is-focus-block").length,
    ).toBe(1);

    toggle.click();
    expect(document.documentElement.dataset.readerFocus).toBe("off");
    expect(
      document.querySelectorAll(".article-body > .is-focus-block").length,
    ).toBe(0);
  });
});
