import { Readability } from "@mozilla/readability";
import axios from "axios";
import { JSDOM } from "jsdom";

import { markdownToHtml } from "./markdown";
import { PWA_BODY_END, renderPwaBodyStart, renderPwaHead } from "./pwa";
import {
  READER_FONTS_LINK,
  READER_TYPOGRAPHY_CSS,
  READER_TYPOGRAPHY_EARLY_SCRIPT,
  READER_TYPOGRAPHY_SCRIPT,
  renderTypographyButton,
  renderTypographyPopover,
} from "./readerTypography";
import { tip } from "./shortcuts";
import { MAX_ARTICLE_CHARS } from "./summary";
import { logger } from "./util";

export type ArticleData = {
  title: string;
  domain: string;
  originalUrl: string;
  date?: string;
  leadImage?: string;
  contentHtml: string;
  readingTimeMinutes: number;
  // Set when no extractor got through and only the paywall notice is shown
  isFallback?: boolean;
};

const cleanHtmlForJsdom = (html: string): string =>
  html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "");

const REMOVE_BEFORE_PARSING = [
  "script",
  "style",
  "iframe",
  "svg",
  "nav",
  "footer",
  "form",
  "button",
  "input",
  ".cookie-banner",
  ".cookie-modal",
  "#cookie-banner",
  "#onetrust-consent-sdk",
  "[role='dialog']",
  "[role='banner']",
  "[role='navigation']",
];

const USER_AGENTS = [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
];

function parseJinaMarkdownToHtml(markdown: string): {
  title?: string;
  date?: string;
  contentHtml: string;
} | null {
  let title = "";
  let date: string | undefined = undefined;

  const lines = markdown.split("\n");
  const contentLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("Title:")) {
      title = line.replace(/^Title:\s*/, "").trim();
    } else if (line.startsWith("Published Time:")) {
      const rawDate = line.replace(/^Published Time:\s*/, "").trim();
      try {
        const d = new Date(rawDate);
        if (!isNaN(d.getTime())) {
          date = d.toLocaleDateString("de-DE", {
            year: "numeric",
            month: "short",
            day: "numeric",
          });
        }
      } catch {
        date = rawDate;
      }
    } else if (
      line.startsWith("URL Source:") ||
      line.startsWith("Warning:") ||
      line.startsWith("Markdown Content:")
    ) {
      continue;
    } else {
      contentLines.push(line);
    }
  }

  const rawMarkdown = contentLines.join("\n").trim();
  if (
    rawMarkdown.includes("Please make sure you are authorized") ||
    rawMarkdown.includes("Please enable JS") ||
    rawMarkdown.length < 100
  ) {
    return null;
  }

  const contentHtml = markdownToHtml(rawMarkdown);
  if (!contentHtml || contentHtml.length < 100) {
    return null;
  }

  return {
    title: title || undefined,
    date,
    contentHtml,
  };
}

export const fetchReaderArticle = async (
  targetUrl: string,
): Promise<ArticleData> => {
  let domain = "";
  try {
    domain = new URL(targetUrl).hostname.replace(/^www\./, "");
  } catch {
    domain = targetUrl;
  }

  logger.info(`Fetching reader article from ${targetUrl}`);

  // Tier 1: Direct Fetch with User-Agents + Readability
  let rawHtml = "";
  for (const ua of USER_AGENTS) {
    try {
      const response = await axios.get(targetUrl, {
        timeout: 4000,
        headers: {
          "User-Agent": ua,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9,de;q=0.8",
        },
      });

      const html = response.data as string;
      if (
        response.status === 200 &&
        html &&
        !html.includes("Just a moment...") &&
        !html.includes("challenge-platform") &&
        !html.includes("cmsg")
      ) {
        rawHtml = html;
        break;
      }
    } catch {
      // Ignore & try next UA
    }
  }

  if (rawHtml) {
    try {
      const article = parseRawHtmlToArticle(rawHtml, targetUrl, domain);
      if (article) return article;
    } catch {
      // Fall through to Tier 2
    }
  }

  // Tier 2: Jina Reader Proxy API
  logger.info(
    `Tier 1 direct fetch failed for ${targetUrl}, trying Tier 2 Jina Reader Proxy...`,
  );
  try {
    const jinaRes = await axios.get(`https://r.jina.ai/${targetUrl}`, {
      timeout: 10000,
      headers: {
        Accept: "text/plain, text/markdown, text/html, */*",
      },
    });

    if (jinaRes.status === 200 && jinaRes.data) {
      const jinaParsed = parseJinaMarkdownToHtml(String(jinaRes.data));
      if (jinaParsed && jinaParsed.contentHtml) {
        const wordCount = jinaParsed.contentHtml.split(/\s+/).length;
        const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

        return {
          title: jinaParsed.title || `Artikel auf ${domain}`,
          domain,
          originalUrl: targetUrl,
          date: jinaParsed.date,
          contentHtml: jinaParsed.contentHtml,
          readingTimeMinutes,
        };
      }
    }
  } catch (error) {
    logger.info(
      `Tier 2 Jina Reader failed for ${targetUrl}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  // Tier 3: Web Archive & archive.is Snapshot Fallback
  logger.info(
    `Tier 2 failed for ${targetUrl}, trying Tier 3 Web Archives (WayBack & archive.is)...`,
  );

  const cleanUrl = targetUrl.split("?")[0];

  // A. Fast WayBack API lookup for direct snapshot URL
  try {
    const archiveApiUrl = `https://archive.org/wayback/available?url=${encodeURIComponent(
      cleanUrl,
    )}`;
    const archiveRes = await axios.get(archiveApiUrl, { timeout: 4000 });
    const closest = archiveRes.data?.archived_snapshots?.closest;
    if (closest && closest.available && closest.url) {
      const rawSnapshotUrl = closest.url
        .replace(/^http:/, "https:")
        .replace(/\/web\/(\d+)\//, "/web/$1id_/");

      logger.info(`Fetching direct WayBack snapshot: ${rawSnapshotUrl}`);
      const snapshotRes = await axios.get(rawSnapshotUrl, {
        timeout: 10000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      if (snapshotRes.status === 200 && snapshotRes.data) {
        const article = parseRawHtmlToArticle(
          snapshotRes.data as string,
          targetUrl,
          domain,
        );
        if (article) return article;
      }
    }
  } catch (error) {
    logger.info(
      `Tier 3 WayBack API failed for ${targetUrl}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  // B. Fallback redirect archive URLs
  const archiveUrls = [
    `https://web.archive.org/web/2/${cleanUrl}`,
    `https://archive.is/latest/${cleanUrl}`,
    `https://archive.ph/latest/${cleanUrl}`,
  ];

  for (const archiveUrl of archiveUrls) {
    try {
      const archiveRes = await axios.get(archiveUrl, {
        timeout: 6000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9,de;q=0.8",
        },
      });

      const html = archiveRes.data as string;
      if (
        archiveRes.status === 200 &&
        html &&
        !html.includes("security check") &&
        !html.includes("CAPTCHA")
      ) {
        const article = parseRawHtmlToArticle(html, targetUrl, domain);
        if (article) return article;
      }
    } catch {
      // Try next archive URL
    }
  }

  // Tier 4: Friendly Fallback Page
  return {
    title: `Artikel auf ${domain}`,
    domain,
    originalUrl: targetUrl,
    contentHtml: `<p>Diese Website (<strong>${escapeHtml(
      domain,
    )}</strong>) schützt ihre Inhalte mit einem aktiven Paywall- oder Bot-Schutz (z.&nbsp;B. Cloudflare/DataDome WAF) und verhindert das automatische serverseitige Auslesen im Reader Mode.</p>`,
    readingTimeMinutes: 1,
    isFallback: true,
  };
};

