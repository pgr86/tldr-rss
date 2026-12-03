import { writeFile } from "fs/promises";

import type { SavedArticle } from "./bookmarks";
import { FEEDS } from "./config";
import { sourceHost, splitReadingTime } from "./postMeta";
import { PWA_BODY_END, renderPwaBodyStart, renderPwaHead } from "./pwa";
import { isRead } from "./readStatus";
import { renderShortcutDialog, SHORTCUT_DIALOG_CSS, tip } from "./shortcuts";
import { logger } from "./util";

type Post = {
  title: string;
  date: string;
  content: string;
  link: string;
  image?: string;
  /** Feed the post comes from, shown on the Merkliste */
  feed?: string;
};

const SAVED_FEED = "saved";

const BOOKMARK_ICON = (size: number): string =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;

/**
 * Generates a minimal HTML page listing articles for AI consumption
 * @param feedName - Name of the feed (e.g., "tech")
 * @param posts - Array of posts to include
 * @param maxArticles - Maximum number of articles to include (default: 50)
 */
export const writeHtmlFeed = async (
  feedName: string,
  posts: Post[],
  maxArticles = 50,
): Promise<void> => {
  logger.info(`Creating HTML feed for ${feedName} 📄`);

  await writeFile(
    `./site/${feedName}.html`,
    renderHtmlFeed(feedName, posts, maxArticles),
    "utf8",
  );
};

const formatDate = (dateStr: string): string => {
  try {
    const date = new Date(dateStr);
    const now = new Date();

    // Clear hours to compare calendar days
    const cleanDate = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    );
    const cleanNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const diffTime = cleanNow.getTime() - cleanDate.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return "Heute";
    } else if (diffDays === 1) {
      return "Gestern";
    } else if (diffDays < 7) {
      return `vor ${diffDays} Tagen`;
    }

    return date.toLocaleDateString("de-DE", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
};

export const getDisplayName = (feed: string): string => {
  if (feed === "ai") return "AI";
  if (feed === "devops") return "DevOps";
  return feed.charAt(0).toUpperCase() + feed.slice(1);
};

const getPageTitle = (feedName: string): string => {
  if (feedName === SAVED_FEED) return "Merkliste";
  if (feedName === "leadership") return "Leadership in Tech";
  return `TLDR ${getDisplayName(feedName)}`;
};

/**
 * @param feedLinks - Hashed links (see linkHash) of the other feeds, for the unread counts on the tabs
 * @param savedLinks - Links on the Merkliste
 */
export const renderHtmlFeed = (
  feedName: string,
  posts: Post[],
  maxArticles = 50,
  feedLinks: Record<string, string[]> = {},
  savedLinks: string[] = [],
): string => {
  if (posts.length === 0) {
    throw new Error(`No posts found for ${feedName}`);
  }

  // Sort posts by date (most recent first)
  const sortedPosts = posts
    .sort(
      (first, second) =>
        new Date(second.date).getTime() - new Date(first.date).getTime(),
    )
    .slice(0, maxArticles);

  return renderFeedPage(feedName, sortedPosts, feedLinks, savedLinks);
};

/** The Merkliste: saved articles of all feeds, most recently saved first */
export const renderSavedFeed = (
  saved: SavedArticle[],
  feedLinks: Record<string, string[]> = {},
): string =>
  renderFeedPage(
    SAVED_FEED,
    saved,
    feedLinks,
    saved.map((bookmark) => bookmark.link),
  );

