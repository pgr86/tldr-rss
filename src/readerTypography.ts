// Reader typography defaults, themes, and low-friction reading aids
// (font switcher, size/spacing/width controls, Bionic Reading, and paragraph focus).

export const READER_FONTS_LINK =
  '<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:ital,wght@0,400;0,600;0,700;1,400&family=Inter:wght@400;500;600;700&family=Lexend:wght@400;500;600;700&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;0,7..72,700;1,7..72,400&display=swap" rel="stylesheet">';

export const READER_PREFS_STORAGE_KEY = "tldr-reader-prefs";

export const READER_TYPOGRAPHY_EARLY_SCRIPT = `
        (function () {
            var root = document.documentElement;
            var defaults = {
                font: 'lexend',
                size: 19,
                spacing: 'relaxed',
                width: 'normal',
                theme: 'dark',
                bionic: false,
                focus: false
            };
            var validFonts = { lexend: 1, atkinson: 1, literata: 1, inter: 1 };
            var validSpacing = { compact: 1, relaxed: 1, airy: 1 };
            var validWidth = { narrow: 1, normal: 1, wide: 1 };
            var validTheme = { dark: 1, warm: 1, paper: 1 };
            var prefs = Object.assign({}, defaults);
            try {
                var saved = JSON.parse(localStorage.getItem('${READER_PREFS_STORAGE_KEY}') || 'null');
                if (saved && typeof saved === 'object') {
                    if (validFonts[saved.font]) prefs.font = saved.font;
                    if (typeof saved.size === 'number' && saved.size >= 15 && saved.size <= 26) prefs.size = Math.round(saved.size);
                    if (validSpacing[saved.spacing]) prefs.spacing = saved.spacing;
                    if (validWidth[saved.width]) prefs.width = saved.width;
                    if (validTheme[saved.theme]) prefs.theme = saved.theme;
                    prefs.bionic = !!saved.bionic;
                    prefs.focus = !!saved.focus;
                }
            } catch (e) {}
            root.dataset.readerFont = prefs.font;
            root.dataset.readerSpacing = prefs.spacing;
            root.dataset.readerWidth = prefs.width;
            root.dataset.readerTheme = prefs.theme;
            root.dataset.readerBionic = prefs.bionic ? 'on' : 'off';
            root.dataset.readerFocus = prefs.focus ? 'on' : 'off';
            root.style.setProperty('--reader-font-size', prefs.size + 'px');
        })();`;