function parseRawHtmlToArticle(
  rawHtml: string,
  targetUrl: string,
  domain: string,
): ArticleData | null {
  const dom = new JSDOM(cleanHtmlForJsdom(rawHtml), { url: targetUrl });
  const doc = dom.window.document;

  const ogImage = doc
    .querySelector('meta[property="og:image"]')
    ?.getAttribute("content");
  const twitterImage = doc
    .querySelector('meta[name="twitter:image"]')
    ?.getAttribute("content");
  let leadImage: string | undefined = undefined;

  const candidateImage = ogImage || twitterImage;
  if (candidateImage) {
    try {
      leadImage = new URL(candidateImage, targetUrl).toString();
    } catch {
      leadImage = candidateImage;
    }
  }

  const pubDateMeta =
    doc
      .querySelector('meta[property="article:published_time"]')
      ?.getAttribute("content") ||
    doc.querySelector('meta[name="pubdate"]')?.getAttribute("content") ||
    doc.querySelector("time")?.getAttribute("datetime") ||
    doc.querySelector("time")?.textContent?.trim();

  let formattedDate: string | undefined = undefined;
  if (pubDateMeta) {
    try {
      const dateObj = new Date(pubDateMeta);
      if (!isNaN(dateObj.getTime())) {
        formattedDate = dateObj.toLocaleDateString("de-DE", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      }
    } catch {
      formattedDate = pubDateMeta;
    }
  }

  REMOVE_BEFORE_PARSING.forEach((sel) => {
    try {
      doc.querySelectorAll(sel).forEach((el) => el.remove());
    } catch {
      // Ignore
    }
  });

  const reader = new Readability(doc);
  const parsedArticle = reader.parse();

  const title =
    parsedArticle?.title?.trim() ||
    doc.title?.trim() ||
    `Artikel auf ${domain}`;
  const rawContentHtml = parsedArticle?.content || "";
  if (
    !rawContentHtml ||
    (parsedArticle?.textContent?.trim()?.length || 0) < 50
  ) {
    return null;
  }

  const contentDom = new JSDOM(rawContentHtml, { url: targetUrl });
  const contentDoc = contentDom.window.document;

  contentDoc.querySelectorAll("a").forEach((a) => {
    const href = a.getAttribute("href");
    if (href) {
      try {
        a.setAttribute("href", new URL(href, targetUrl).toString());
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer");
      } catch {
        // Keep
      }
    }
  });

  contentDoc.querySelectorAll("img").forEach((img) => {
    const src =
      img.getAttribute("src") ||
      img.getAttribute("data-src") ||
      img.getAttribute("srcset");
    if (src) {
      try {
        const cleanSrc = src.split(",")[0].split(" ")[0];
        img.setAttribute("src", new URL(cleanSrc, targetUrl).toString());
        img.removeAttribute("srcset");
        img.removeAttribute("data-src");
        img.setAttribute("loading", "lazy");
      } catch {
        img.remove();
      }
    } else {
      img.remove();
    }
  });

  const imagesInContent = Array.from(contentDoc.querySelectorAll("img"));
  if (imagesInContent.length > 0) {
    const firstImgSrc = imagesInContent[0].getAttribute("src");
    if (firstImgSrc) {
      if (!leadImage) {
        leadImage = firstImgSrc;
        imagesInContent[0].remove();
      } else if (
        leadImage === firstImgSrc ||
        leadImage.includes(firstImgSrc) ||
        firstImgSrc.includes(leadImage)
      ) {
        imagesInContent[0].remove();
      }
    }
  }

  const firstH1 = contentDoc.querySelector("h1");
  if (firstH1) {
    const h1Text = firstH1.textContent?.trim().toLowerCase() || "";
    const articleTitleText = title.toLowerCase();
    if (h1Text === articleTitleText || articleTitleText.includes(h1Text)) {
      firstH1.remove();
    }
  }

  contentDoc.querySelectorAll("p, div, blockquote").forEach((el) => {
    const text = el.textContent?.trim().toLowerCase() || "";
    if (
      (text.includes("subscribe to") ||
        text.includes("newsletter") ||
        text.includes("abonnieren sie") ||
        text.includes("get the latest news in your inbox") ||
        text.includes("sign up for our")) &&
      text.length < 150
    ) {
      el.remove();
    }
  });

  const contentHtml = contentDoc.body.innerHTML.trim();
  const wordCount = (contentDoc.body.textContent || "").split(/\s+/).length;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  return {
    title,
    domain,
    originalUrl: targetUrl,
    date: formattedDate,
    leadImage,
    contentHtml,
    readingTimeMinutes,
  };
}

export type ReaderOptions = {
  // Shows the "Zusammenfassen" button (needs a configured summary provider)
  summarize?: boolean;
};

export const renderReaderHtml = (
  article: ArticleData,
  { summarize = false }: ReaderOptions = {},
): string => {
  const canSummarize = summarize && !article.isFallback;
  return `<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    ${renderPwaHead()}
    <meta name="robots" content="noindex, nofollow, noarchive, nosnippet">
    <meta name="googlebot" content="noindex, nofollow, noarchive, nosnippet">
    <title>${escapeHtml(article.title)} - Reader Mode</title>
    <link rel="icon" type="image/png" href="/favicon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    ${READER_FONTS_LINK}
    <script>${READER_TYPOGRAPHY_EARLY_SCRIPT}
    </script>
    <style>${READER_TYPOGRAPHY_CSS}

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        body {
            background-color: var(--bg-color);
            color: var(--text-primary);
            font-family: var(--font-family);
            line-height: 1.7;
            min-height: 100vh;
            min-height: 100dvh;
            display: flex;
            flex-direction: column;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            text-rendering: optimizeLegibility;
            transition: background-color 0.2s ease, color 0.2s ease;
        }

        body.is-swiping-back {
            box-shadow: -12px 0 32px rgba(0, 0, 0, 0.5);
        }

        /* Slim, custom scrollbar */
        ::-webkit-scrollbar {
            width: 6px;
            height: 6px;
        }
        ::-webkit-scrollbar-track {
            background: var(--bg-color);
        }
        ::-webkit-scrollbar-thumb {
            background: var(--scrollbar-thumb);
            border-radius: 3px;
        }
        ::-webkit-scrollbar-thumb:hover {
            background: var(--scrollbar-thumb-hover);
        }

        header {
            background: var(--header-bg);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border-bottom: 1px solid var(--border-color);
            position: sticky;
            top: 0;
            z-index: 100;
            padding: calc(8px + env(safe-area-inset-top, 0px)) calc(12px + env(safe-area-inset-right, 0px)) 8px calc(12px + env(safe-area-inset-left, 0px));
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            view-transition-name: app-header;
            transition: background-color 0.2s ease, border-color 0.2s ease;
        }

        .header-title {
            flex: 1;
            min-width: 0;
            font-size: 0.88rem;
            font-weight: 600;
            text-align: center;
            color: var(--text-primary);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            opacity: 0;
            transform: translateY(6px);
            transition: opacity 0.25s ease, transform 0.25s ease;
        }

        header.show-title .header-title {
            opacity: 1;
            transform: none;
        }

        .reading-progress {
            position: absolute;
            left: 0;
            bottom: -1px;
            height: 2px;
            width: 100%;
            transform-origin: left;
            transform: scaleX(0);
            background: linear-gradient(90deg, var(--accent-color), var(--accent-hover));
        }

        .btn:active {
            transform: scale(0.94);
        }

        .nav-actions {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            text-decoration: none;
            color: var(--text-secondary);
            font-size: 0.82rem;
            font-weight: 500;
            padding: 6px 12px;
            border-radius: 8px;
            background-color: var(--btn-bg);
            border: 1px solid var(--border-color);
            transition: all 0.2s ease;
            cursor: pointer;
        }

        @media (hover: hover) {
            .btn:hover {
                color: var(--text-primary);
                background-color: var(--btn-hover-bg);
                border-color: var(--btn-hover-border);
            }
        }

        /* Must come after .btn so padding/size are not overridden */
        .icon-btn {
            width: 40px;
            height: 40px;
            padding: 0;
            justify-content: center;
            flex-shrink: 0;
        }

        .icon-btn svg {
            width: 20px;
            height: 20px;
        }

        .back-btn {
            height: 40px;
            padding-left: 8px;
        }

        #save-btn.is-saved {
            color: var(--accent-color);
        }

        #save-btn.is-saved svg {
            fill: currentColor;
        }

        .toolbar-sep,
        .original-label {
            display: none;
        }

        html.is-embedded header {
            padding: 5px 10px 5px 16px;
            min-height: 40px;
        }

        html.is-embedded #back-btn {
            display: none !important;
        }

        html.is-embedded #close-btn {
            display: inline-flex !important;
        }

        /* Embedded toolbar: quiet ghost buttons, only "Original" is highlighted */
        html.is-embedded header .btn {
            position: relative;
        }

        html.is-embedded .icon-btn {
            width: 30px;
            height: 30px;
            border-radius: 8px;
            background: transparent;
            border-color: transparent;
        }

        html.is-embedded .icon-btn svg {
            width: 16px;
            height: 16px;
        }

        @media (hover: hover) {
            html.is-embedded .icon-btn:hover {
                background: var(--btn-hover-bg);
                border-color: transparent;
            }
        }

        html.is-embedded .nav-actions {
            gap: 2px;
        }

        html.is-embedded .toolbar-sep {
            display: block;
            width: 1px;
            height: 18px;
            margin: 0 6px;
            background: var(--border-color);
        }

        html.is-embedded #original-btn {
            width: auto;
            height: 28px;
            padding: 0 10px;
            gap: 6px;
            margin-right: 4px;
            background: var(--accent-glow);
            border-color: var(--accent-border);
            font-size: 0.76rem;
            font-weight: 600;
        }

        html.is-embedded #original-btn svg {
            width: 14px;
            height: 14px;
        }

        html.is-embedded .original-label {
            display: inline;
        }

        html.is-embedded header .summary-btn {
            height: 28px;
            padding: 0 10px;
            background: transparent;
            border-color: transparent;
            color: var(--text-secondary);
            font-size: 0.76rem;
            font-weight: 600;
        }

        @media (hover: hover) {
            html.is-embedded header .summary-btn:hover {
                background: var(--btn-hover-bg);
                color: var(--text-primary);
            }
        }

        html.is-embedded .embedded-source {
            display: inline-flex !important;
            align-items: center;
            gap: 8px;
            min-width: 0;
            font-size: 0.78rem;
            font-weight: 500;
            color: var(--text-secondary);
            white-space: nowrap;
        }

        .source-icon {
            position: relative;
            width: 16px;
            height: 16px;
            flex-shrink: 0;
        }

        .source-letter,
        .source-favicon {
            position: absolute;
            inset: 0;
            width: 16px;
            height: 16px;
            border-radius: 4px;
        }

        .source-letter {
            display: flex;
            align-items: center;
            justify-content: center;
            background: var(--accent-glow);
            color: var(--accent-color);
            font-size: 0.6rem;
            font-weight: 800;
            text-transform: uppercase;
        }

        .source-favicon {
            object-fit: contain;
            background: var(--bg-color);
        }

        html.is-embedded .reader-container {
            padding: 20px calc(24px + env(safe-area-inset-right, 0px)) 48px calc(24px + env(safe-area-inset-left, 0px));
        }

        html.is-embedded .article-header {
            margin-bottom: 20px;
            padding-bottom: 16px;
        }

        html.is-embedded .article-title {
            font-size: 1.55rem;
            line-height: 1.28;
            margin-bottom: 10px;
        }

        /* The toolbar already names the source */
        html.is-embedded .domain-badge {
            display: none;
        }

        html.is-embedded .article-meta {
            font-size: 0.78rem;
            gap: 8px;
        }

        html.is-embedded .lead-image {
            max-height: 260px;
            margin-bottom: 20px;
            border-radius: 10px;
        }

        html.is-embedded #app-splash {
            display: none !important;
        }

        html.is-embedded footer {
            padding-bottom: 24px;
        }

        .btn-primary {
            background-color: var(--accent-glow);
            color: var(--accent-color);
            border-color: var(--accent-border);
            font-weight: 600;
        }

        @media (hover: hover) {
            .btn-primary:hover {
                background-color: var(--seg-active-bg);
                color: var(--accent-hover);
                border-color: var(--seg-active-border);
            }
        }

        .reader-container {
            width: 100%;
            max-width: var(--reader-max-width, 650px);
            margin: 0 auto;
            padding: 28px calc(22px + env(safe-area-inset-right, 0px)) 64px calc(22px + env(safe-area-inset-left, 0px));
            flex: 1;
            transition: max-width 0.2s ease;
        }

        .article-header {
            margin-bottom: 26px;
            padding-bottom: 20px;
            border-bottom: 1px solid var(--border-color);
        }

        .domain-badge {
            display: inline-block;
            background-color: var(--accent-glow);
            color: var(--accent-color);
            font-size: 0.75rem;
            font-weight: 600;
            padding: 3px 10px;
            border-radius: 20px;
            border: 1px solid var(--accent-border);
            margin-bottom: 12px;
            text-transform: lowercase;
        }

        .article-title {
            font-family: var(--reader-font-family);
            font-size: 1.72rem;
            font-weight: 700;
            line-height: 1.28;
            letter-spacing: -0.02em;
            color: var(--reader-text-strong);
            margin-bottom: 12px;
            text-wrap: balance;
            view-transition-name: article-title;
        }

        .article-meta {
            display: flex;
            align-items: center;
            gap: 12px;
            font-size: 0.8rem;
            color: var(--text-muted);
        }

        .lead-image {
            width: 100%;
            max-height: 380px;
            object-fit: cover;
            border-radius: 12px;
            margin-bottom: 26px;
            border: 1px solid var(--border-color);
        }

        /* Article Body Styling - Effortless, low-friction reading typography */
        .article-body {
            font-family: var(--reader-font-family);
            font-size: var(--reader-font-size, 19px);
            line-height: var(--reader-line-height, 1.85);
            letter-spacing: var(--reader-letter-spacing, 0.008em);
            word-spacing: var(--reader-word-spacing, 0.03em);
            color: var(--reader-text);
            overflow-wrap: break-word;
            font-kerning: normal;
        }

        .article-body p {
            margin-bottom: var(--reader-paragraph-gap, 1.55em);
            text-wrap: pretty;
        }

        .article-body strong,
        .article-body b {
            color: var(--reader-text-strong);
            font-weight: 600;
        }

        .article-body h1,
        .article-body h2,
        .article-body h3,
        .article-body h4 {
            font-family: var(--reader-font-family);
            color: var(--reader-text-strong);
            font-weight: 700;
            margin-top: 1.9em;
            margin-bottom: 0.65em;
            line-height: 1.32;
            letter-spacing: -0.01em;
            text-wrap: balance;
        }

        .article-body h2 { font-size: 1.32em; }
        .article-body h3 { font-size: 1.15em; }
        .article-body h4 { font-size: 1.04em; }

        .article-body a {
            color: var(--accent-color);
            text-decoration: underline;
            text-decoration-thickness: 1px;
            text-underline-offset: 4px;
        }

        .article-body a:hover {
            color: var(--accent-hover);
        }

        .article-body ul,
        .article-body ol {
            margin-bottom: var(--reader-paragraph-gap, 1.55em);
            padding-left: 1.45em;
        }

        .article-body li {
            margin-bottom: 0.65em;
            padding-left: 0.2em;
        }

        .article-body li::marker {
            color: var(--accent-color);
        }

        .article-body blockquote {
            border-left: 3px solid var(--accent-color);
            background: var(--quote-bg);
            padding: 14px 20px;
            margin: 1.65em 0;
            border-radius: 0 10px 10px 0;
            color: var(--text-secondary);
            font-style: italic;
        }

        .article-body blockquote p:last-child {
            margin-bottom: 0;
        }

        .article-body img {
            max-width: 100%;
            height: auto;
            border-radius: 10px;
            margin: 1.65em 0;
            display: block;
            border: 1px solid var(--border-color);
        }

        .article-body pre {
            background-color: var(--pre-bg);
            padding: 14px 18px;
            border-radius: 10px;
            overflow-x: auto;
            font-size: 0.85em;
            line-height: 1.55;
            letter-spacing: 0;
            word-spacing: 0;
            margin: 1.65em 0;
            border: 1px solid var(--border-color);
        }

        .article-body pre code {
            background: transparent;
            padding: 0;
        }

        .article-body code {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            background-color: var(--code-bg);
            padding: 2px 6px;
            border-radius: 5px;
            font-size: 0.86em;
            letter-spacing: 0;
            word-spacing: 0;
        }

        .original-banner {
            margin-top: 40px;
            padding: 20px;
            border-radius: 12px;
            background-color: var(--card-bg);
            border: 1px solid var(--border-color);
            text-align: center;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 12px;
        }

        .original-banner p {
            font-size: 0.88rem;
            color: var(--text-secondary);
        }

        .article-meta > span {
            white-space: nowrap;
        }

        .summary-btn {
            margin-left: auto;
            flex-shrink: 0;
            padding: 5px 12px;
            border-radius: 20px;
        }

        .summary-btn svg {
            width: 15px;
            height: 15px;
        }

        .summary-btn.is-loading svg {
            animation: summary-spin 1s linear infinite;
        }

        .summary-btn:disabled {
            cursor: progress;
        }

        @keyframes summary-spin {
            to { transform: rotate(360deg); }
        }

        .summary-card {
            margin-bottom: 26px;
            padding: 16px 20px;
            border-radius: 12px;
            background: linear-gradient(180deg, var(--summary-bg-start), var(--summary-bg-end));
            border: 1px solid var(--summary-border);
        }

        .summary-card-header {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 10px;
            font-size: 0.75rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: var(--accent-color);
        }

        .summary-meta {
            font-weight: 500;
            text-transform: none;
            letter-spacing: 0;
            color: var(--text-muted);
        }

        .summary-body {
            font-family: var(--reader-font-family);
            font-size: calc(var(--reader-font-size, 19px) * 0.94);
            line-height: var(--reader-line-height, 1.85);
            letter-spacing: var(--reader-letter-spacing, 0.008em);
            word-spacing: var(--reader-word-spacing, 0.03em);
            color: var(--reader-text);
        }

        .summary-body p {
            margin-bottom: 0.8em;
        }

        .summary-body ul {
            padding-left: 1.35em;
        }

        .summary-body li {
            margin-bottom: 0.5em;
        }

        .summary-body li:last-child,
        .summary-body p:last-child {
            margin-bottom: 0;
        }

        .summary-body strong {
            color: var(--reader-text-strong);
        }

        .summary-error {
            color: var(--summary-error);
        }

        .summary-skeleton {
            height: 0.9em;
            margin: 0.55em 0;
            border-radius: 4px;
            background: linear-gradient(90deg, var(--skeleton-a), var(--skeleton-b), var(--skeleton-a));
            background-size: 200% 100%;
            animation: summary-shimmer 1.4s ease-in-out infinite;
        }

        @keyframes summary-shimmer {
            from { background-position: 100% 0; }
            to { background-position: -100% 0; }
        }

        html.is-embedded .summary-card {
            margin-bottom: 20px;
            padding: 14px 18px;
        }

        footer {
            background-color: var(--card-bg);
            border-top: 1px solid var(--border-color);
            padding: 12px 12px calc(12px + env(safe-area-inset-bottom, 0px));
            text-align: center;
            font-size: 0.72rem;
            color: var(--text-muted);
        }
    </style>
</head>
<body>
    ${renderPwaBodyStart()}
    <header>
        <div class="nav-actions">
            <button class="btn back-btn" type="button" id="back-btn" aria-label="Zurück">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                Zurück
            </button>
            <span class="embedded-source" hidden>
                <span class="source-icon" aria-hidden="true">
                    <span class="source-letter">${escapeHtml(article.domain.charAt(0))}</span>
                    <img class="source-favicon" src="${escapeHtmlAttr(`https://${article.domain}/favicon.ico`)}" width="16" height="16" alt="" onerror="this.remove()">
                </span>
                ${escapeHtml(article.domain)}
            </span>
        </div>
        <div class="header-title" aria-hidden="true">${escapeHtml(article.title)}</div>
        <div class="nav-actions">
            ${renderTypographyButton()}
            <button class="btn icon-btn" type="button" id="save-btn" aria-label="Merken" aria-pressed="false" data-tip="${tip("Merken", "save")}">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
            </button>
            <button class="btn icon-btn" type="button" id="share-btn" aria-label="Teilen" data-tip="${tip("Teilen")}" hidden>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>
            </button>
            <span class="toolbar-sep" aria-hidden="true"></span>
            <a href="${escapeHtmlAttr(article.originalUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary icon-btn" id="original-btn" aria-label="Original öffnen" data-tip="${tip("Original im Browser öffnen", "original")}">
                <span class="original-label">Original</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>
            </a>
            <button class="btn icon-btn" type="button" id="close-btn" aria-label="Reader schließen" data-tip="${tip("Reader schließen", "close")}" hidden>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
        </div>
        <div class="reading-progress"></div>
    </header>
    ${renderTypographyPopover()}

    <main class="reader-container">
        <article>
            <div class="article-header">
                <span class="domain-badge">${escapeHtml(article.domain)}</span>
                <h1 class="article-title">${escapeHtml(article.title)}</h1>
                <div class="article-meta">
                    ${article.date ? `<span>${escapeHtml(article.date)}</span> •` : ""}
                    <span>~${article.readingTimeMinutes} Min. Lesezeit</span>
                    ${
                      canSummarize
                        ? `<button class="btn btn-primary summary-btn" type="button" id="summary-btn" aria-controls="summary-card" aria-expanded="false" data-tip="${tip("KI-Zusammenfassung", "summary")}">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>
                        <span class="summary-btn-label">Zusammenfassen</span>
                    </button>`
                        : ""
                    }
                </div>
            </div>

            ${
              canSummarize
                ? `<section class="summary-card" id="summary-card" aria-live="polite" hidden>
                <div class="summary-card-header">
                    <span>Zusammenfassung</span>
                    <span class="summary-meta" id="summary-meta"></span>
                </div>
                <div class="summary-body" id="summary-body"></div>
            </section>`
                : ""
            }

            ${
              article.leadImage
                ? `<img src="${escapeHtmlAttr(article.leadImage)}" alt="" class="lead-image" />`
                : ""
            }

            <div class="article-body">
                ${article.contentHtml}
            </div>

            <div class="original-banner">
                <p>Du liest im Reader Mode. Möchtest du die vollständige Originalseite besuchen?</p>
                <a href="${escapeHtmlAttr(article.originalUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
                    Originalseite auf ${escapeHtml(article.domain)} öffnen ↗
                </a>
            </div>
        </article>
    </main>

    <footer>
        Reader Mode • TLDR RSS Reader
    </footer>

    <script>
        // Preserve password query param on original link if present
        const urlParams = new URLSearchParams(window.location.search);
        const password = urlParams.get('password');
        if (password) {
            document.querySelectorAll('a').forEach(link => {
                try {
                    const hrefUrl = new URL(link.href, window.location.origin);
                    if (hrefUrl.origin === window.location.origin) {
                        hrefUrl.searchParams.set('password', password);
                        link.href = hrefUrl.pathname + hrefUrl.search;
                    }
                } catch (e) {}
            });
        }

        const articleLink = urlParams.get('url');

        function goBack(transitionType) {
            window.tldrApp.setTransition({ type: transitionType, link: transitionType === 'pop' ? articleLink : null });
            if (history.length > 1) {
                history.back();
            } else {
                // Opened directly (e.g. in a new tab): fall back to the feed overview
                location.href = '/feed.html' + (password ? '?password=' + encodeURIComponent(password) : '');
            }
        }

        document.getElementById('back-btn').addEventListener('click', () => goBack('pop'));

        const isEmbedded = window.self !== window.top || urlParams.get('embedded') === '1';
        if (isEmbedded) {
            document.documentElement.classList.add('is-embedded');
            const closeBtn = document.getElementById('close-btn');
            if (closeBtn) {
                closeBtn.hidden = false;
                closeBtn.addEventListener('click', () => {
                    window.parent.postMessage({ type: 'close-reader' }, '*');
                });
            }
            // In the split view the summary action lives in the toolbar
            const summaryButton = document.getElementById('summary-btn');
            const shareButton = document.getElementById('share-btn');
            if (summaryButton && shareButton && shareButton.parentNode) {
                shareButton.parentNode.insertBefore(summaryButton, shareButton);
            }
            // Shortcuts are handled by the feed page; arrow keys keep scrolling the article
            const FORWARDED_KEYS = ['j', 'k', 'J', 'K', ' ', 'Enter', 'o', 'O', 'm', 'M', 'f', 'F', 's', 'S', 'r', 'R', 'v', 'V', 'a', 'A', '?', 'Escape'];
            window.addEventListener('keydown', (e) => {
                if (window.tldrReaderPrefs && window.tldrReaderPrefs.isPopoverOpen()) return;
                if (e.metaKey || e.ctrlKey || e.altKey || !FORWARDED_KEYS.includes(e.key)) return;
                const target = e.target;
                const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
                if (tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return;
                // Keyboard-focused buttons (and links, for Enter) keep their native activation
                if ((e.key === ' ' || e.key === 'Enter') && target && target.closest) {
                    const control = target.closest(e.key === ' ' ? 'button, [role="button"]' : 'button, a, [role="button"]');
                    if (control && control.matches(':focus-visible')) return;
                }
                if ((e.key === 'a' || e.key === 'A') && !e.shiftKey) return;
                e.preventDefault();
                window.parent.postMessage({ type: 'reader-keydown', key: e.key, shiftKey: e.shiftKey, repeat: e.repeat }, window.location.origin);
            });
            try {
                window.parent.postMessage({ type: 'reader-ready', url: articleLink }, '*');
            } catch (e) {}
        }

        // Merkliste: in the split view the feed page owns the state, on its own the reader asks the server
        const saveBtn = document.getElementById('save-btn');
        const SAVED_STATUS_KEY = 'tldr-saved-status';
        const setSaveState = (saved) => {
            saveBtn.classList.toggle('is-saved', saved);
            saveBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
            saveBtn.setAttribute('aria-label', saved ? 'Von der Merkliste entfernen' : 'Merken');
        };
        const withPassword = (path) => password ? path + '&password=' + encodeURIComponent(password) : path;
        if (isEmbedded) {
            window.addEventListener('message', (e) => {
                if (e.origin !== window.location.origin || !e.data || e.data.type !== 'save-state') return;
                if (e.data.url === articleLink) setSaveState(!!e.data.saved);
            });
            saveBtn.addEventListener('click', () => {
                window.parent.postMessage({ type: 'toggle-save', url: articleLink }, window.location.origin);
            });
        } else if (articleLink) {
            fetch(withPassword('/save-status?link=' + encodeURIComponent(articleLink)), { credentials: 'same-origin', cache: 'no-store' })
                .then(res => res.ok ? res.json() : null)
                .then(data => { if (data) setSaveState(!!data.saved); })
                .catch(() => {});
            saveBtn.addEventListener('click', () => {
                const saved = !saveBtn.classList.contains('is-saved');
                setSaveState(saved);
                window.tldrApp.haptic();
                fetch(withPassword((saved ? '/save' : '/unsave') + '?link=' + encodeURIComponent(articleLink)), {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title: ${JSON.stringify(article.title).replace(/</g, "\\u003c")} })
                }).then(res => {
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    // The feed list picks this up even when it comes back from the cache
                    try {
                        const status = JSON.parse(localStorage.getItem(SAVED_STATUS_KEY) || '{}');
                        delete status[articleLink];
                        status[articleLink] = { saved: saved, at: Date.now() };
                        localStorage.setItem(SAVED_STATUS_KEY, JSON.stringify(status));
                    } catch (err) {}
                    window.tldrApp.toast(saved ? 'Gemerkt' : 'Von der Merkliste entfernt');
                }).catch(() => {
                    setSaveState(!saved);
                    window.tldrApp.toast(navigator.onLine ? 'Merken fehlgeschlagen' : 'Du bist offline');
                });
            });
        } else {
            saveBtn.hidden = true;
        }

        // Native share sheet where available
        const shareBtn = document.getElementById('share-btn');
        if (navigator.share) {
            shareBtn.hidden = false;
            shareBtn.addEventListener('click', () => {
                navigator.share({
                    title: ${JSON.stringify(article.title).replace(/</g, "\\u003c")},
                    url: ${JSON.stringify(article.originalUrl).replace(/</g, "\\u003c")}
                }).catch(() => {});
            });
        }

        // AI summary on demand (src/summary.ts), loaded once and then toggled
        const summaryBtn = document.getElementById('summary-btn');
        if (summaryBtn) {
            const summaryCard = document.getElementById('summary-card');
            const summaryBody = document.getElementById('summary-body');
            const summaryMeta = document.getElementById('summary-meta');
            const summaryLabel = summaryBtn.querySelector('.summary-btn-label');
            let summaryState = 'idle';

            const setSummaryVisible = (visible) => {
                summaryCard.hidden = !visible;
                summaryBtn.setAttribute('aria-expanded', String(visible));
                if (summaryState === 'done') {
                    summaryLabel.textContent = visible ? 'Ausblenden' : 'Zusammenfassung';
                }
            };

            summaryBtn.addEventListener('click', async () => {
                if (summaryState === 'loading') return;
                if (summaryState === 'done') {
                    setSummaryVisible(summaryCard.hidden);
                    return;
                }

                summaryState = 'loading';
                summaryBtn.disabled = true;
                summaryBtn.classList.add('is-loading');
                summaryLabel.textContent = 'Lädt…';
                summaryMeta.textContent = '';
                summaryBody.innerHTML = '<div class="summary-skeleton" style="width: 92%"></div><div class="summary-skeleton" style="width: 78%"></div><div class="summary-skeleton" style="width: 85%"></div>';
                setSummaryVisible(true);

                try {
                    const articleBody = document.querySelector('.article-body');
                    const response = await fetch('/summary' + (password ? '?password=' + encodeURIComponent(password) : ''), {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            url: ${JSON.stringify(article.originalUrl).replace(/</g, "\\u003c")},
                            title: ${JSON.stringify(article.title).replace(/</g, "\\u003c")},
                            text: (articleBody ? articleBody.innerText : '').slice(0, ${MAX_ARTICLE_CHARS})
                        })
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok || !data.summaryHtml) {
                        throw new Error(data.error || 'Server antwortet mit ' + response.status);
                    }
                    // summaryHtml is escaped on the server
                    summaryBody.innerHTML = data.summaryHtml;
                    if (window.tldrReaderPrefs) window.tldrReaderPrefs.refresh();
                    summaryMeta.textContent = '≈ ' + data.readingSeconds + ' Sek. Lesezeit';
                    if (data.model) summaryMeta.title = 'Modell: ' + data.model;
                    summaryState = 'done';
                    setSummaryVisible(true);
                    window.tldrApp.haptic();
                } catch (error) {
                    summaryState = 'idle';
                    summaryLabel.textContent = 'Erneut versuchen';
                    summaryBody.innerHTML = '';
                    const message = document.createElement('p');
                    message.className = 'summary-error';
                    message.textContent = 'Zusammenfassung fehlgeschlagen: ' + (error && error.message ? error.message : error);
                    summaryBody.appendChild(message);
                } finally {
                    summaryBtn.disabled = false;
                    summaryBtn.classList.remove('is-loading');
                }
            });
        }

        // Collapse the title into the header once it scrolls away, and show reading progress
        const header = document.querySelector('header');
        const progress = document.querySelector('.reading-progress');
        const articleTitle = document.querySelector('.article-title');
        if ('IntersectionObserver' in window && articleTitle) {
            new IntersectionObserver(([entry]) => {
                header.classList.toggle('show-title', !entry.isIntersecting && entry.boundingClientRect.top < 0);
            }, { rootMargin: '-' + header.offsetHeight + 'px 0px 0px 0px' }).observe(articleTitle);
        }
        let progressFrame = null;
        const updateProgress = () => {
            progressFrame = null;
            const max = document.documentElement.scrollHeight - window.innerHeight;
            progress.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
        };
        window.addEventListener('scroll', () => {
            if (!progressFrame) progressFrame = requestAnimationFrame(updateProgress);
        }, { passive: true });
        updateProgress();

        // iOS home screen apps have no back gesture: swipe from the left edge to go back
        if (window.navigator.standalone === true) {
            let startX = 0;
            let startY = 0;
            let dragging = false;
            let decided = false;
            let offset = 0;
            const body = document.body;

            window.addEventListener('touchstart', (e) => {
                if (e.touches.length !== 1 || e.touches[0].clientX > 24) return;
                startX = e.touches[0].clientX;
                startY = e.touches[0].clientY;
                dragging = true;
                decided = false;
                offset = 0;
            }, { passive: true });

            window.addEventListener('touchmove', (e) => {
                if (!dragging) return;
                const dx = e.touches[0].clientX - startX;
                const dy = e.touches[0].clientY - startY;
                if (!decided) {
                    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                    decided = true;
                    if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) {
                        dragging = false;
                        return;
                    }
                    body.classList.add('is-swiping-back');
                    body.style.transition = 'none';
                }
                e.preventDefault();
                offset = Math.max(0, dx);
                body.style.transform = 'translateX(' + offset + 'px)';
            }, { passive: false });

            const endSwipe = () => {
                if (!dragging) return;
                dragging = false;
                if (!decided) return;
                const width = window.innerWidth;
                body.style.transition = 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)';
                if (offset > width * 0.3) {
                    window.tldrApp.haptic();
                    body.style.transform = 'translateX(' + width + 'px)';
                    // The page is already off screen, so it should not take part in the transition
                    header.style.viewTransitionName = 'none';
                    if (articleTitle) articleTitle.style.viewTransitionName = 'none';
                    setTimeout(() => goBack('swipe-back'), 200);
                } else {
                    body.style.transform = '';
                    setTimeout(() => body.classList.remove('is-swiping-back'), 250);
                }
            };
            window.addEventListener('touchend', endSwipe, { passive: true });
            window.addEventListener('touchcancel', endSwipe, { passive: true });

            // Coming back via bfcache after a swipe: reset the page
            window.addEventListener('pageshow', (e) => {
                if (!e.persisted) return;
                body.style.transition = 'none';
                body.style.transform = '';
                body.classList.remove('is-swiping-back');
                header.style.viewTransitionName = '';
                if (articleTitle) articleTitle.style.viewTransitionName = '';
            });
        }
        ${READER_TYPOGRAPHY_SCRIPT}
    </script>
    ${PWA_BODY_END}
</body>
</html>`;
};

function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}

function escapeHtmlAttr(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