const renderFeedPage = (
  feedName: string,
  sortedPosts: Post[],
  feedLinks: Record<string, string[]>,
  savedLinks: string[],
): string => {
  const isSavedView = feedName === SAVED_FEED;
  const pageTitle = getPageTitle(feedName);
  const savedSet = new Set(savedLinks);

  // Generate tab HTML links, the Merkliste first
  const savedTab = `<a href="/${SAVED_FEED}.html" class="tab-btn tab-saved ${isSavedView ? "active" : ""}" data-feed="${SAVED_FEED}">${BOOKMARK_ICON(12)}Merkliste<span class="tab-count" hidden></span></a>
                <span class="tab-divider" aria-hidden="true"></span>`;
  const tabsHtml = [
    savedTab,
    ...FEEDS.map((f) => {
      const active = f === feedName;
      const displayName = getDisplayName(f);
      return `<a href="/${f}.html" class="tab-btn ${active ? "active" : ""}" data-feed="${f}">${displayName}<span class="tab-count" hidden></span></a>`;
    }),
  ].join("\n                ");

  // Generate responsive, beautiful HTML optimized for Vivaldi sidebar and panels
  return `<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    ${renderPwaHead()}
    <meta name="robots" content="noindex, nofollow, noarchive, nosnippet">
    <meta name="googlebot" content="noindex, nofollow, noarchive, nosnippet">
    <meta name="description" content="${pageTitle} Feed Reader">
    <title>${pageTitle}</title>
    <link rel="icon" type="image/png" href="/favicon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg-color: #0b0f19;
            --card-bg: #111827;
            --card-hover: #1f2937;
            --text-primary: #f3f4f6;
            --text-secondary: #9ca3af;
            --text-muted: #6b7280;
            --accent-color: #38bdf8;
            --accent-glow: rgba(56, 189, 248, 0.15);
            --border-color: rgba(255, 255, 255, 0.06);
            --font-family: 'Inter', system-ui, -apple-system, sans-serif;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        body {
            background-color: var(--bg-color);
            color: var(--text-primary);
            font-family: var(--font-family);
            line-height: 1.5;
            padding: 0;
            margin: 0;
            display: flex;
            flex-direction: column;
            height: 100vh;
            height: 100dvh;
            overflow: hidden;
            overscroll-behavior: none;
        }

        /* Slim, custom scrollbars */
        ::-webkit-scrollbar {
            width: 6px;
            height: 6px;
        }
        ::-webkit-scrollbar-track {
            background: var(--bg-color);
        }
        ::-webkit-scrollbar-thumb {
            background: #27272a;
            border-radius: 3px;
        }
        ::-webkit-scrollbar-thumb:hover {
            background: #3f3f46;
        }

        /* Header block styling */
        header {
            background: rgba(17, 24, 39, 0.85);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border-bottom: 1px solid var(--border-color);
            position: sticky;
            top: 0;
            z-index: 10;
            padding: calc(7px + env(safe-area-inset-top, 0px)) calc(14px + env(safe-area-inset-right, 0px)) 7px calc(14px + env(safe-area-inset-left, 0px));
            view-transition-name: app-header;
        }

        .header-content {
            display: grid;
            grid-template-columns: auto 1fr auto;
            align-items: center;
            gap: 12px;
            width: 100%;
        }

        .header-brand {
            display: flex;
            align-items: center;
            flex-shrink: 0;
        }

        header h1 {
            font-size: 0.95rem;
            font-weight: 700;
            letter-spacing: -0.02em;
            color: var(--text-primary);
            display: flex;
            align-items: center;
            gap: 6px;
            margin: 0;
            white-space: nowrap;
        }

        header h1::before {
            content: "";
            display: inline-block;
            width: 8px;
            height: 8px;
            background-color: var(--accent-color);
            border-radius: 50%;
            box-shadow: 0 0 8px var(--accent-color);
            flex-shrink: 0;
        }

        .badge {
            background-color: var(--accent-glow);
            color: var(--accent-color);
            font-size: 0.7rem;
            font-weight: 600;
            padding: 2px 6px;
            border-radius: 4px;
            text-transform: uppercase;
            border: 1px solid rgba(56, 189, 248, 0.2);
        }

        /* Header actions container */
        .header-actions {
            display: flex;
            align-items: center;
            gap: 2px;
            flex-shrink: 0;
        }

        .header-action-btn {
            position: relative;
            background: transparent;
            border: 0;
            color: var(--text-secondary);
            border-radius: 8px;
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: background-color 0.15s ease, color 0.15s ease, transform 0.15s ease;
        }

        @media (hover: hover) {
            .header-action-btn:hover {
                color: var(--text-primary);
                background: rgba(255, 255, 255, 0.07);
            }
        }

        .header-action-btn:focus-visible,
        .list-bar-btn:focus-visible {
            outline: 2px solid var(--accent-color);
            outline-offset: 1px;
        }

        .header-sep {
            width: 1px;
            height: 18px;
            background: rgba(255, 255, 255, 0.1);
            margin: 0 6px;
        }

        .header-action-btn:active {
            transform: scale(0.92);
            color: var(--accent-color);
        }

        .header-action-btn[hidden] {
            display: none;
        }

        #push-toggle-btn .bell-on,
        #push-toggle-btn.is-on .bell-off {
            display: none;
        }

        #push-toggle-btn.is-on .bell-on {
            display: block;
        }

        #push-toggle-btn.is-on {
            color: var(--accent-color);
        }

        #push-toggle-btn.is-busy {
            opacity: 0.5;
            pointer-events: none;
        }

        /* Feed tabs navigation in the center */
        .feed-tabs-container {
            min-width: 0;
            overflow-x: auto;
            -ms-overflow-style: none;  /* IE and Edge */
            scrollbar-width: none;  /* Firefox */
            cursor: grab;
            user-select: none;
            -webkit-user-select: none;
            display: flex;
            align-items: center;
        }
        .feed-tabs-container.is-dragging {
            cursor: grabbing;
        }
        .feed-tabs-container::-webkit-scrollbar {
            display: none; /* Hide scrollbar for Chrome, Safari, Opera */
        }

        .feed-tabs {
            display: flex;
            gap: 5px;
            padding: 2px 0;
            align-items: center;
            width: max-content;
        }

        .tab-btn {
            text-decoration: none;
            color: var(--text-secondary);
            font-size: 0.76rem;
            font-weight: 500;
            padding: 4px 10px;
            border-radius: 20px;
            background-color: rgba(255, 255, 255, 0.04);
            border: 1px solid var(--border-color);
            transition: all 0.2s ease;
            white-space: nowrap;
            user-select: none;
            -webkit-user-drag: none;
        }

        @media (max-width: 767px) {
            header {
                padding: calc(6px + env(safe-area-inset-top, 0px)) calc(12px + env(safe-area-inset-right, 0px)) 6px calc(12px + env(safe-area-inset-left, 0px));
            }

            .header-content {
                grid-template-columns: 1fr auto;
                row-gap: 6px;
            }

            .header-brand {
                grid-column: 1;
            }

            .header-actions {
                grid-column: 2;
                grid-row: 1;
            }

            .feed-tabs-container {
                grid-column: 1 / -1;
                grid-row: 2;
            }
        }

        @media (hover: hover) {
            .tab-btn:hover {
                color: var(--text-primary);
                background-color: rgba(255, 255, 255, 0.08);
                border-color: rgba(255, 255, 255, 0.15);
            }
        }

        .tab-btn:active {
            transform: scale(0.95);
        }

        .tab-count {
            margin-left: 4px;
            font-size: 0.68rem;
            font-weight: 500;
            opacity: 0.6;
            font-variant-numeric: tabular-nums;
        }

        .tab-saved {
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }

        .tab-saved svg {
            flex-shrink: 0;
        }

        .tab-divider {
            width: 1px;
            height: 16px;
            margin: 0 3px;
            flex-shrink: 0;
            background: rgba(255, 255, 255, 0.1);
        }

        .tab-btn.active {
            view-transition-name: active-tab;
            color: #0b0f19;
            background-color: var(--accent-color);
            border-color: var(--accent-color);
            font-weight: 600;
            box-shadow: 0 0 12px var(--accent-glow);
        }

        /* Main feed list area */
        main {
            flex: 1;
            overflow-y: auto;
            overscroll-behavior-y: contain;
            -webkit-overflow-scrolling: touch;
            padding: 12px calc(12px + env(safe-area-inset-right, 0px)) 12px calc(12px + env(safe-area-inset-left, 0px));
        }

        /* Pull to refresh */
        .ptr-anchor {
            position: relative;
            height: 0;
            z-index: 5;
        }
        .ptr-indicator {
            position: absolute;
            left: 50%;
            top: 10px;
            width: 34px;
            height: 34px;
            margin-left: -17px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: var(--accent-color);
            background: #1f2937;
            border: 1px solid rgba(255, 255, 255, 0.08);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
            transform: translateY(-60px);
            opacity: 0;
        }
        .ptr-indicator svg {
            transition: transform 0.2s ease;
        }
        .ptr-indicator.is-armed svg {
            transform: rotate(180deg);
        }
        .ptr-indicator.is-refreshing svg {
            animation: ptr-spin 0.8s linear infinite;
        }
        @keyframes ptr-spin {
            to { transform: rotate(360deg); }
        }

        /* Pill shown when new articles arrive while scrolled down */
        .new-articles-pill {
            position: fixed;
            left: 50%;
            top: calc(var(--header-height, 100px) + 10px);
            z-index: 20;
            transform: translate(-50%, -12px);
            padding: 7px 14px;
            border-radius: 999px;
            border: none;
            background: var(--accent-color);
            color: #0b0f19;
            font: 600 0.8rem var(--font-family);
            box-shadow: 0 6px 20px rgba(56, 189, 248, 0.35);
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.25s ease, transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
        }
        .new-articles-pill.is-visible {
            opacity: 1;
            pointer-events: auto;
            transform: translate(-50%, 0);
        }

        /* Feed item container cards */
        .feed-item {
            position: relative;
            background-color: var(--card-bg);
            border: 1px solid var(--border-color);
            border-radius: 10px;
            overflow: hidden;
            margin-bottom: 10px;
            transition: border-color 0.2s, box-shadow 0.2s, opacity 0.35s ease, filter 0.35s ease, transform 0.18s ease, background-color 0.35s ease;
            user-select: none;
            -webkit-user-select: none;
            -webkit-touch-callout: none;
        }

        /* Cards rise in one after another on a fresh launch */
        html:not(.is-back-nav):not(.no-stagger) .feed-item {
            animation: card-in 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
            animation-delay: calc(min(var(--i, 0), 12) * 40ms + 60ms);
        }
        html.show-splash .feed-item {
            animation-play-state: paused;
        }
        @keyframes card-in {
            from { opacity: 0; transform: translateY(14px) scale(0.98); }
        }

        .feed-item.is-new {
            animation: card-new 1.6s ease-out;
        }
        @keyframes card-new {
            0%, 30% { border-color: rgba(56, 189, 248, 0.7); box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.35), 0 0 18px rgba(56, 189, 248, 0.2); }
        }

        /* Native-feeling press feedback on touch screens */
        @media (hover: none) {
            .feed-item:active:not(.swiping-left):not(.swiping-right) {
                transform: scale(0.98);
            }
        }

        .feed-item:last-child {
            margin-bottom: 0;
        }

        /* Swipe background states */
        .feed-item.swiping-right {
            background: linear-gradient(to right, #059669 0%, var(--card-bg) 60%);
        }
        .feed-item.swiping-left {
            background: linear-gradient(to left, #2563eb 0%, var(--card-bg) 60%);
        }

        /* Pseudo-elements for swipe icons/text */
        .feed-item::before {
            content: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23ffffff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M18 6 7 17l-5-5'/><path d='m22 10-7.5 7.5L13 16'/></svg>");
            position: absolute;
            left: 16px;
            top: 50%;
            transform: translateY(-50%);
            opacity: 0;
            transition: opacity 0.15s ease;
            z-index: 1;
            pointer-events: none;
        }

        .feed-item::after {
            content: "● Ungelesen";
            position: absolute;
            right: 16px;
            top: 50%;
            transform: translateY(-50%);
            color: #ffffff;
            font-size: 0.8rem;
            font-weight: 600;
            opacity: 0;
            transition: opacity 0.15s ease;
            z-index: 1;
            pointer-events: none;
        }

        .feed-item.swiping-right::before {
            opacity: 1;
        }

        .feed-item.swiping-left::after {
            opacity: 1;
        }

        /* Already read articles: grey title and teaser, the card itself stays calm */
        .feed-item.is-read .feed-item-title {
            color: var(--text-secondary);
            font-weight: 500;
        }

        .feed-item.is-read .feed-item-description {
            color: var(--text-muted);
        }

        .feed-item.is-read .feed-thumbnail {
            opacity: 0.6;
        }

        @media (hover: hover) {
            .feed-item:hover {
                transform: translateY(-1px);
                border-color: rgba(56, 189, 248, 0.4);
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
            }

            .feed-item:hover .feed-link {
                background-color: var(--card-hover);
            }

            .feed-item:hover .feed-item-title {
                color: var(--accent-color);
            }

            .feed-item:hover .feed-thumbnail {
                transform: scale(1.05);
            }
        }

        /* Selected article item styling for split view */
        .feed-item.is-selected {
            border-color: rgba(56, 189, 248, 0.45) !important;
            box-shadow: inset 3px 0 0 var(--accent-color) !important;
            background-color: #14233a !important;
            transform: none !important;
        }

        .feed-item.is-selected .feed-link {
            background-color: #14233a !important;
        }

        @media (hover: hover) {
            .feed-item.is-selected:hover {
                transform: none;
            }
        }

        /* The selection is where the attention is, even for read articles */
        .feed-item.is-selected .feed-item-title {
            color: var(--text-primary);
        }

        .feed-item.is-selected .feed-item-description {
            color: var(--text-secondary);
        }

        .feed-item.is-open:not(.is-selected) {
            box-shadow: inset 2px 0 0 rgba(56, 189, 248, 0.4);
        }

        .feed-link {
            text-decoration: none;
            color: inherit;
            display: block;
            padding: 12px;
            position: relative;
            z-index: 2;
            background-color: var(--card-bg);
            transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), background-color 0.2s;
            user-select: none;
            -webkit-user-select: none;
            -webkit-user-drag: none;
        }

        .feed-item.swiping-left .feed-link,
        .feed-item.swiping-right .feed-link {
            background-color: var(--card-bg) !important;
        }

        .feed-content-wrapper {
            display: flex;
            gap: 12px;
            align-items: flex-start;
        }

        .feed-text-block {
            flex: 1;
            min-width: 0; /* Prevents text overflow breaking layout */
        }

        .feed-item-title {
            font-size: 0.92rem;
            font-weight: 600;
            line-height: 1.35;
            color: var(--text-primary);
            margin-bottom: 5px;
            transition: color 0.15s ease;
        }

        .feed-meta {
            display: flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
            margin-bottom: 5px;
            font-size: 0.7rem;
            color: var(--text-muted);
            white-space: nowrap;
        }

        .feed-source {
            color: var(--text-secondary);
            font-weight: 600;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .unread-dot {
            display: none;
            width: 7px;
            height: 7px;
            border-radius: 50%;
            flex-shrink: 0;
            background: var(--accent-color);
            box-shadow: 0 0 6px rgba(56, 189, 248, 0.6);
        }

        .feed-item:not(.is-read) .unread-dot {
            display: inline-block;
        }

        .all-read-hint {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 22px 12px 10px;
            font-size: 0.8rem;
            color: var(--text-muted);
        }

        .all-read-hint svg {
            color: var(--accent-color);
        }

        .list-bar {
            display: none;
        }

        .feed-item-description {
            font-size: 0.82rem;
            color: var(--text-secondary);
            line-height: 1.45;
            display: -webkit-box;
            -webkit-line-clamp: 4; /* Truncate description at 4 lines for panel display */
            line-clamp: 4;
            -webkit-box-orient: vertical;
            overflow: hidden;
            text-overflow: ellipsis;
            cursor: pointer;
        }

        .feed-item-description.is-expanded {
            display: block;
            -webkit-line-clamp: none;
            overflow: visible;
            text-overflow: clip;
        }

        .more-link-container {
            display: flex;
            justify-content: flex-end;
            margin-top: 6px;
        }

        .more-link {
            display: inline-flex;
            align-items: center;
            font-size: 0.78rem;
            font-weight: 600;
            color: var(--accent-color);
            cursor: pointer;
            text-decoration: underline;
            text-underline-offset: 2px;
            transition: color 0.15s ease, opacity 0.15s ease;
        }

        .more-link:hover {
            color: #7dd3fc;
            opacity: 0.9;
        }

        /* Thumbnail preview styling */
        .feed-thumbnail-container {
            width: 60px;
            height: 60px;
            flex-shrink: 0;
            border-radius: 6px;
            overflow: hidden;
            background-color: #1e293b;
            border: 1px solid var(--border-color);
        }

        .feed-thumbnail {
            width: 100%;
            height: 100%;
            object-fit: cover;
            transition: transform 0.3s ease;
            -webkit-user-drag: none;
            pointer-events: none;
        }

        /* Merken: icon button in the card's top-right corner, next to the meta row */
        .feed-meta {
            padding-right: 26px;
        }

        .save-btn {
            position: absolute;
            top: 5px;
            right: 5px;
            z-index: 3;
            width: 28px;
            height: 28px;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 0;
            border-radius: 7px;
            background: transparent;
            color: var(--text-muted);
            cursor: pointer;
            opacity: 0.6;
            transition: opacity 0.15s ease, color 0.15s ease, background-color 0.15s ease, transform 0.15s ease;
        }

        .feed-item.has-thumb .save-btn {
            right: 80px;
        }

        @media (hover: hover) {
            .feed-item:not(.is-saved) .save-btn {
                opacity: 0;
            }

            .feed-item:hover .save-btn,
            .feed-item.is-selected .save-btn {
                opacity: 1;
            }

            .save-btn:hover {
                color: var(--text-primary);
                background: rgba(255, 255, 255, 0.07);
            }
        }

        .feed-item .save-btn:focus-visible {
            opacity: 1;
            outline: 2px solid var(--accent-color);
            outline-offset: 1px;
        }

        .save-btn:active {
            transform: scale(0.88);
        }

        .feed-item.is-saved .save-btn {
            opacity: 1;
            color: var(--accent-color);
        }

        .feed-item.is-saved .save-btn svg {
            fill: currentColor;
        }

        .feed-item.swiping-left .save-btn,
        .feed-item.swiping-right .save-btn {
            opacity: 0;
        }

        .save-btn.is-popping svg {
            animation: save-pop 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
        }

        @keyframes save-pop {
            40% { transform: scale(1.3); }
        }

        .feed-origin {
            color: var(--accent-color);
            font-size: 0.64rem;
            font-weight: 700;
            letter-spacing: 0.05em;
            text-transform: uppercase;
        }

        .saved-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            padding: 56px 24px;
            color: var(--text-secondary);
        }

        .saved-empty-icon {
            width: 56px;
            height: 56px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            margin-bottom: 16px;
            color: var(--accent-color);
            background: rgba(56, 189, 248, 0.08);
            border: 1px solid rgba(56, 189, 248, 0.2);
        }

        .saved-empty h2 {
            font-size: 1rem;
            font-weight: 600;
            color: var(--text-primary);
            margin-bottom: 6px;
        }

        .saved-empty p {
            max-width: 320px;
            font-size: 0.84rem;
            line-height: 1.5;
            color: var(--text-muted);
        }

        .saved-empty kbd {
            padding: 1px 6px;
            border-radius: 4px;
            border: 1px solid rgba(255, 255, 255, 0.15);
            background: rgba(255, 255, 255, 0.08);
            font: 600 0.72rem var(--font-family);
            color: var(--text-secondary);
        }

        footer {
            background-color: var(--card-bg);
            border-top: 1px solid var(--border-color);
            padding: 8px 16px calc(8px + env(safe-area-inset-bottom, 0px));
            text-align: center;
            font-size: 0.68rem;
            color: var(--text-muted);
        }

        /* App layout container */
        .app-layout {
            display: flex;
            flex: 1;
            min-height: 0;
            overflow: hidden;
            position: relative;
        }

        .feed-pane {
            display: flex;
            flex-direction: column;
            flex: 1;
            min-height: 0;
            overflow: hidden;
            position: relative;
        }

        .reader-pane {
            display: none;
        }

        #split-toggle-btn,
        #shortcuts-btn,
        .header-sep {
            display: none;
        }

        /* Large screens split view */
        @media (min-width: 900px) {
            #split-toggle-btn,
            #shortcuts-btn {
                display: flex;
            }

            .header-sep {
                display: block;
            }

            .feed-pane {
                flex: 0 0 380px;
                max-width: 440px;
                min-width: 320px;
                border-right: 1px solid var(--border-color);
                transition: flex-basis 0.2s ease, max-width 0.2s ease;
            }

            @media (min-width: 1280px) {
                .feed-pane {
                    flex: 0 0 420px;
                    max-width: 480px;
                }
            }

            /* Desktop: list actions live in the list bar, teasers expand on selection */
            .list-bar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                height: 40px;
                flex-shrink: 0;
                padding: 0 10px 0 16px;
                border-bottom: 1px solid var(--border-color);
                font-size: 0.78rem;
                color: var(--text-secondary);
                white-space: nowrap;
            }

            .list-bar-info b {
                color: var(--text-primary);
                font-weight: 600;
            }

            .list-bar-btn {
                position: relative;
                display: inline-flex;
                align-items: center;
                gap: 6px;
                height: 28px;
                padding: 0 10px;
                border: 0;
                border-radius: 7px;
                background: transparent;
                color: var(--text-secondary);
                font: 600 0.76rem var(--font-family);
                cursor: pointer;
                transition: background-color 0.15s ease, color 0.15s ease;
            }

            .list-bar-btn:hover {
                background: rgba(255, 255, 255, 0.06);
                color: var(--text-primary);
            }

            #mark-all-read-btn,
            #feed-updated,
            .more-link-container {
                display: none;
            }

            .feed-item-description {
                -webkit-line-clamp: 3;
                line-clamp: 3;
            }

            .feed-item.is-selected .feed-item-description {
                display: block;
                -webkit-line-clamp: none;
                line-clamp: none;
                overflow: visible;
            }

            .reader-pane {
                display: flex;
                flex-direction: column;
                flex: 1;
                min-width: 0;
                height: 100%;
                background-color: var(--bg-color);
                position: relative;
                overflow: hidden;
            }

            .new-articles-pill {
                left: 190px;
                transform: translate(-50%, -12px);
            }
            .new-articles-pill.is-visible {
                transform: translate(-50%, 0);
            }

            /* Closed split view state */
            .app-layout.split-closed .feed-pane {
                flex: 1;
                max-width: 760px;
                margin: 0 auto;
                border-right: none;
            }

            .app-layout.split-closed .reader-pane {
                display: none;
            }

            .app-layout.split-closed .new-articles-pill {
                left: 50%;
            }
        }

        #split-toggle-btn.is-on {
            color: var(--accent-color);
        }

        /* Ensure hidden attribute always wins over display: flex */
        [hidden],
        .reader-empty-state[hidden],
        .reader-loading-state[hidden],
        .reader-pane [hidden] {
            display: none !important;
        }

        /* Reader pane empty state */
        .reader-empty-state {
            position: absolute;
            inset: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            text-align: center;
            padding: 40px 24px;
            color: var(--text-secondary);
            user-select: none;
            background: var(--bg-color);
            z-index: 5;
        }

        .reader-empty-icon {
            width: 72px;
            height: 72px;
            border-radius: 50%;
            background: rgba(56, 189, 248, 0.08);
            color: var(--accent-color);
            display: flex;
            align-items: center;
            justify-content: center;
            margin-bottom: 20px;
            border: 1px solid rgba(56, 189, 248, 0.2);
        }

        .reader-empty-title {
            font-size: 1.15rem;
            font-weight: 600;
            color: var(--text-primary);
            margin-bottom: 8px;
        }

        .reader-empty-desc {
            font-size: 0.88rem;
            color: var(--text-muted);
            max-width: 360px;
            line-height: 1.5;
            margin-bottom: 24px;
        }

        .reader-shortcuts-hint {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            gap: 12px;
            font-size: 0.75rem;
            color: var(--text-muted);
        }

        .reader-shortcuts-hint kbd {
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.15);
            border-radius: 4px;
            padding: 2px 6px;
            font-family: inherit;
            font-size: 0.72rem;
            color: var(--text-secondary);
        }

        /* Reader loading skeleton */
        .reader-loading-state {
            position: absolute;
            inset: 0;
            padding: 40px calc(24px + env(safe-area-inset-right, 0px)) 60px calc(24px + env(safe-area-inset-left, 0px));
            max-width: 740px;
            margin: 0 auto;
            width: 100%;
            display: flex;
            flex-direction: column;
            gap: 20px;
            box-sizing: border-box;
            background: var(--bg-color);
            z-index: 10;
            overflow-y: auto;
        }

        .skeleton-pill {
            width: 90px;
            height: 22px;
            border-radius: 20px;
            background: rgba(255, 255, 255, 0.06);
            animation: skeleton-pulse 1.5s ease-in-out infinite;
        }

        .skeleton-title {
            height: 28px;
            border-radius: 6px;
            background: rgba(255, 255, 255, 0.08);
            width: 85%;
            margin-top: 14px;
            animation: skeleton-pulse 1.5s ease-in-out infinite;
        }

        .skeleton-title.short {
            width: 60%;
            margin-top: 8px;
        }

        .skeleton-meta {
            height: 16px;
            width: 160px;
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.05);
            margin-top: 10px;
            animation: skeleton-pulse 1.5s ease-in-out infinite;
        }

        .skeleton-line {
            height: 16px;
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.06);
            width: 100%;
            margin-bottom: 12px;
            animation: skeleton-pulse 1.5s ease-in-out infinite;
        }

        .skeleton-line.short { width: 75%; }
        .skeleton-line.medium { width: 90%; }
        .skeleton-space { height: 16px; }

        @keyframes skeleton-pulse {
            0%, 100% { opacity: 0.4; }
            50% { opacity: 0.8; }
        }

        /* Reader iframe */
        .reader-frame-container {
            flex: 1;
            width: 100%;
            height: 100%;
            position: relative;
            display: flex;
            flex-direction: column;
        }

        .reader-frame {
            width: 100%;
            height: 100%;
            border: none;
            background: transparent;
            display: block;
            transition: opacity 0.2s ease;
        }

        /* The previous article stays visible, dimmed, until the next one is ready */
        .reader-frame.is-stale {
            opacity: 0.45;
            transition: opacity 0.15s ease;
        }

        .reader-frame.is-loading {
            opacity: 0;
            pointer-events: none;
        }

        .reader-error-state {
            position: absolute;
            inset: 0;
            z-index: 11;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            text-align: center;
            padding: 40px 20px;
            color: var(--text-secondary);
            background: var(--bg-color);
        }

        .reader-error-state h3 {
            font-size: 1.1rem;
            color: #f87171;
            margin-bottom: 8px;
        }

        .reader-error-state p {
            font-size: 0.85rem;
            color: var(--text-muted);
            margin-bottom: 16px;
        }
        ${SHORTCUT_DIALOG_CSS}
    </style>
</head>
<body data-generated="${Date.now()}">
    ${renderPwaBodyStart()}
    <header>
        <div class="header-content">
            <div class="header-brand">
                <h1>${pageTitle}</h1>
            </div>
            <div class="feed-tabs-container">
                <nav class="feed-tabs">
                    ${tabsHtml}
                </nav>
            </div>
            <div class="header-actions">
                <button id="push-toggle-btn" class="header-action-btn" type="button" aria-label="Push-Benachrichtigungen aktivieren" data-tip="${tip("Benachrichtigungen aktivieren")}" aria-pressed="false" hidden>
                    <svg class="bell-off" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M10.268 21a2 2 0 0 0 3.464 0"/>
                        <path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742"/>
                        <path d="m2 2 20 20"/>
                        <path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05"/>
                    </svg>
                    <svg class="bell-on" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M10.268 21a2 2 0 0 0 3.464 0"/>
                        <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>
                    </svg>
                </button>
                <button id="split-toggle-btn" class="header-action-btn is-on" type="button" aria-label="Split View umschalten" aria-pressed="true" data-tip="${tip("Split View an / aus", "split")}" onclick="toggleSplitView()">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <rect width="18" height="18" x="3" y="3" rx="2"/>
                        <line x1="12" y1="3" x2="12" y2="21"/>
                    </svg>
                </button>
                <span class="header-sep" aria-hidden="true"></span>
                <button id="shortcuts-btn" class="header-action-btn" type="button" aria-label="Tastenkürzel anzeigen" aria-haspopup="dialog" data-tip="${tip("Tastenkürzel", "help")}">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <rect x="2" y="6" width="20" height="12" rx="2"/>
                        <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>
                    </svg>
                </button>
                <button id="mark-all-read-btn" class="header-action-btn" type="button" aria-label="Alle als gelesen markieren" data-tip="${tip("Alle als gelesen markieren", "markAll")}" onclick="markAllAsReadCurrentFeed()">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M18 6 7 17l-5-5"/>
                        <path d="m22 10-7.5 7.5L13 16"/>
                    </svg>
                </button>
            </div>
        </div>
    </header>
    <div class="ptr-anchor">
        <div class="ptr-indicator" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 5v14"/>
                <path d="m19 12-7 7-7-7"/>
            </svg>
        </div>
    </div>
    <button class="new-articles-pill" type="button">Neue Artikel</button>
    <div class="app-layout">
        <div class="feed-pane">
            <div class="list-bar" id="list-bar">
                <span class="list-bar-info"><b id="unread-count">${sortedPosts.filter((post) => !isRead(post.link)).length} ungelesen</b> · <span id="feed-stand">Stand ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span></span>
                <button type="button" class="list-bar-btn" id="list-mark-all-btn" aria-label="Alle als gelesen markieren" data-tip="${tip("Alle als gelesen markieren", "markAll")}" onclick="markAllAsReadCurrentFeed()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M18 6 7 17l-5-5"/>
                        <path d="m22 10-7.5 7.5L13 16"/>
                    </svg>
                    Alle gelesen
                </button>
            </div>
            <main class="feed-list">
        ${
          isSavedView && sortedPosts.length === 0
            ? `<div class="saved-empty" id="saved-empty">
                <div class="saved-empty-icon">${BOOKMARK_ICON(24)}</div>
                <h2>Noch nichts gemerkt</h2>
                <p>Merke dir Artikel aus allen Ausgaben mit dem Lesezeichen auf der Karte oder mit <kbd>F</kbd>. Sie landen dann hier.</p>
            </div>`
            : ""
        }
        ${sortedPosts
          .map((post, index) => {
            const read = isRead(post.link);
            const saved = savedSet.has(post.link);
            const postFeed = post.feed || (isSavedView ? "" : feedName);
            const readerHref = `/reader?url=${encodeURIComponent(post.link)}`;
            const { title, minutes } = splitReadingTime(post.title);
            const host = sourceHost(post.link);
            const metaParts = [
              isSavedView && post.feed
                ? `<span class="feed-origin">${escapeHtml(getDisplayName(post.feed))}</span>`
                : "",
              host
                ? `<span class="feed-source">${escapeHtml(host)}</span>`
                : "",
              `<time datetime="${new Date(post.date).toISOString()}">${escapeHtml(formatDate(post.date))}</time>`,
              minutes
                ? `<span class="feed-reading-time">${minutes} Min.</span>`
                : "",
            ].filter(Boolean);
            const classes = [
              "feed-item",
              read ? "is-read" : "",
              saved ? "is-saved" : "",
              post.image ? "has-thumb" : "",
            ].filter(Boolean);
            return `        <article class="${classes.join(" ")}" style="--i: ${index}" data-link="${escapeHtmlAttr(post.link)}" data-feed="${escapeHtmlAttr(postFeed)}">
            <a href="${escapeHtmlAttr(readerHref)}" onclick="markAsRead(this.closest('.feed-item').dataset.link, this)" target="_blank" class="feed-link" rel="noopener noreferrer">
                <div class="feed-content-wrapper">
                    <div class="feed-text-block">
                        <div class="feed-meta"><span class="unread-dot" aria-hidden="true"></span>${metaParts.join('<span aria-hidden="true">·</span>')}</div>
                        <h2 class="feed-item-title">${escapeHtml(title)}</h2>
                        <p class="feed-item-description">${escapeHtml(post.content)}</p>
                    </div>
                    ${
                      post.image
                        ? `                    <div class="feed-thumbnail-container">
                        <img src="${escapeHtmlAttr(post.image)}" alt="" class="feed-thumbnail" loading="lazy" />
                    </div>`
                        : ""
                    }
                </div>
                <div class="more-link-container">
                    <span class="more-link" role="button" tabindex="0">mehr</span>
                </div>
            </a>
            <button type="button" class="save-btn" aria-pressed="${saved ? "true" : "false"}" aria-label="${saved ? "Von der Merkliste entfernen" : "Merken"}" data-tip="${tip("Merken", "save")}">${BOOKMARK_ICON(16)}</button>
        </article>`;
          })
          .join("\n")}
            <div class="all-read-hint" id="all-read-hint" hidden>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                Alles gelesen
            </div>
            </main>
            <footer id="feed-updated">
                Stand: ${new Date().toLocaleDateString("de-DE")} ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}
            </footer>
        </div>
        <aside class="reader-pane" id="reader-pane" aria-label="Reader-Ansicht">
            <div class="reader-empty-state" id="reader-empty-state">
                <div class="reader-empty-icon">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
                        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
                    </svg>
                </div>
                <h3 class="reader-empty-title">Kein Artikel ausgewählt</h3>
                <p class="reader-empty-desc">Wähle einen Artikel aus der Liste aus und öffne ihn mit Enter oder einem Klick hier im Reader.</p>
                <div class="reader-shortcuts-hint">
                    <span><kbd>J</kbd> / <kbd>K</kbd> Auswählen</span>
                    <span><kbd>Enter</kbd> Öffnen</span>
                    <span><kbd>?</kbd> Alle Tastenkürzel</span>
                </div>
            </div>
            <div class="reader-loading-state" id="reader-loading-state" hidden>
                <div class="reader-skeleton-header">
                    <div class="skeleton-pill"></div>
                    <div class="skeleton-title"></div>
                    <div class="skeleton-title short"></div>
                    <div class="skeleton-meta"></div>
                </div>
                <div class="reader-skeleton-body">
                    <div class="skeleton-line"></div>
                    <div class="skeleton-line"></div>
                    <div class="skeleton-line short"></div>
                    <div class="skeleton-space"></div>
                    <div class="skeleton-line"></div>
                    <div class="skeleton-line"></div>
                    <div class="skeleton-line medium"></div>
                </div>
            </div>
            <div class="reader-error-state" id="reader-error-state" hidden></div>
            <div class="reader-frame-container" id="reader-frame-container">
                <iframe id="reader-frame" class="reader-frame" src="about:blank" title="Reader View"></iframe>
            </div>
        </aside>
    </div>
    <script type="application/json" id="feed-links">${JSON.stringify(feedLinks).replace(/</g, "\\u003c")}</script>
    <script type="application/json" id="saved-links">${JSON.stringify(savedLinks).replace(/</g, "\\u003c")}</script>
    <script>
        const feedList = document.querySelector('main.feed-list');
        const SCROLL_KEY = 'tldr-scroll:' + location.pathname + location.search;

        // Preserve query parameters (like password) across tab navigations and reader links
        function prepareLinks(scope) {
            scope.querySelectorAll('.tab-btn, .feed-link').forEach(link => {
                const url = new URL(link.href, window.location.origin);
                const currentParams = new URLSearchParams(window.location.search);
                currentParams.forEach((value, key) => {
                    if (link.classList.contains('tab-btn') && key === 'url') return;
                    if (!url.searchParams.has(key)) {
                        url.searchParams.set(key, value);
                    }
                });
                link.href = url.pathname + url.search;
                // Installed as an app, articles open in place instead of leaving to the browser
                if (window.tldrApp.standalone && link.classList.contains('feed-link')) {
                    link.removeAttribute('target');
                }
            });
        }
        prepareLinks(document);

        // Scroll the active tab into view horizontally
        const activeTab = document.querySelector('.tab-btn.active');
        if (activeTab) {
            activeTab.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
        }

        // Read status is also kept in localStorage so it survives reloads even when
        // the server can't persist it (ephemeral serverless filesystem, CDN-cached HTML)
        const READ_STATUS_KEY = 'tldr-read-status';
        const MAX_READ_STATUS_ENTRIES = 1000;

        function loadLocalReadStatus() {
            try {
                const data = JSON.parse(localStorage.getItem(READ_STATUS_KEY) || '{}');
                return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
            } catch (err) {
                return {};
            }
        }

        function saveLocalReadStatus(links, read) {
            try {
                const status = loadLocalReadStatus();
                links.forEach(link => {
                    // Re-insert so the most recent changes are kept when pruning
                    delete status[link];
                    status[link] = read;
                });
                const keys = Object.keys(status);
                keys.slice(0, Math.max(0, keys.length - MAX_READ_STATUS_ENTRIES)).forEach(key => delete status[key]);
                localStorage.setItem(READ_STATUS_KEY, JSON.stringify(status));
            } catch (err) {
                console.error('Failed to store read status locally:', err);
            }
        }

        function applyLocalReadStatus() {
            const status = loadLocalReadStatus();
            document.querySelectorAll('.feed-item[data-link]').forEach(item => {
                const read = status[item.dataset.link];
                if (read === true) {
                    item.classList.add('is-read');
                } else if (read === false) {
                    item.classList.remove('is-read');
                }
            });
            updateUnreadCount();
        }

        function updateUnreadCount() {
            const unread = document.querySelectorAll('.feed-item:not(.is-read)').length;
            const label = document.getElementById('unread-count');
            const hasItems = !!document.querySelector('.feed-item');
            if (label) label.textContent = !hasItems ? 'Keine Artikel' : unread === 0 ? 'Alles gelesen' : unread + ' ungelesen';
            const hint = document.getElementById('all-read-hint');
            if (hint) hint.hidden = unread > 0 || !hasItems;
            updateTabCounts(unread);
        }

        // Same FNV-1a hash as linkHash in src/postMeta.ts
        function linkHash(link) {
            let hash = 0x811c9dc5;
            for (let i = 0; i < link.length; i++) {
                hash ^= link.charCodeAt(i);
                hash = Math.imul(hash, 0x01000193);
            }
            return (hash >>> 0).toString(36);
        }

        function readFeedLinks(doc) {
            try {
                const element = doc.getElementById('feed-links');
                return element ? JSON.parse(element.textContent || '{}') : null;
            } catch (err) {
                return null;
            }
        }

        let FEED_LINKS = readFeedLinks(document) || {};

        // Unread counts on the tabs: the other feeds come from the server cache as hashed links
        function updateTabCounts(activeUnread) {
            const readHashes = new Set();
            const status = loadLocalReadStatus();
            Object.keys(status).forEach(link => {
                if (status[link] === true) readHashes.add(linkHash(link));
            });
            document.querySelectorAll('.tab-btn').forEach(tab => {
                const count = tab.querySelector('.tab-count');
                // The Merkliste counts saved articles instead (see applySavedStatus)
                if (!count || tab.dataset.feed === 'saved') return;
                const links = FEED_LINKS[tab.dataset.feed];
                const unread = tab.classList.contains('active')
                    ? activeUnread
                    : (Array.isArray(links) ? links.filter(hash => !readHashes.has(hash)).length : 0);
                count.textContent = String(unread);
                count.hidden = unread === 0;
            });
        }

        function updateFeedStand() {
            const stand = document.getElementById('feed-stand');
            const generated = Number(document.body.dataset.generated || 0);
            if (!stand || !generated) return;
            stand.textContent = 'Stand ' + new Date(generated).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        }

        function postReadStatus(path, param, value) {
            // Extract the password query parameter from current URL to propagate if used
            const urlParams = new URLSearchParams(window.location.search);
            const password = urlParams.get('password');

            let targetUrl = path + '?' + param + '=' + encodeURIComponent(value);
            if (password) {
                targetUrl += '&password=' + encodeURIComponent(password);
            }

            return fetch(targetUrl, {
                method: 'POST',
                keepalive: true
            });
        }

        function markAsRead(link, element) {
            // Immediately mark it as read visually
            const card = element.closest('.feed-item');
            if (card) {
                card.classList.add('is-read');
            }
            saveLocalReadStatus([link], true);
            updateUnreadCount();

            // Post the read status back to the server
            postReadStatus('/mark-read', 'link', link)
                .catch(err => console.error('Failed to mark read status:', err));
        }

        function markAllAsReadCurrentFeed() {
            const feedItems = document.querySelectorAll('.feed-item:not(.is-read)');
            if (feedItems.length === 0) return;

            const links = [];
            feedItems.forEach(item => {
                item.classList.add('is-read');
                if (item.dataset.link) {
                    links.push(item.dataset.link);
                }
            });

            if (links.length === 0) return;

            saveLocalReadStatus(links, true);
            updateUnreadCount();
            postReadStatus('/mark-all-read', 'links', links.join(','))
                .catch(err => console.error('Failed to mark all as read:', err));
        }

        function markAsReadFromSwipe(item) {
            if (item.classList.contains('is-read')) return;
            const linkElement = item.querySelector('.feed-link');
            if (linkElement && item.dataset.link) {
                markAsRead(item.dataset.link, linkElement);
            }
        }

        function markAsUnreadFromSwipe(item) {
            if (!item.classList.contains('is-read')) return;
            const link = item.dataset.link;
            if (!link) return;

            item.classList.remove('is-read');
            saveLocalReadStatus([link], false);
            updateUnreadCount();

            postReadStatus('/mark-unread', 'link', link)
                .catch(err => console.error('Failed to mark unread status:', err));
        }

        // Merkliste: the server keeps the saved articles. Local changes made after this page was
        // generated win, so a copy served from the service worker cache still shows them right away.
        const SAVED_STATUS_KEY = 'tldr-saved-status';
        const MAX_SAVED_STATUS_ENTRIES = 300;

        function readSavedLinks(doc) {
            try {
                const element = doc.getElementById('saved-links');
                const links = element ? JSON.parse(element.textContent || '[]') : null;
                return Array.isArray(links) ? links : null;
            } catch (err) {
                return null;
            }
        }

        let SAVED_LINKS = new Set(readSavedLinks(document) || []);

        function loadLocalSavedStatus() {
            try {
                const data = JSON.parse(localStorage.getItem(SAVED_STATUS_KEY) || '{}');
                return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
            } catch (err) {
                return {};
            }
        }

        function saveLocalSavedStatus(link, saved) {
            try {
                const status = loadLocalSavedStatus();
                delete status[link];
                status[link] = { saved: saved, at: Date.now() };
                const keys = Object.keys(status);
                keys.slice(0, Math.max(0, keys.length - MAX_SAVED_STATUS_ENTRIES)).forEach(key => delete status[key]);
                localStorage.setItem(SAVED_STATUS_KEY, JSON.stringify(status));
            } catch (err) {
                console.error('Failed to store saved status locally:', err);
            }
        }

        function getSavedLinks() {
            const generated = Number(document.body.dataset.generated || 0);
            const links = new Set(SAVED_LINKS);
            const status = loadLocalSavedStatus();
            Object.keys(status).forEach(link => {
                const entry = status[link];
                if (!entry || typeof entry.at !== 'number' || entry.at <= generated) return;
                if (entry.saved) {
                    links.add(link);
                } else {
                    links.delete(link);
                }
            });
            return links;
        }

        function applySavedStatus() {
            const saved = getSavedLinks();
            document.querySelectorAll('.feed-item[data-link]').forEach(card => {
                const isSaved = saved.has(card.dataset.link);
                card.classList.toggle('is-saved', isSaved);
                const btn = card.querySelector('.save-btn');
                if (!btn) return;
                btn.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
                btn.setAttribute('aria-label', isSaved ? 'Von der Merkliste entfernen' : 'Merken');
            });
            const count = document.querySelector('.tab-btn[data-feed="saved"] .tab-count');
            if (count) {
                count.textContent = String(saved.size);
                count.hidden = saved.size === 0;
            }
            sendSaveStateToReader();
        }

        // What the server stores when the article has already left its feed cache
        function cardDetails(card) {
            if (!card) return {};
            const text = (selector) => {
                const element = card.querySelector(selector);
                return element ? element.textContent.trim() : '';
            };
            const time = card.querySelector('time');
            const image = card.querySelector('.feed-thumbnail');
            return {
                title: text('.feed-item-title'),
                content: text('.feed-item-description'),
                date: time ? time.getAttribute('datetime') : '',
                image: image ? image.getAttribute('src') : '',
                feed: card.dataset.feed || ''
            };
        }

        function postSaveStatus(link, saved, details) {
            const params = new URLSearchParams({ link: link });
            const password = new URLSearchParams(window.location.search).get('password');
            if (password) params.set('password', password);
            return fetch((saved ? '/save' : '/unsave') + '?' + params.toString(), {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(details || {}),
                keepalive: true
            }).then(res => {
                if (!res.ok) throw new Error('HTTP ' + res.status);
            });
        }

        function setSaved(link, saved) {
            if (!link) return;
            const card = findItem(link);
            const wasSaved = getSavedLinks().has(link);
            saveLocalSavedStatus(link, saved);
            applySavedStatus();
            const btn = card ? card.querySelector('.save-btn') : null;
            if (btn && saved) {
                btn.classList.remove('is-popping');
                void btn.offsetWidth;
                btn.classList.add('is-popping');
            }
            window.tldrApp.haptic();
            window.tldrApp.toast(saved ? 'Gemerkt' : 'Von der Merkliste entfernt');
            postSaveStatus(link, saved, saved ? cardDetails(card) : null).catch(err => {
                console.error('Failed to update the Merkliste:', err);
                saveLocalSavedStatus(link, wasSaved);
                applySavedStatus();
                window.tldrApp.toast(navigator.onLine ? 'Merken fehlgeschlagen' : 'Du bist offline');
            });
        }

        function toggleSaved(link) {
            if (link) setSaved(link, !getSavedLinks().has(link));
        }

        // The reader in the split view shows whether its article is saved
        function sendSaveStateToReader() {
            const frame = document.getElementById('reader-frame');
            if (!openLink || !frame || !frame.contentWindow) return;
            frame.contentWindow.postMessage({ type: 'save-state', url: openLink, saved: getSavedLinks().has(openLink) }, window.location.origin);
        }

        // Delegated so refreshed items are covered as well
        function initSaveButtons() {
            feedList.addEventListener('click', (e) => {
                const btn = e.target.closest('.save-btn');
                if (!btn) return;
                e.preventDefault();
                const card = btn.closest('.feed-item');
                if (card) toggleSaved(card.dataset.link);
            });
        }

        // Initialize mouse drag scrolling for tab bar
        function initTabScrolling() {
            const container = document.querySelector('.feed-tabs-container');
            if (!container) return;

            let isDown = false;
            let startX = 0;
            let scrollLeft = 0;
            let isDragging = false;

            container.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return;
                isDown = true;
                isDragging = false;
                container.classList.add('is-dragging');
                startX = e.pageX - container.offsetLeft;
                scrollLeft = container.scrollLeft;
            });

            window.addEventListener('mouseup', () => {
                if (!isDown) return;
                isDown = false;
                container.classList.remove('is-dragging');
            });

            window.addEventListener('mousemove', (e) => {
                if (!isDown) return;
                const x = e.pageX - container.offsetLeft;
                const walk = (x - startX);
                if (Math.abs(walk) > 5) {
                    isDragging = true;
                }
                container.scrollLeft = scrollLeft - walk;
            });

            const tabLinks = container.querySelectorAll('.tab-btn');
            tabLinks.forEach(link => {
                link.addEventListener('click', (e) => {
                    if (isDragging) {
                        e.preventDefault();
                        e.stopPropagation();
                        isDragging = false;
                    }
                });
            });

            container.addEventListener('wheel', (e) => {
                if (e.deltaY !== 0) {
                    e.preventDefault();
                    container.scrollLeft += e.deltaY;
                }
            }, { passive: false });
        }

        // Initialize touch and mouse swipe gestures on all feed items
        function initSwipeGestures(feedItems) {
            feedItems.forEach(item => {
                const link = item.querySelector('.feed-link');
                if (!link) return;
                
                let startX = 0;
                let startY = 0;
                let currentX = 0;
                let isSwiping = false;
                let swipeDirection = null;
                const threshold = 80;
                let preventClick = false;
                let crossedThreshold = false;

                item.addEventListener('dragstart', (e) => e.preventDefault());

                link.addEventListener('click', (e) => {
                    if (preventClick) {
                        e.preventDefault();
                        e.stopPropagation();
                        preventClick = false;
                    }
                }, true);
                
                item.addEventListener('touchstart', (e) => {
                    startX = e.touches[0].clientX;
                    startY = e.touches[0].clientY;
                    isSwiping = false;
                    swipeDirection = null;
                    currentX = 0;
                    crossedThreshold = false;
                    
                    link.style.transition = 'none';
                }, { passive: true });
                
                item.addEventListener('touchmove', (e) => {
                    const touchX = e.touches[0].clientX;
                    const touchY = e.touches[0].clientY;
                    
                    const diffX = touchX - startX;
                    const diffY = touchY - startY;
                    
                    if (!isSwiping) {
                        if (Math.abs(diffX) > 10 && Math.abs(diffX) > Math.abs(diffY)) {
                            isSwiping = true;
                        }
                    }
                    
                    if (isSwiping) {
                        e.preventDefault();
                        currentX = diffX;
                        
                        const maxSwipe = 120;
                        let constrainedX = diffX;
                        if (diffX > maxSwipe) constrainedX = maxSwipe;
                        if (diffX < -maxSwipe) constrainedX = -maxSwipe;
                        
                        link.style.transform = 'translateX(' + constrainedX + 'px)';

                        const beyondThreshold = Math.abs(diffX) > threshold;
                        if (beyondThreshold !== crossedThreshold) {
                            crossedThreshold = beyondThreshold;
                            if (beyondThreshold) window.tldrApp.haptic();
                        }
                        
                        if (constrainedX > 0) {
                            if (swipeDirection !== 'right') {
                                item.classList.remove('swiping-left');
                                item.classList.add('swiping-right');
                                swipeDirection = 'right';
                            }
                        } else if (constrainedX < 0) {
                            if (swipeDirection !== 'left') {
                                item.classList.remove('swiping-right');
                                item.classList.add('swiping-left');
                                swipeDirection = 'left';
                            }
                        }
                    }
                }, { passive: false });
                
                item.addEventListener('touchend', () => {
                    if (isSwiping) {
                        link.style.transition = 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)';
                        link.style.transform = 'translateX(0px)';
                        
                        if (currentX > threshold) {
                            markAsReadFromSwipe(item);
                        } else if (currentX < -threshold) {
                            markAsUnreadFromSwipe(item);
                        }
                    }
                    
                    setTimeout(() => {
                        item.classList.remove('swiping-left', 'swiping-right');
                    }, 200);
                }, { passive: true });

                // Mouse Events
                let isMouseDown = false;

                item.addEventListener('mousedown', (e) => {
                    if (e.button !== 0) return;
                    if (e.target.closest('.more-link, .save-btn')) return;

                    isMouseDown = true;
                    startX = e.clientX;
                    startY = e.clientY;
                    isSwiping = false;
                    swipeDirection = null;
                    currentX = 0;

                    link.style.transition = 'none';
                });

                window.addEventListener('mousemove', (e) => {
                    if (!isMouseDown) return;

                    const diffX = e.clientX - startX;
                    const diffY = e.clientY - startY;

                    if (!isSwiping) {
                        if (Math.abs(diffX) > 10 && Math.abs(diffX) > Math.abs(diffY)) {
                            isSwiping = true;
                            preventClick = true;
                        }
                    }

                    if (isSwiping) {
                        e.preventDefault();
                        currentX = diffX;

                        const maxSwipe = 120;
                        let constrainedX = diffX;
                        if (diffX > maxSwipe) constrainedX = maxSwipe;
                        if (diffX < -maxSwipe) constrainedX = -maxSwipe;

                        link.style.transform = 'translateX(' + constrainedX + 'px)';

                        if (constrainedX > 0) {
                            if (swipeDirection !== 'right') {
                                item.classList.remove('swiping-left');
                                item.classList.add('swiping-right');
                                swipeDirection = 'right';
                            }
                        } else if (constrainedX < 0) {
                            if (swipeDirection !== 'left') {
                                item.classList.remove('swiping-right');
                                item.classList.add('swiping-left');
                                swipeDirection = 'left';
                            }
                        }
                    }
                });

                window.addEventListener('mouseup', () => {
                    if (!isMouseDown) return;
                    isMouseDown = false;

                    if (isSwiping) {
                        link.style.transition = 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)';
                        link.style.transform = 'translateX(0px)';

                        if (currentX > threshold) {
                            markAsReadFromSwipe(item);
                        } else if (currentX < -threshold) {
                            markAsUnreadFromSwipe(item);
                        }
                    }

                    setTimeout(() => {
                        item.classList.remove('swiping-left', 'swiping-right');
                    }, 200);
                });
            });
        }

        // Initialize click to toggle description expansion via "mehr" link
        function initMoreToggle(scope) {
            const moreLinks = scope.querySelectorAll('.more-link');
            moreLinks.forEach(linkBtn => {
                const handleToggle = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    
                    const card = linkBtn.closest('.feed-item');
                    if (!card) return;
                    
                    const desc = card.querySelector('.feed-item-description');
                    const isExpanded = desc ? desc.classList.toggle('is-expanded') : false;
                    
                    linkBtn.textContent = isExpanded ? 'weniger' : 'mehr';
                };

                linkBtn.addEventListener('click', handleToggle);
                linkBtn.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        handleToggle(e);
                    }
                });
            });
        }

        // Split view handling for desktop / large screens.
        // Skim first: the keyboard moves the selection, the reader only opens on Enter, Space or click.
        let selectedLink = null;
        let openLink = null;
        let readerLoadTimer = null;
        let skeletonTimer = null;
        // False from opening an article until its page has rendered in the reader
        let readerReady = false;
        const SKELETON_DELAY_MS = 200;
        const prefetchedReaderLinks = new Set();
        let prefetchInFlight = false;

        function isLargeScreen() {
            return window.matchMedia('(min-width: 900px)').matches;
        }

        function getReaderUrl(originalLink) {
            const currentParams = new URLSearchParams(window.location.search);
            const password = currentParams.get('password');
            const params = new URLSearchParams();
            params.set('url', originalLink);
            params.set('embedded', '1');
            if (password) {
                params.set('password', password);
            }
            return '/reader?' + params.toString();
        }

        function getItems() {
            return Array.from(document.querySelectorAll('.feed-item'));
        }

        function findItem(link) {
            return link ? getItems().find(item => item.dataset.link === link) || null : null;
        }

        function selectItem(card) {
            if (!card) return;
            selectedLink = card.dataset.link || null;
            document.querySelectorAll('.feed-item.is-selected').forEach(el => {
                if (el !== card) el.classList.remove('is-selected');
            });
            card.classList.add('is-selected');
            card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        // Marks the card whose article is shown in the reader, even after the selection moved on
        function markOpenItem() {
            document.querySelectorAll('.feed-item.is-open').forEach(el => el.classList.remove('is-open'));
            const card = findItem(openLink);
            if (card) card.classList.add('is-open');
        }

        function clearReaderTimers() {
            clearTimeout(readerLoadTimer);
            clearTimeout(skeletonTimer);
            readerLoadTimer = null;
            skeletonTimer = null;
        }

        function revealReader(url) {
            if (url && openLink && url !== openLink) return;
            readerReady = true;
            clearReaderTimers();
            const loadingState = document.getElementById('reader-loading-state');
            if (loadingState) loadingState.hidden = true;
            const errorState = document.getElementById('reader-error-state');
            if (errorState) errorState.hidden = true;
            const frame = document.getElementById('reader-frame');
            if (frame) frame.classList.remove('is-loading', 'is-stale');

            // Reading on with Space should feel instant: warm up the next article
            const openCard = findItem(openLink);
            const items = getItems();
            const next = openCard ? items[items.indexOf(openCard) + 1] : null;
            if (next) prefetchReader(next.dataset.link);
        }

        // Loads a reader page into the service worker cache. Only while a reader is open,
        // one request at a time: every page runs the full extraction chain on the server.
        function prefetchReader(link) {
            if (!link || prefetchInFlight || prefetchedReaderLinks.has(link)) return;
            if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return;
            prefetchedReaderLinks.add(link);
            prefetchInFlight = true;
            fetch(getReaderUrl(link), { credentials: 'same-origin' })
                .catch(() => {})
                .finally(() => {
                    prefetchInFlight = false;
                });
        }

        function openArticleInSplitView(link, cardElement) {
            if (!link) return;

            openLink = link;
            readerReady = false;
            if (cardElement) {
                selectItem(cardElement);
            } else {
                selectedLink = link;
            }
            markOpenItem();

            // Mark as read locally and remotely
            const linkEl = cardElement ? cardElement.querySelector('.feed-link') : null;
            if (linkEl) {
                markAsRead(link, linkEl);
            } else {
                saveLocalReadStatus([link], true);
                postReadStatus('/mark-read', 'link', link).catch(() => {});
            }

            // Ensure split layout is open
            const layout = document.querySelector('.app-layout');
            if (layout) {
                layout.classList.remove('split-closed');
            }
            const toggleBtn = document.getElementById('split-toggle-btn');
            if (toggleBtn) {
                toggleBtn.classList.add('is-on');
                toggleBtn.setAttribute('aria-pressed', 'true');
            }

            // Update URL without page reload
            try {
                const urlObj = new URL(window.location.href);
                urlObj.searchParams.set('url', link);
                window.history.replaceState(null, '', urlObj.pathname + urlObj.search);
            } catch (e) {}

            // Update reader pane states
            const emptyState = document.getElementById('reader-empty-state');
            const loadingState = document.getElementById('reader-loading-state');
            const errorState = document.getElementById('reader-error-state');
            const frame = document.getElementById('reader-frame');

            if (emptyState) emptyState.hidden = true;
            if (errorState) errorState.hidden = true;
            if (!frame) return;

            const renderError = () => {
                if (openLink !== link) return;
                clearReaderTimers();
                if (loadingState) loadingState.hidden = true;
                frame.classList.remove('is-stale');
                frame.classList.add('is-loading');
                if (!errorState) return;
                errorState.innerHTML = '<h3>Laden fehlgeschlagen</h3>' +
                    '<p>Der Artikel konnte im Reader Mode nicht geladen werden.</p>' +
                    '<div style="display: flex; gap: 8px; justify-content: center; margin-top: 12px;">' +
                    '<button type="button" class="tab-btn" onclick="retryCurrentArticle()">Erneut versuchen</button>' +
                    '<a href="' + encodeURI(link) + '" target="_blank" rel="noopener noreferrer" class="tab-btn active">Original öffnen ↗</a>' +
                    '</div>';
                errorState.hidden = false;
            };

            // Keep the previous article visible but dimmed; the skeleton only appears when loading takes a while
            clearReaderTimers();
            frame.classList.remove('is-loading');
            frame.classList.add('is-stale');
            skeletonTimer = setTimeout(() => {
                if (openLink !== link) return;
                if (loadingState) loadingState.hidden = false;
                frame.classList.add('is-loading');
            }, SKELETON_DELAY_MS);
            readerLoadTimer = setTimeout(renderError, 12000);

            frame.onload = () => {
                revealReader(link);
            };
            frame.onerror = renderError;
            frame.src = getReaderUrl(link);
        }

        function retryCurrentArticle() {
            if (openLink) {
                openArticleInSplitView(openLink, findItem(openLink));
            }
        }

        // A focused iframe would keep swallowing the shortcuts once its article is gone
        function releaseReaderFocus() {
            const frame = document.getElementById('reader-frame');
            if (frame && document.activeElement === frame) {
                frame.blur();
                window.focus();
            }
        }

        // Closes the article; the selection stays so skimming can continue
        function closeSplitView() {
            openLink = null;
            markOpenItem();
            releaseReaderFocus();

            clearReaderTimers();
            const emptyState = document.getElementById('reader-empty-state');
            const loadingState = document.getElementById('reader-loading-state');
            const errorState = document.getElementById('reader-error-state');
            const frame = document.getElementById('reader-frame');

            if (loadingState) loadingState.hidden = true;
            if (errorState) errorState.hidden = true;
            if (emptyState) emptyState.hidden = false;
            if (frame) {
                frame.src = 'about:blank';
                frame.classList.remove('is-loading', 'is-stale');
            }

            try {
                const urlObj = new URL(window.location.href);
                urlObj.searchParams.delete('url');
                window.history.replaceState(null, '', urlObj.pathname + urlObj.search);
            } catch (e) {}
        }

        function toggleSplitView() {
            const layout = document.querySelector('.app-layout');
            if (!layout) return;
            const isClosed = layout.classList.toggle('split-closed');
            if (isClosed) releaseReaderFocus();
            const toggleBtn = document.getElementById('split-toggle-btn');
            if (toggleBtn) {
                toggleBtn.classList.toggle('is-on', !isClosed);
                toggleBtn.setAttribute('aria-pressed', isClosed ? 'false' : 'true');
            }
        }

        // The open article's window, as long as it is visible and same-origin
        function getReaderWindow() {
            const frame = document.getElementById('reader-frame');
            const layout = document.querySelector('.app-layout');
            if (!openLink || !frame || !frame.contentWindow) return null;
            if (layout && layout.classList.contains('split-closed')) return null;
            try {
                return frame.contentWindow.document ? frame.contentWindow : null;
            } catch (e) {
                return null;
            }
        }

        // Scrolls the open article by about one screen.
        // Returns false when there is nothing left to scroll in that direction.
        function pageReader(direction) {
            const win = getReaderWindow();
            if (!win) return false;
            // Still loading (the frame may still show the previous page):
            // swallow the key instead of jumping past an article nobody has seen
            if (!readerReady) return true;

            const root = win.document.documentElement;
            if (direction > 0 && win.scrollY + win.innerHeight >= root.scrollHeight - 4) return false;
            if (direction < 0 && win.scrollY <= 0) return false;

            const header = win.document.querySelector('header');
            const headerHeight = header ? header.offsetHeight : 0;
            const lineHeight = parseFloat(win.getComputedStyle(win.document.body).lineHeight) || 24;
            const distance = Math.max(80, win.innerHeight - headerHeight - 2 * lineHeight);
            win.scrollBy({ top: direction * distance, behavior: 'smooth' });
            return true;
        }

        // Scrolls the open article step by step with the Up/Down arrow keys.
        function scrollReader(direction, repeat) {
            const win = getReaderWindow();
            if (!win) return false;
            if (!readerReady) return true;

            const distance = repeat ? 72 : 120;
            win.scrollBy({ top: direction * distance, behavior: repeat ? 'auto' : 'smooth' });
            return true;
        }

        let dialogReturnFocus = null;
        let dialogRestoreFocus = true;

        function isShortcutDialogOpen() {
            const dialog = document.getElementById('shortcut-dialog');
            return !!dialog && !dialog.hidden;
        }

        // restoreFocus: false when opened with the mouse, so focus doesn't land on the icon
        // as keyboard focus afterwards (Space would reopen the dialog instead of reading on)
        function openShortcutDialog(restoreFocus) {
            const dialog = document.getElementById('shortcut-dialog');
            if (!dialog || !dialog.hidden) return;
            dialogReturnFocus = document.activeElement;
            dialogRestoreFocus = restoreFocus !== false;
            dialog.hidden = false;
            const closeBtn = document.getElementById('shortcut-dialog-close');
            if (closeBtn) closeBtn.focus();
        }

        function closeShortcutDialog() {
            const dialog = document.getElementById('shortcut-dialog');
            if (!dialog || dialog.hidden) return;
            dialog.hidden = true;
            if (dialogRestoreFocus && dialogReturnFocus && typeof dialogReturnFocus.focus === 'function') {
                dialogReturnFocus.focus();
            }
            dialogReturnFocus = null;
        }

        function initShortcutDialog() {
            const dialog = document.getElementById('shortcut-dialog');
            const openBtn = document.getElementById('shortcuts-btn');
            const closeBtn = document.getElementById('shortcut-dialog-close');
            // detail is 0 for keyboard activation of the button
            if (openBtn) openBtn.addEventListener('click', (e) => openShortcutDialog(e.detail === 0));
            if (closeBtn) closeBtn.addEventListener('click', closeShortcutDialog);
            if (dialog) {
                dialog.addEventListener('click', (e) => {
                    if (e.target === dialog) closeShortcutDialog();
                });
            }
        }

        // Desktop keyboard shortcuts (listed in src/shortcuts.ts). Returns true when the key was handled.
        function handleShortcut(key, shiftKey, repeat) {
            if (!isLargeScreen()) return false;

            if (isShortcutDialogOpen()) {
                if (key === 'Escape' || key === '?') {
                    closeShortcutDialog();
                    return true;
                }
                return false;
            }

            const items = getItems();
            const selected = findItem(selectedLink);
            const index = selected ? items.indexOf(selected) : -1;
            const letter = key.length === 1 ? key.toLowerCase() : '';
            const open = (card) => {
                if (card && card.dataset.link) openArticleInSplitView(card.dataset.link, card);
            };

            if (key === '?') {
                openShortcutDialog();
                return true;
            }
            if (letter === 'j') {
                selectItem(items[Math.min(index + 1, items.length - 1)]);
                return true;
            }
            if (letter === 'k') {
                selectItem(items[Math.max(index - 1, 0)]);
                return true;
            }
            if (key === 'ArrowDown' || key === 'ArrowUp') {
                return scrollReader(key === 'ArrowDown' ? 1 : -1, repeat);
            }
            if (key === 'Enter') {
                open(selected);
                return !!selected;
            }
            if (key === ' ') {
                if (shiftKey) {
                    pageReader(-1);
                } else if (repeat) {
                    // A held Space only scrolls, it never opens the next article
                    pageReader(1);
                } else if (!selected) {
                    open(items[0]);
                } else if (selectedLink !== openLink || !getReaderWindow()) {
                    open(selected);
                } else if (!pageReader(1)) {
                    open(items[index + 1]);
                }
                return true;
            }
            if (key === 'Escape') {
                if (!openLink) return false;
                closeSplitView();
                return true;
            }
            if (key === 'ArrowLeft' || key === 'ArrowRight') {
                const tabs = Array.from(document.querySelectorAll('.tab-btn'));
                const active = tabs.findIndex(tab => tab.classList.contains('active'));
                const target = tabs[active + (key === 'ArrowRight' ? 1 : -1)];
                if (target) target.click();
                return !!target;
            }
            if (letter === 'o') {
                if (selected) window.open(selected.dataset.link, '_blank', 'noopener,noreferrer');
                return !!selected;
            }
            if (letter === 'm') {
                if (!selected) return false;
                if (selected.classList.contains('is-read')) {
                    markAsUnreadFromSwipe(selected);
                } else {
                    markAsRead(selected.dataset.link, selected.querySelector('.feed-link'));
                }
                return true;
            }
            if (letter === 'f') {
                if (!selected) return false;
                toggleSaved(selected.dataset.link);
                return true;
            }
            if (letter === 's') {
                const win = getReaderWindow();
                const summaryBtn = win ? win.document.getElementById('summary-btn') : null;
                if (summaryBtn) summaryBtn.click();
                return !!summaryBtn;
            }
            if (letter === 'a' && shiftKey) {
                markAllAsReadCurrentFeed();
                return true;
            }
            if (letter === 'r') {
                refreshFeed({ silent: false });
                return true;
            }
            if (letter === 'v') {
                toggleSplitView();
                return true;
            }
            return false;
        }

        function isTypingTarget(target) {
            if (!target || !target.tagName) return false;
            const tag = target.tagName.toLowerCase();
            return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
        }

        // Enter and Space keep their native meaning on buttons (Enter also on links, except the cards),
        // but only when they were focused with the keyboard: a mouse click focuses buttons as well
        function isActivationTarget(target, key) {
            if (key !== 'Enter' && key !== ' ') return false;
            if (!target || !target.closest) return false;
            const control = target.closest(key === ' ' ? 'button, [role="button"]' : 'button, [role="button"], a:not(.feed-link)');
            if (!control) return false;
            try {
                return control.matches(':focus-visible');
            } catch (err) {
                return true;
            }
        }

        // Navigations inside the app get a matching view transition
        function initNavigation() {
            const tabs = Array.from(document.querySelectorAll('.tab-btn'));
            const activeIndex = tabs.findIndex(tab => tab.classList.contains('active'));

            tabs.forEach((tab, index) => {
                tab.addEventListener('click', (e) => {
                    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || index === activeIndex) return;
                    window.tldrApp.clearSharedNames();
                    window.tldrApp.nameShared(feedList, 'feed-list');
                    window.tldrApp.setTransition({ type: index > activeIndex ? 'tab-next' : 'tab-prev' });
                    window.tldrApp.startNavigation();
                });
            });

            // Delegated so refreshed items are covered as well
            feedList.addEventListener('click', (e) => {
                if (e.target.closest('.more-link')) return;

                const link = e.target.closest('.feed-link');
                if (!link) return;

                const card = link.closest('.feed-item');
                if (!card) return;

                const articleUrl = card.dataset.link;
                if (!articleUrl) return;

                if (isLargeScreen()) {
                    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                    e.preventDefault();
                    openArticleInSplitView(articleUrl, card);
                    return;
                }

                if (e.defaultPrevented || link.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey) return;
                window.tldrApp.clearSharedNames();
                window.tldrApp.nameShared(card.querySelector('.feed-item-title'), 'article-title');
                window.tldrApp.setTransition({ type: 'push', link: card.dataset.link });
                saveScrollPosition();
                window.tldrApp.startNavigation();
            });

            window.addEventListener('keydown', (e) => {
                if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
                if (isTypingTarget(e.target) || isActivationTarget(e.target, e.key)) return;
                if (handleShortcut(e.key, e.shiftKey, e.repeat)) e.preventDefault();
            });

            window.addEventListener('message', (e) => {
                if (e.origin !== window.location.origin) return;
                if (e.data && e.data.type === 'reader-ready') {
                    revealReader(e.data.url);
                    sendSaveStateToReader();
                } else if (e.data && e.data.type === 'toggle-save') {
                    toggleSaved(e.data.url || openLink);
                } else if (e.data && e.data.type === 'reader-keydown') {
                    handleShortcut(e.data.key, !!e.data.shiftKey, !!e.data.repeat);
                } else if (e.data && e.data.type === 'close-reader') {
                    closeSplitView();
                }
            });
        }

        function saveScrollPosition() {
            try {
                sessionStorage.setItem(SCROLL_KEY, String(feedList.scrollTop));
            } catch (err) {}
        }

        // Coming back from an article: restore the list position and morph the title back into its card
        window.tldrApp.whenRevealed((transition, hasViewTransition) => {
            window.tldrApp.clearSharedNames();
            if (!transition || (transition.type !== 'pop' && transition.type !== 'swipe-back')) return;
            try {
                const saved = sessionStorage.getItem(SCROLL_KEY);
                if (saved !== null) feedList.scrollTop = Number(saved);
            } catch (err) {}
            if (hasViewTransition && transition.type === 'pop' && transition.link) {
                const card = Array.from(document.querySelectorAll('.feed-item'))
                    .find(item => item.dataset.link === transition.link);
                if (card) window.tldrApp.nameShared(card.querySelector('.feed-item-title'), 'article-title');
            }
        });
        window.addEventListener('pagehide', saveScrollPosition);

        function updateHeaderHeight() {
            const header = document.querySelector('header');
            if (header) document.documentElement.style.setProperty('--header-height', header.offsetHeight + 'px');
        }

        // Fetch a fresh copy of this feed (bypassing the service worker cache) and merge it in place
        let pendingFeed = null;
        let refreshing = null;
        const STALE_AFTER_MS = 5 * 60 * 1000;

        function fetchFreshFeed() {
            return fetch(location.href, {
                cache: 'no-store',
                credentials: 'same-origin',
                headers: { 'X-Refresh': '1' }
            }).then(res => {
                if (res.status === 401) {
                    location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
                    throw new Error('Unauthorized');
                }
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.text();
            }).then(html => new DOMParser().parseFromString(html, 'text/html'));
        }

        function updateFreshness(doc) {
            const freshFooter = doc.getElementById('feed-updated');
            const footer = document.getElementById('feed-updated');
            if (freshFooter && footer) footer.innerHTML = freshFooter.innerHTML;
            document.body.dataset.generated = doc.body.dataset.generated || String(Date.now());
            updateFeedStand();
            const freshLinks = readFeedLinks(doc);
            if (freshLinks) {
                FEED_LINKS = freshLinks;
                updateUnreadCount();
            }
            const freshSaved = readSavedLinks(doc);
            if (freshSaved) SAVED_LINKS = new Set(freshSaved);
            applySavedStatus();
        }

        function applyFeed(doc, addedLinks) {
            updateFreshness(doc);
            const freshList = doc.querySelector('main.feed-list');
            if (!freshList) return;

            const swap = () => {
                document.documentElement.classList.add('no-stagger');
                feedList.innerHTML = freshList.innerHTML;
                const items = feedList.querySelectorAll('.feed-item');
                items.forEach(item => {
                    if (addedLinks.includes(item.dataset.link)) item.classList.add('is-new');
                });
                prepareLinks(feedList);
                applyLocalReadStatus();
                applySavedStatus();
                const selectedItem = findItem(selectedLink);
                if (selectedItem) selectedItem.classList.add('is-selected');
                markOpenItem();
                initSwipeGestures(items);
                initMoreToggle(feedList);
            };
            if (document.startViewTransition) {
                window.tldrApp.nameShared(feedList, 'feed-list');
                document.startViewTransition(swap).finished.finally(() => window.tldrApp.clearSharedNames());
            } else {
                swap();
            }
        }

        function refreshFeed(options) {
            if (refreshing) return refreshing;
            const silent = options && options.silent;
            refreshing = fetchFreshFeed().then(doc => {
                const currentLinks = Array.from(feedList.querySelectorAll('.feed-item')).map(item => item.dataset.link);
                const freshLinks = Array.from(doc.querySelectorAll('main.feed-list .feed-item')).map(item => item.dataset.link);
                const addedLinks = freshLinks.filter(link => !currentLinks.includes(link));
                const changed = freshLinks.join(' ') !== currentLinks.join(' ');

                if (!changed) {
                    updateFreshness(doc);
                    if (!silent) window.tldrApp.toast('Alles aktuell');
                    return;
                }
                // Don't shuffle the list under someone who is reading further down
                if (silent && feedList.scrollTop > 40) {
                    pendingFeed = { doc, addedLinks };
                    const pill = document.querySelector('.new-articles-pill');
                    pill.textContent = addedLinks.length > 0
                        ? '↑ ' + addedLinks.length + (addedLinks.length === 1 ? ' neuer Artikel' : ' neue Artikel')
                        : '↑ Feed aktualisiert';
                    pill.classList.add('is-visible');
                    return;
                }
                applyFeed(doc, addedLinks);
                if (addedLinks.length > 0) {
                    window.tldrApp.toast(addedLinks.length + (addedLinks.length === 1 ? ' neuer Artikel' : ' neue Artikel'));
                } else if (!silent) {
                    window.tldrApp.toast('Feed aktualisiert');
                }
            }).catch(err => {
                console.error('Failed to refresh feed:', err);
                if (!silent) window.tldrApp.toast(navigator.onLine ? 'Aktualisierung fehlgeschlagen' : 'Du bist offline');
            }).finally(() => {
                refreshing = null;
            });
            return refreshing;
        }

        function initNewArticlesPill() {
            const pill = document.querySelector('.new-articles-pill');
            pill.addEventListener('click', () => {
                pill.classList.remove('is-visible');
                feedList.scrollTo({ top: 0, behavior: 'smooth' });
                if (pendingFeed) {
                    applyFeed(pendingFeed.doc, pendingFeed.addedLinks);
                    pendingFeed = null;
                }
            });
        }

        function refreshIfStale() {
            const generated = Number(document.body.dataset.generated || 0);
            if (document.visibilityState === 'visible' && Date.now() - generated > STALE_AFTER_MS) {
                refreshFeed({ silent: true });
            }
        }

        // Pull down at the top of the list to refresh, like a native app
        function initPullToRefresh() {
            const indicator = document.querySelector('.ptr-indicator');
            const TRIGGER = 70;
            const MAX = 110;
            let startX = 0;
            let startY = 0;
            let tracking = false;
            let pulling = false;
            let distance = 0;
            let armed = false;

            const render = (value, animate) => {
                const transition = animate ? 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s' : 'none';
                feedList.style.transition = transition;
                indicator.style.transition = transition;
                feedList.style.transform = value > 0 ? 'translateY(' + value + 'px)' : '';
                indicator.style.transform = 'translateY(' + (value - 60) + 'px) rotate(' + value * 2 + 'deg)';
                indicator.style.opacity = String(Math.min(1, value / TRIGGER));
            };

            feedList.addEventListener('touchstart', (e) => {
                if (refreshing || feedList.scrollTop > 0 || e.touches.length !== 1) return;
                startX = e.touches[0].clientX;
                startY = e.touches[0].clientY;
                tracking = true;
                pulling = false;
                distance = 0;
                armed = false;
            }, { passive: true });

            feedList.addEventListener('touchmove', (e) => {
                if (!tracking) return;
                const dx = e.touches[0].clientX - startX;
                const dy = e.touches[0].clientY - startY;
                if (!pulling) {
                    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
                    if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || feedList.scrollTop > 0) {
                        tracking = false;
                        return;
                    }
                    pulling = true;
                }
                e.preventDefault();
                // Rubber band resistance
                distance = Math.min(MAX, dy * 0.5);
                if ((distance >= TRIGGER) !== armed) {
                    armed = distance >= TRIGGER;
                    indicator.classList.toggle('is-armed', armed);
                    if (armed) window.tldrApp.haptic();
                }
                render(distance, false);
            }, { passive: false });

            const end = () => {
                if (!tracking) return;
                tracking = false;
                if (!pulling) return;
                pulling = false;
                indicator.classList.remove('is-armed');
                if (!armed) {
                    render(0, true);
                    return;
                }
                indicator.classList.add('is-refreshing');
                render(56, true);
                const minimumSpin = new Promise(resolve => setTimeout(resolve, 600));
                Promise.all([refreshFeed({ silent: false }), minimumSpin]).then(() => {
                    indicator.classList.remove('is-refreshing');
                    render(0, true);
                });
            };
            feedList.addEventListener('touchend', end, { passive: true });
            feedList.addEventListener('touchcancel', end, { passive: true });
        }

        // Run gesture and toggle initialization when DOM is ready
        // Push notifications: the server sends one new insight at a time (see src/push.ts)
        function initPushToggle() {
            const btn = document.getElementById('push-toggle-btn');
            if (!btn || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;

            const password = new URLSearchParams(window.location.search).get('password');
            // The service worker builds the URLs for notification taps, so it needs the password as well
            const shareAuth = () => {
                const worker = navigator.serviceWorker.controller;
                if (password && worker) worker.postMessage({ type: 'auth', password });
            };
            shareAuth();
            navigator.serviceWorker.addEventListener('controllerchange', shareAuth);
            const withPassword = (path) => password ? path + '?password=' + encodeURIComponent(password) : path;
            const postJson = (path, body) => fetch(withPassword(path), {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            }).then(res => {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res;
            });

            const toKey = (base64) => {
                const padded = (base64 + '='.repeat((4 - base64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
                return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
            };
            const sameKey = (buffer, base64) => {
                if (!buffer) return false;
                const a = new Uint8Array(buffer);
                const b = toKey(base64);
                return a.length === b.length && a.every((value, i) => value === b[i]);
            };

            let publicKey = '';
            const setState = (on) => {
                btn.classList.toggle('is-on', on);
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
                const label = on ? 'Benachrichtigungen deaktivieren' : 'Benachrichtigungen aktivieren';
                btn.dataset.tip = label;
                btn.setAttribute('aria-label', 'Push-' + label);
            };
            const subscribe = (registration) => registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: toKey(publicKey)
            });

            fetch(withPassword('/push/config'), { credentials: 'same-origin', cache: 'no-store' })
                .then(res => res.ok ? res.json() : null)
                .then(async (config) => {
                    if (!config || !config.enabled || !config.publicKey) return;
                    publicKey = config.publicKey;
                    btn.hidden = false;
                    updateHeaderHeight();

                    const registration = await navigator.serviceWorker.ready;
                    let subscription = await registration.pushManager.getSubscription();
                    if (subscription && Notification.permission === 'granted') {
                        // The server key changed (e.g. redeploy without fixed VAPID keys): subscribe again
                        if (!sameKey(subscription.options.applicationServerKey, publicKey)) {
                            await subscription.unsubscribe();
                            subscription = await subscribe(registration);
                        }
                        // Re-register on every launch so the server never silently forgets this device
                        await postJson('/push/subscribe', { subscription: subscription.toJSON(), welcome: false });
                    }
                    setState(!!subscription && Notification.permission === 'granted');
                })
                .catch(err => console.error('Push setup failed:', err));

            btn.addEventListener('click', async () => {
                btn.classList.add('is-busy');
                window.tldrApp.haptic();
                try {
                    const registration = await navigator.serviceWorker.ready;
                    const existing = await registration.pushManager.getSubscription();
                    if (existing && btn.classList.contains('is-on')) {
                        await postJson('/push/unsubscribe', { endpoint: existing.endpoint }).catch(() => {});
                        await existing.unsubscribe();
                        setState(false);
                        window.tldrApp.toast('Benachrichtigungen aus');
                        return;
                    }

                    const permission = await Notification.requestPermission();
                    if (permission !== 'granted') {
                        window.tldrApp.toast(permission === 'denied' ? 'Benachrichtigungen sind blockiert' : 'Nicht aktiviert');
                        return;
                    }
                    let subscription = existing;
                    if (subscription && !sameKey(subscription.options.applicationServerKey, publicKey)) {
                        await subscription.unsubscribe();
                        subscription = null;
                    }
                    if (!subscription) subscription = await subscribe(registration);
                    await postJson('/push/subscribe', { subscription: subscription.toJSON(), welcome: true });
                    setState(true);
                    window.tldrApp.toast('Benachrichtigungen an');
                } catch (err) {
                    console.error('Push toggle failed:', err);
                    window.tldrApp.toast('Das hat nicht geklappt');
                } finally {
                    btn.classList.remove('is-busy');
                }
            });
        }

        function initAll() {
            applyLocalReadStatus();
            applySavedStatus();
            initSaveButtons();
            updateFeedStand();
            initTabScrolling();
            initSwipeGestures(document.querySelectorAll('.feed-item'));
            initMoreToggle(document);
            initNavigation();
            initShortcutDialog();
            initPullToRefresh();
            initNewArticlesPill();
            initPushToggle();
            updateHeaderHeight();
            window.addEventListener('resize', updateHeaderHeight);
            document.addEventListener('visibilitychange', refreshIfStale);
            window.addEventListener('pageshow', (e) => {
                if (e.persisted) {
                    applyLocalReadStatus();
                    applySavedStatus();
                    refreshIfStale();
                }
            });
            setTimeout(refreshIfStale, 1200);

            // Auto-open article in split view if requested via url parameter on large screens
            const initialArticleUrl = new URLSearchParams(window.location.search).get('url');
            if (initialArticleUrl && isLargeScreen()) {
                const card = Array.from(document.querySelectorAll('.feed-item'))
                    .find(item => item.dataset.link === initialArticleUrl);
                if (card) {
                    openArticleInSplitView(initialArticleUrl, card);
                }
            }
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initAll);
        } else {
            initAll();
        }
    </script>
    ${renderShortcutDialog()}
    ${PWA_BODY_END}
</body>
</html>`;
};

/**
 * Escapes HTML special characters to prevent XSS
 */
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

/**
 * Escapes HTML attribute values (for href, src, etc.)
 * URLs need to escape HTML entities but preserve URL structure
 */
function escapeHtmlAttr(text: string): string {
  // For attributes, we need to escape quotes and ampersands
  // Other HTML entities are fine in attribute values
  return text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