export const READER_TYPOGRAPHY_CSS = `
        /* Reading themes: Nacht (default), Warm, and Papier */
        :root,
        html[data-reader-theme="dark"] {
            --bg-color: #0b0f19;
            --card-bg: #111827;
            --card-hover: #1f2937;
            --header-bg: rgba(17, 24, 39, 0.88);
            --text-primary: #f5f4f0;
            --reader-text: #e4e2dc;
            --reader-text-strong: #faf9f6;
            --text-secondary: #9ca3af;
            --text-muted: #6b7280;
            --accent-color: #38bdf8;
            --accent-hover: #7dd3fc;
            --accent-glow: rgba(56, 189, 248, 0.15);
            --accent-border: rgba(56, 189, 248, 0.3);
            --border-color: rgba(255, 255, 255, 0.08);
            --btn-bg: rgba(255, 255, 255, 0.05);
            --btn-hover-bg: rgba(255, 255, 255, 0.1);
            --btn-hover-border: rgba(255, 255, 255, 0.2);
            --quote-bg: rgba(255, 255, 255, 0.035);
            --pre-bg: #161f30;
            --code-bg: rgba(255, 255, 255, 0.08);
            --summary-bg-start: rgba(56, 189, 248, 0.09);
            --summary-bg-end: rgba(56, 189, 248, 0.03);
            --summary-border: rgba(56, 189, 248, 0.25);
            --summary-error: #fca5a5;
            --skeleton-a: rgba(255, 255, 255, 0.05);
            --skeleton-b: rgba(255, 255, 255, 0.12);
            --scrollbar-thumb: #27272a;
            --scrollbar-thumb-hover: #3f3f46;
            --popover-bg: #151c2c;
            --popover-border: rgba(255, 255, 255, 0.12);
            --popover-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
            --seg-bg: rgba(255, 255, 255, 0.05);
            --seg-active-bg: rgba(56, 189, 248, 0.18);
            --seg-active-border: rgba(56, 189, 248, 0.45);
            --seg-active-text: #e0f2fe;
            --focus-dim-opacity: 0.32;
            --bionic-rest-opacity: 0.78;
            --font-family: 'Inter', system-ui, -apple-system, sans-serif;
            --reader-font-family: 'Lexend', 'Inter', system-ui, -apple-system, sans-serif;
            --reader-font-size: 19px;
            --reader-line-height: 1.85;
            --reader-paragraph-gap: 1.55em;
            --reader-letter-spacing: 0.008em;
            --reader-word-spacing: 0.03em;
            --reader-max-width: 650px;
        }

        html[data-reader-theme="warm"] {
            --bg-color: #161412;
            --card-bg: #1f1c18;
            --card-hover: #2a2520;
            --header-bg: rgba(28, 25, 21, 0.9);
            --text-primary: #faf5eb;
            --reader-text: #e6dfd2;
            --reader-text-strong: #fffcf5;
            --text-secondary: #aba193;
            --text-muted: #7d7468;
            --accent-color: #e5a95c;
            --accent-hover: #f3c482;
            --accent-glow: rgba(229, 169, 92, 0.16);
            --accent-border: rgba(229, 169, 92, 0.35);
            --border-color: rgba(255, 240, 215, 0.09);
            --btn-bg: rgba(255, 240, 215, 0.05);
            --btn-hover-bg: rgba(255, 240, 215, 0.1);
            --btn-hover-border: rgba(255, 240, 215, 0.2);
            --quote-bg: rgba(255, 240, 215, 0.04);
            --pre-bg: #221e1a;
            --code-bg: rgba(255, 240, 215, 0.09);
            --summary-bg-start: rgba(229, 169, 92, 0.1);
            --summary-bg-end: rgba(229, 169, 92, 0.03);
            --summary-border: rgba(229, 169, 92, 0.28);
            --summary-error: #fca5a5;
            --skeleton-a: rgba(255, 240, 215, 0.05);
            --skeleton-b: rgba(255, 240, 215, 0.12);
            --scrollbar-thumb: #3a342c;
            --scrollbar-thumb-hover: #4e463b;
            --popover-bg: #221e19;
            --popover-border: rgba(255, 240, 215, 0.14);
            --popover-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
            --seg-bg: rgba(255, 240, 215, 0.05);
            --seg-active-bg: rgba(229, 169, 92, 0.2);
            --seg-active-border: rgba(229, 169, 92, 0.5);
            --seg-active-text: #fef3dc;
            --focus-dim-opacity: 0.32;
            --bionic-rest-opacity: 0.78;
        }

        html[data-reader-theme="paper"] {
            color-scheme: light;
            --bg-color: #f5f0e6;
            --card-bg: #ece5d7;
            --card-hover: #e2d9c8;
            --header-bg: rgba(245, 240, 230, 0.92);
            --text-primary: #1a1714;
            --reader-text: #2c2721;
            --reader-text-strong: #12100d;
            --text-secondary: #5c5347;
            --text-muted: #786e61;
            --accent-color: #0369a1;
            --accent-hover: #075985;
            --accent-glow: rgba(3, 105, 161, 0.1);
            --accent-border: rgba(3, 105, 161, 0.28);
            --border-color: rgba(44, 39, 33, 0.11);
            --btn-bg: rgba(44, 39, 33, 0.05);
            --btn-hover-bg: rgba(44, 39, 33, 0.1);
            --btn-hover-border: rgba(44, 39, 33, 0.22);
            --quote-bg: rgba(44, 39, 33, 0.045);
            --pre-bg: #e9e1d2;
            --code-bg: rgba(44, 39, 33, 0.08);
            --summary-bg-start: rgba(3, 105, 161, 0.08);
            --summary-bg-end: rgba(3, 105, 161, 0.02);
            --summary-border: rgba(3, 105, 161, 0.24);
            --summary-error: #b91c1c;
            --skeleton-a: rgba(44, 39, 33, 0.06);
            --skeleton-b: rgba(44, 39, 33, 0.13);
            --scrollbar-thumb: #c6bca9;
            --scrollbar-thumb-hover: #afa38d;
            --popover-bg: #fbf8f1;
            --popover-border: rgba(44, 39, 33, 0.15);
            --popover-shadow: 0 18px 44px rgba(44, 39, 33, 0.18);
            --seg-bg: rgba(44, 39, 33, 0.05);
            --seg-active-bg: rgba(3, 105, 161, 0.14);
            --seg-active-border: rgba(3, 105, 161, 0.45);
            --seg-active-text: #0c4a6e;
            --focus-dim-opacity: 0.34;
            --bionic-rest-opacity: 0.72;
        }

        html[data-reader-theme="paper"],
        html[data-reader-theme="warm"],
        html[data-reader-theme="dark"] {
            background-color: var(--bg-color);
        }

        /* Curated reading fonts */
        html[data-reader-font="lexend"] {
            --reader-font-family: 'Lexend', 'Inter', system-ui, -apple-system, sans-serif;
        }
        html[data-reader-font="atkinson"] {
            --reader-font-family: 'Atkinson Hyperlegible Next', 'Inter', system-ui, -apple-system, sans-serif;
        }
        html[data-reader-font="literata"] {
            --reader-font-family: 'Literata', Georgia, Cambria, 'Times New Roman', serif;
        }
        html[data-reader-font="inter"] {
            --reader-font-family: 'Inter', system-ui, -apple-system, sans-serif;
        }

        /* Line spacing & rhythm presets */
        html[data-reader-spacing="compact"] {
            --reader-line-height: 1.62;
            --reader-paragraph-gap: 1.2em;
            --reader-letter-spacing: 0em;
            --reader-word-spacing: 0em;
        }
        html[data-reader-spacing="relaxed"] {
            --reader-line-height: 1.85;
            --reader-paragraph-gap: 1.55em;
            --reader-letter-spacing: 0.008em;
            --reader-word-spacing: 0.03em;
        }
        html[data-reader-spacing="airy"] {
            --reader-line-height: 2.05;
            --reader-paragraph-gap: 1.85em;
            --reader-letter-spacing: 0.02em;
            --reader-word-spacing: 0.06em;
        }

        /* Optimal line length (measure) */
        html[data-reader-width="narrow"] {
            --reader-max-width: 560px;
        }
        html[data-reader-width="normal"] {
            --reader-max-width: 650px;
        }
        html[data-reader-width="wide"] {
            --reader-max-width: 780px;
        }

        /* Bionic Reading fixation anchors */
        .br-fix {
            font-weight: 600;
            color: var(--reader-text-strong);
        }

        .br-rest {
            opacity: var(--bionic-rest-opacity);
        }

        /* Paragraph focus mode: dims surrounding blocks so eyes never lose their place */
        html[data-reader-focus="on"] .article-body > * {
            opacity: var(--focus-dim-opacity);
            transition: opacity 0.2s ease;
        }

        html[data-reader-focus="on"] .article-body > .is-focus-block,
        html[data-reader-focus="on"] .article-body > *:focus-within {
            opacity: 1;
        }

        html[data-reader-focus="on"] .article-body > img,
        html[data-reader-focus="on"] .article-body > figure {
            opacity: 0.65;
        }

        html[data-reader-focus="on"] .article-body > img.is-focus-block,
        html[data-reader-focus="on"] .article-body > figure.is-focus-block {
            opacity: 1;
        }

        /* Aa button in the reader toolbar */
        #typo-btn {
            font-family: var(--font-family);
            font-size: 0.88rem;
            font-weight: 600;
            letter-spacing: -0.02em;
        }

        html.is-embedded #typo-btn {
            width: auto;
            padding: 0 8px;
            font-size: 0.8rem;
        }

        #typo-btn.is-open,
        #typo-btn[aria-expanded="true"] {
            color: var(--accent-color);
            background: var(--accent-glow);
            border-color: var(--accent-border);
        }

        /* Typography settings popover */
        .typo-popover {
            position: fixed;
            top: calc(var(--reader-header-height, 56px) + 8px);
            right: calc(12px + env(safe-area-inset-right, 0px));
            z-index: 220;
            width: min(328px, calc(100vw - 24px));
            max-height: calc(100dvh - var(--reader-header-height, 56px) - 24px);
            overflow-y: auto;
            padding: 14px;
            border-radius: 14px;
            background: var(--popover-bg);
            border: 1px solid var(--popover-border);
            box-shadow: var(--popover-shadow);
            color: var(--text-primary);
            font-family: var(--font-family);
            animation: typo-pop-in 0.14s ease-out;
        }

        .typo-popover[hidden] {
            display: none;
        }

        @keyframes typo-pop-in {
            from { opacity: 0; transform: translateY(-6px) scale(0.98); }
        }

        .typo-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 12px;
            padding-bottom: 10px;
            border-bottom: 1px solid var(--border-color);
        }

        .typo-title {
            font-size: 0.84rem;
            font-weight: 700;
            color: var(--text-primary);
        }

        .typo-reset-btn {
            border: 0;
            background: transparent;
            color: var(--text-muted);
            font: 500 0.74rem var(--font-family);
            padding: 3px 6px;
            border-radius: 6px;
            cursor: pointer;
            transition: color 0.15s ease, background-color 0.15s ease;
        }

        .typo-reset-btn:hover {
            color: var(--text-primary);
            background: var(--btn-bg);
        }

        .typo-section {
            margin-bottom: 12px;
        }

        .typo-section:last-child {
            margin-bottom: 0;
        }

        .typo-label {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 0.69rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: var(--text-muted);
            margin-bottom: 6px;
        }

        .typo-size-row {
            display: grid;
            grid-template-columns: 1fr auto 1fr;
            align-items: center;
            gap: 6px;
        }

        .typo-size-val {
            min-width: 54px;
            text-align: center;
            font-size: 0.8rem;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
            color: var(--text-primary);
        }

        .typo-opt-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            min-height: 34px;
            padding: 5px 8px;
            border-radius: 8px;
            border: 1px solid var(--border-color);
            background: var(--seg-bg);
            color: var(--text-secondary);
            font-family: var(--font-family);
            font-size: 0.78rem;
            font-weight: 500;
            cursor: pointer;
            transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }

        .typo-opt-btn:hover:not(:disabled) {
            color: var(--text-primary);
            background: var(--btn-hover-bg);
        }

        .typo-opt-btn:disabled {
            opacity: 0.35;
            cursor: default;
        }

        .typo-opt-btn.is-active,
        .typo-opt-btn[aria-pressed="true"] {
            background: var(--seg-active-bg);
            border-color: var(--seg-active-border);
            color: var(--seg-active-text);
            font-weight: 600;
        }

        .typo-font-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 6px;
        }

        .typo-font-btn {
            flex-direction: column;
            align-items: flex-start;
            gap: 1px;
            padding: 7px 10px;
            text-align: left;
        }

        .typo-font-name {
            font-size: 0.86rem;
            line-height: 1.25;
        }

        .typo-font-hint {
            font-family: var(--font-family);
            font-size: 0.67rem;
            font-weight: 500;
            opacity: 0.72;
        }

        .typo-seg-3 {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 6px;
        }

        .typo-theme-btn {
            gap: 6px;
        }

        .typo-swatch {
            width: 12px;
            height: 12px;
            border-radius: 50%;
            border: 1px solid rgba(128, 128, 128, 0.45);
            flex-shrink: 0;
        }

        .typo-swatch-dark { background: #0b0f19; }
        .typo-swatch-warm { background: #262018; }
        .typo-swatch-paper { background: #f5f0e6; }

        .typo-aids {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding-top: 10px;
            border-top: 1px solid var(--border-color);
        }

        .typo-switch-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            width: 100%;
            padding: 8px 10px;
            border-radius: 9px;
            border: 1px solid var(--border-color);
            background: var(--seg-bg);
            color: var(--text-primary);
            text-align: left;
            cursor: pointer;
            transition: background-color 0.15s ease, border-color 0.15s ease;
        }

        .typo-switch-row:hover {
            background: var(--btn-hover-bg);
        }

        .typo-switch-row[aria-pressed="true"] {
            background: var(--seg-active-bg);
            border-color: var(--seg-active-border);
        }

        .typo-switch-copy {
            display: flex;
            flex-direction: column;
            gap: 1px;
            min-width: 0;
        }

        .typo-switch-title {
            font-size: 0.8rem;
            font-weight: 600;
            color: var(--text-primary);
        }

        .typo-switch-desc {
            font-size: 0.69rem;
            color: var(--text-secondary);
            line-height: 1.3;
        }

        .typo-pill {
            position: relative;
            width: 34px;
            height: 20px;
            border-radius: 999px;
            background: rgba(128, 128, 128, 0.35);
            flex-shrink: 0;
            transition: background-color 0.18s ease;
        }

        .typo-pill::after {
            content: "";
            position: absolute;
            top: 2px;
            left: 2px;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: #ffffff;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
            transition: transform 0.18s ease;
        }

        .typo-switch-row[aria-pressed="true"] .typo-pill {
            background: var(--accent-color);
        }

        .typo-switch-row[aria-pressed="true"] .typo-pill::after {
            transform: translateX(14px);
        }

        .typo-opt-btn:focus-visible,
        .typo-switch-row:focus-visible,
        .typo-reset-btn:focus-visible {
            outline: 2px solid var(--accent-color);
            outline-offset: 1px;
        }`;

export const renderTypographyButton = (): string =>
  `<button class="btn icon-btn" type="button" id="typo-btn" aria-label="Leseeinstellungen" aria-haspopup="dialog" aria-expanded="false" aria-controls="typo-popover" data-tip="Schrift &amp; Lesehilfe">Aa</button>`;

export const renderTypographyPopover = (): string => `
    <div class="typo-popover" id="typo-popover" role="dialog" aria-label="Leseeinstellungen" hidden>
        <div class="typo-header">
            <span class="typo-title">Leseeinstellungen</span>
            <button type="button" class="typo-reset-btn" id="typo-reset-btn">Zurücksetzen</button>
        </div>

        <div class="typo-section">
            <div class="typo-label"><span>Schriftgröße</span></div>
            <div class="typo-size-row">
                <button type="button" class="typo-opt-btn" id="typo-size-dec" aria-label="Schrift verkleinern">A−</button>
                <span class="typo-size-val" id="typo-size-val">19 px</span>
                <button type="button" class="typo-opt-btn" id="typo-size-inc" aria-label="Schrift vergrößern">A+</button>
            </div>
        </div>

        <div class="typo-section">
            <div class="typo-label"><span>Schriftart</span></div>
            <div class="typo-font-grid">
                <button type="button" class="typo-opt-btn typo-font-btn" data-typo-font="lexend" aria-pressed="true">
                    <span class="typo-font-name" style="font-family: 'Lexend', sans-serif">Lexend</span>
                    <span class="typo-font-hint">Leicht lesbar</span>
                </button>
                <button type="button" class="typo-opt-btn typo-font-btn" data-typo-font="atkinson" aria-pressed="false">
                    <span class="typo-font-name" style="font-family: 'Atkinson Hyperlegible Next', sans-serif">Atkinson</span>
                    <span class="typo-font-hint">Extra klar</span>
                </button>
                <button type="button" class="typo-opt-btn typo-font-btn" data-typo-font="literata" aria-pressed="false">
                    <span class="typo-font-name" style="font-family: 'Literata', Georgia, serif">Literata</span>
                    <span class="typo-font-hint">Buch-Schrift</span>
                </button>
                <button type="button" class="typo-opt-btn typo-font-btn" data-typo-font="inter" aria-pressed="false">
                    <span class="typo-font-name" style="font-family: 'Inter', sans-serif">Inter</span>
                    <span class="typo-font-hint">Modern</span>
                </button>
            </div>
        </div>

        <div class="typo-section">
            <div class="typo-label"><span>Zeilenabstand</span></div>
            <div class="typo-seg-3">
                <button type="button" class="typo-opt-btn" data-typo-spacing="compact" aria-pressed="false">Kompakt</button>
                <button type="button" class="typo-opt-btn" data-typo-spacing="relaxed" aria-pressed="true">Entspannt</button>
                <button type="button" class="typo-opt-btn" data-typo-spacing="airy" aria-pressed="false">Luftig</button>
            </div>
        </div>

        <div class="typo-section">
            <div class="typo-label"><span>Textbreite</span></div>
            <div class="typo-seg-3">
                <button type="button" class="typo-opt-btn" data-typo-width="narrow" aria-pressed="false">Schmal</button>
                <button type="button" class="typo-opt-btn" data-typo-width="normal" aria-pressed="true">Normal</button>
                <button type="button" class="typo-opt-btn" data-typo-width="wide" aria-pressed="false">Breit</button>
            </div>
        </div>

        <div class="typo-section">
            <div class="typo-label"><span>Farbschema</span></div>
            <div class="typo-seg-3">
                <button type="button" class="typo-opt-btn typo-theme-btn" data-typo-theme="dark" aria-pressed="true"><span class="typo-swatch typo-swatch-dark" aria-hidden="true"></span>Nacht</button>
                <button type="button" class="typo-opt-btn typo-theme-btn" data-typo-theme="warm" aria-pressed="false"><span class="typo-swatch typo-swatch-warm" aria-hidden="true"></span>Warm</button>
                <button type="button" class="typo-opt-btn typo-theme-btn" data-typo-theme="paper" aria-pressed="false"><span class="typo-swatch typo-swatch-paper" aria-hidden="true"></span>Papier</button>
            </div>
        </div>

        <div class="typo-section typo-aids">
            <div class="typo-label"><span>Lesehilfen</span></div>
            <button type="button" class="typo-switch-row" id="typo-bionic-toggle" aria-pressed="false">
                <span class="typo-switch-copy">
                    <span class="typo-switch-title">Wortanfänge fett</span>
                    <span class="typo-switch-desc">Bionic Reading — leichter überfliegen</span>
                </span>
                <span class="typo-pill" aria-hidden="true"></span>
            </button>
            <button type="button" class="typo-switch-row" id="typo-focus-toggle" aria-pressed="false">
                <span class="typo-switch-copy">
                    <span class="typo-switch-title">Absatz-Fokus</span>
                    <span class="typo-switch-desc">Nur den aktiven Absatz hervorheben</span>
                </span>
                <span class="typo-pill" aria-hidden="true"></span>
            </button>
        </div>
    </div>`;

export const READER_TYPOGRAPHY_SCRIPT = `
        // Typography settings, Bionic Reading, and Paragraph Focus
        (function initReaderTypography() {
            const PREFS_KEY = '${READER_PREFS_STORAGE_KEY}';
            const SIZES = [15, 17, 19, 21, 23, 25];
            const DEFAULTS = {
                font: 'lexend',
                size: 19,
                spacing: 'relaxed',
                width: 'normal',
                theme: 'dark',
                bionic: false,
                focus: false
            };
            const VALID_FONTS = { lexend: 1, atkinson: 1, literata: 1, inter: 1 };
            const VALID_SPACING = { compact: 1, relaxed: 1, airy: 1 };
            const VALID_WIDTH = { narrow: 1, normal: 1, wide: 1 };
            const VALID_THEME = { dark: 1, warm: 1, paper: 1 };

            const root = document.documentElement;
            const typoBtn = document.getElementById('typo-btn');
            const popover = document.getElementById('typo-popover');
            if (!typoBtn || !popover) return;

            const sizeDec = document.getElementById('typo-size-dec');
            const sizeInc = document.getElementById('typo-size-inc');
            const sizeVal = document.getElementById('typo-size-val');
            const resetBtn = document.getElementById('typo-reset-btn');
            const bionicToggle = document.getElementById('typo-bionic-toggle');
            const focusToggle = document.getElementById('typo-focus-toggle');
            const readerHeader = document.querySelector('header');

            const sanitizePrefs = (raw) => {
                const next = Object.assign({}, DEFAULTS);
                if (!raw || typeof raw !== 'object') return next;
                if (VALID_FONTS[raw.font]) next.font = raw.font;
                if (typeof raw.size === 'number' && raw.size >= SIZES[0] && raw.size <= SIZES[SIZES.length - 1]) {
                    next.size = Math.round(raw.size);
                }
                if (VALID_SPACING[raw.spacing]) next.spacing = raw.spacing;
                if (VALID_WIDTH[raw.width]) next.width = raw.width;
                if (VALID_THEME[raw.theme]) next.theme = raw.theme;
                next.bionic = !!raw.bionic;
                next.focus = !!raw.focus;
                return next;
            };

            const loadPrefs = () => {
                try {
                    return sanitizePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'));
                } catch (e) {
                    return Object.assign({}, DEFAULTS);
                }
            };

            const savePrefs = (next) => {
                try {
                    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
                } catch (e) {}
            };

            const SKIP_BIONIC_TAGS = {
                CODE: 1, PRE: 1, KBD: 1, SAMP: 1, VAR: 1,
                SCRIPT: 1, STYLE: 1, SVG: 1, MATH: 1, NOSCRIPT: 1
            };

            const fixationLength = (len) => {
                if (len <= 1) return 0;
                if (len <= 3) return 1;
                if (len <= 5) return 2;
                if (len <= 8) return 3;
                if (len <= 11) return 4;
                return Math.ceil(len * 0.4);
            };

            const WORD_RE = /([A-Za-zÀ-ÖØ-öø-ÿĀ-ž]+)/g;

            const clearBionicIn = (container) => {
                if (!container) return;
                const spans = container.querySelectorAll('span.br-word');
                spans.forEach((span) => {
                    span.replaceWith(document.createTextNode(span.textContent || ''));
                });
                container.normalize();
            };

            const applyBionicIn = (container) => {
                if (!container) return;
                clearBionicIn(container);
                const targets = container.querySelectorAll('p, li, blockquote, dd, figcaption');
                const walkerRoots = targets.length > 0 ? Array.from(targets) : [container];
                const seen = new Set();

                walkerRoots.forEach((block) => {
                    if (seen.has(block)) return;
                    // Avoid double-walking nested blocks (e.g. p inside blockquote or li)
                    let ancestor = block.parentElement;
                    while (ancestor && ancestor !== container) {
                        if (seen.has(ancestor)) return;
                        ancestor = ancestor.parentElement;
                    }
                    seen.add(block);

                    const textNodes = [];
                    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
                    let node = walker.nextNode();
                    while (node) {
                        let parent = node.parentElement;
                        let skip = !node.nodeValue || !node.nodeValue.trim();
                        while (!skip && parent && parent !== container) {
                            if (SKIP_BIONIC_TAGS[parent.tagName] || parent.classList.contains('br-word')) {
                                skip = true;
                            }
                            parent = parent.parentElement;
                        }
                        if (!skip) textNodes.push(node);
                        node = walker.nextNode();
                    }

                    textNodes.forEach((textNode) => {
                        const text = textNode.nodeValue || '';
                        WORD_RE.lastIndex = 0;
                        let lastIndex = 0;
                        let match;
                        let changed = false;
                        const frag = document.createDocumentFragment();

                        while ((match = WORD_RE.exec(text)) !== null) {
                            const word = match[0];
                            const fix = fixationLength(word.length);
                            if (fix <= 0) continue;

                            if (match.index > lastIndex) {
                                frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
                            }
                            const wrap = document.createElement('span');
                            wrap.className = 'br-word';
                            const strong = document.createElement('b');
                            strong.className = 'br-fix';
                            strong.textContent = word.slice(0, fix);
                            wrap.appendChild(strong);
                            if (fix < word.length) {
                                const rest = document.createElement('span');
                                rest.className = 'br-rest';
                                rest.textContent = word.slice(fix);
                                wrap.appendChild(rest);
                            }
                            frag.appendChild(wrap);
                            lastIndex = match.index + word.length;
                            changed = true;
                        }

                        if (!changed) return;
                        if (lastIndex < text.length) {
                            frag.appendChild(document.createTextNode(text.slice(lastIndex)));
                        }
                        textNode.replaceWith(frag);
                    });
                });
            };

            const syncBionic = (enabled) => {
                const containers = [
                    document.querySelector('.article-body'),
                    document.getElementById('summary-body')
                ];
                containers.forEach((el) => {
                    if (!el) return;
                    if (enabled) applyBionicIn(el);
                    else clearBionicIn(el);
                });
            };

            // Paragraph Focus: highlights the paragraph under the pointer or near the reading line
            const articleBody = document.querySelector('.article-body');
            let activeFocusBlock = null;
            let focusScrollFrame = null;

            const setFocusBlock = (block) => {
                if (activeFocusBlock === block) return;
                if (activeFocusBlock) activeFocusBlock.classList.remove('is-focus-block');
                activeFocusBlock = block || null;
                if (activeFocusBlock) activeFocusBlock.classList.add('is-focus-block');
            };

            const getFocusBlocks = () => (articleBody ? Array.from(articleBody.children) : []);

            const focusBlockNearReadingLine = () => {
                focusScrollFrame = null;
                if (!prefs.focus || !articleBody) return;
                const blocks = getFocusBlocks();
                if (blocks.length === 0) return;
                const targetY = window.innerHeight * 0.34;
                let best = blocks[0];
                let bestDist = Infinity;
                for (let i = 0; i < blocks.length; i++) {
                    const rect = blocks[i].getBoundingClientRect();
                    if (rect.height === 0) continue;
                    const dist =
                        targetY >= rect.top && targetY <= rect.bottom
                            ? 0
                            : Math.min(Math.abs(rect.top - targetY), Math.abs(rect.bottom - targetY));
                    if (dist < bestDist) {
                        bestDist = dist;
                        best = blocks[i];
                    }
                }
                setFocusBlock(best);
            };

            if (articleBody) {
                articleBody.addEventListener('pointerover', (e) => {
                    if (!prefs.focus || e.pointerType !== 'mouse') return;
                    let el = e.target;
                    while (el && el.parentElement !== articleBody) {
                        el = el.parentElement;
                    }
                    if (el && el.parentElement === articleBody) setFocusBlock(el);
                });
                articleBody.addEventListener('click', (e) => {
                    if (!prefs.focus) return;
                    let el = e.target;
                    while (el && el.parentElement !== articleBody) {
                        el = el.parentElement;
                    }
                    if (el && el.parentElement === articleBody) setFocusBlock(el);
                });
            }

            window.addEventListener('scroll', () => {
                if (!prefs.focus || focusScrollFrame) return;
                focusScrollFrame = requestAnimationFrame(focusBlockNearReadingLine);
            }, { passive: true });

            let prefs = loadPrefs();

            const updateHeaderOffset = () => {
                if (readerHeader) {
                    root.style.setProperty('--reader-header-height', readerHeader.offsetHeight + 'px');
                }
            };

            const applyPrefs = (next, { persist = true, refreshDom = true } = {}) => {
                const prevBionic = prefs.bionic;
                prefs = sanitizePrefs(next);

                root.dataset.readerFont = prefs.font;
                root.dataset.readerSpacing = prefs.spacing;
                root.dataset.readerWidth = prefs.width;
                root.dataset.readerTheme = prefs.theme;
                root.dataset.readerBionic = prefs.bionic ? 'on' : 'off';
                root.dataset.readerFocus = prefs.focus ? 'on' : 'off';
                root.style.setProperty('--reader-font-size', prefs.size + 'px');

                sizeVal.textContent = prefs.size + ' px';
                sizeDec.disabled = prefs.size <= SIZES[0];
                sizeInc.disabled = prefs.size >= SIZES[SIZES.length - 1];

                popover.querySelectorAll('[data-typo-font]').forEach((btn) => {
                    btn.setAttribute('aria-pressed', btn.dataset.typoFont === prefs.font ? 'true' : 'false');
                });
                popover.querySelectorAll('[data-typo-spacing]').forEach((btn) => {
                    btn.setAttribute('aria-pressed', btn.dataset.typoSpacing === prefs.spacing ? 'true' : 'false');
                });
                popover.querySelectorAll('[data-typo-width]').forEach((btn) => {
                    btn.setAttribute('aria-pressed', btn.dataset.typoWidth === prefs.width ? 'true' : 'false');
                });
                popover.querySelectorAll('[data-typo-theme]').forEach((btn) => {
                    btn.setAttribute('aria-pressed', btn.dataset.typoTheme === prefs.theme ? 'true' : 'false');
                });
                bionicToggle.setAttribute('aria-pressed', prefs.bionic ? 'true' : 'false');
                focusToggle.setAttribute('aria-pressed', prefs.focus ? 'true' : 'false');

                if (refreshDom || prevBionic !== prefs.bionic) {
                    syncBionic(prefs.bionic);
                }

                if (prefs.focus) {
                    focusBlockNearReadingLine();
                } else {
                    setFocusBlock(null);
                }

                if (persist) savePrefs(prefs);
            };

            const openPopover = () => {
                updateHeaderOffset();
                popover.hidden = false;
                typoBtn.classList.add('is-open');
                typoBtn.setAttribute('aria-expanded', 'true');
            };

            const closePopover = () => {
                if (popover.hidden) return;
                popover.hidden = true;
                typoBtn.classList.remove('is-open');
                typoBtn.setAttribute('aria-expanded', 'false');
            };

            typoBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (popover.hidden) openPopover();
                else closePopover();
            });

            document.addEventListener('click', (e) => {
                if (popover.hidden) return;
                if (!popover.contains(e.target) && !typoBtn.contains(e.target)) {
                    closePopover();
                }
            });

            window.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !popover.hidden) {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    closePopover();
                    typoBtn.focus();
                }
            }, true);

            const stepSize = (delta) => {
                let idx = SIZES.indexOf(prefs.size);
                if (idx === -1) {
                    idx = SIZES.findIndex((s) => s >= prefs.size);
                    if (idx === -1) idx = SIZES.length - 1;
                }
                const nextIdx = Math.max(0, Math.min(SIZES.length - 1, idx + delta));
                applyPrefs(Object.assign({}, prefs, { size: SIZES[nextIdx] }));
            };

            sizeDec.addEventListener('click', () => stepSize(-1));
            sizeInc.addEventListener('click', () => stepSize(1));

            popover.querySelectorAll('[data-typo-font]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    applyPrefs(Object.assign({}, prefs, { font: btn.dataset.typoFont }));
                });
            });
            popover.querySelectorAll('[data-typo-spacing]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    applyPrefs(Object.assign({}, prefs, { spacing: btn.dataset.typoSpacing }));
                });
            });
            popover.querySelectorAll('[data-typo-width]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    applyPrefs(Object.assign({}, prefs, { width: btn.dataset.typoWidth }));
                });
            });
            popover.querySelectorAll('[data-typo-theme]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    applyPrefs(Object.assign({}, prefs, { theme: btn.dataset.typoTheme }));
                });
            });

            bionicToggle.addEventListener('click', () => {
                applyPrefs(Object.assign({}, prefs, { bionic: !prefs.bionic }));
            });

            focusToggle.addEventListener('click', () => {
                applyPrefs(Object.assign({}, prefs, { focus: !prefs.focus }));
            });

            resetBtn.addEventListener('click', () => {
                applyPrefs(DEFAULTS);
            });

            window.addEventListener('storage', (e) => {
                if (e.key === PREFS_KEY) {
                    applyPrefs(loadPrefs(), { persist: false });
                }
            });

            window.addEventListener('resize', updateHeaderOffset);

            // Apply initial state (syncs buttons + activates Bionic/Focus if saved)
            applyPrefs(prefs, { persist: false, refreshDom: prefs.bionic });

            window.tldrReaderPrefs = {
                refresh: () => {
                    if (prefs.bionic) syncBionic(true);
                    if (prefs.focus) focusBlockNearReadingLine();
                },
                isPopoverOpen: () => !popover.hidden,
                closePopover
            };
        })();`;
