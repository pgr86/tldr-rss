import {
  buildAuthCookieHeader,
  buildClearAuthCookieHeader,
  isPasswordValid,
  isValidAuthCookie,
  renderLoginHtml,
  sanitizeNextPath,
} from "../src/auth";
import {
  addBookmark,
  getBookmarkedLinks,
  getBookmarks,
  isBookmarked,
  removeBookmark,
} from "../src/bookmarks";
import { getCache } from "../src/cache";
import { FEEDS, isSupportedFeed } from "../src/config";
import { fetchAllFeeds, fetchFeedNews } from "../src/feed";
import { renderHtmlFeed, renderSavedFeed } from "../src/html";
import { linkHash } from "../src/postMeta";
import {
  addSubscription,
  getPushConfig,
  removeSubscription,
  sendWelcomeNotification,
} from "../src/push";
import { fetchReaderArticle, renderReaderHtml } from "../src/reader";
import {
  isRead,
  markAllAsRead,
  markAsRead,
  markAsUnread,
} from "../src/readStatus";
import { renderRssFeed } from "../src/rss";
import { isSummaryEnabled, summarizeArticle } from "../src/summary";

const FOUR_HOURS_IN_SECONDS = 60 * 60 * 4;
const ONE_DAY_IN_SECONDS = 60 * 60 * 24;

type RequestLike = {
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  url?: string;
  method?: string;
  body?: unknown;
};

type ResponseLike = {
  status(code: number): ResponseLike;
  setHeader(name: string, value: string): void;
  send(body: string): void;
  json(body: unknown): void;
};

const getQueryParam = (
  value: string | string[] | undefined,
): string | undefined => {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
};

// Vercel hands over a parsed body, the Node server a raw string
const parseJsonBody = (body: unknown): Record<string, unknown> => {
  if (typeof body === "string") {
    try {
      const parsed: unknown = JSON.parse(body);
      return typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)
    : {};
};

const parseFormOrJsonBody = (req: RequestLike): Record<string, unknown> => {
  if (typeof req.body === "object" && req.body !== null) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body !== "string") {
    return {};
  }
  const contentType = (
    getQueryParam(req.headers["content-type"]) || ""
  ).toLowerCase();
  if (contentType.includes("application/json")) {
    return parseJsonBody(req.body);
  }
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(req.body));
  }
  const trimmed = req.body.trim();
  if (trimmed.startsWith("{")) {
    return parseJsonBody(trimmed);
  }
  return Object.fromEntries(new URLSearchParams(req.body));
};

const isSecureRequest = (req: RequestLike): boolean => {
  const forwardedProto = getQueryParam(req.headers["x-forwarded-proto"]);
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  const origin =
    getQueryParam(req.headers.origin) || getQueryParam(req.headers.referer);
  if (origin) {
    return origin.toLowerCase().startsWith("https://");
  }
  return process.env.VERCEL === "1";
};

const isHtmlPageRequest = (
  req: RequestLike,
  pathname: string,
  url: URL,
): boolean => {
  if ((req.method || "GET").toUpperCase() !== "GET") return false;
  if (getQueryParam(req.headers["x-refresh"]) === "1") return false;
  if (pathname === "/reader" || pathname === "/article") return true;
  if (pathname.endsWith(".html")) return true;
  const format =
    getQueryParam(req.query?.format) || url.searchParams.get("format");
  return format === "html";
};

const getBaseUrl = (req: RequestLike): string => {
  const forwardedProto = getQueryParam(req.headers["x-forwarded-proto"]);
  const forwardedHost = getQueryParam(req.headers["x-forwarded-host"]);
  const host = forwardedHost || getQueryParam(req.headers.host) || "localhost";
  const protocol = forwardedProto || "https";

  return `${protocol}://${host}`;
};

const isSponsored = (title: string): boolean => {
  const titleLower = title.toLowerCase();
  return (
    titleLower.includes("(sponsor)") ||
    titleLower.includes("(sponsoren)") ||
    titleLower.includes("(sponsored)")
  );
};

const MAX_LIST_ARTICLES = 50;

/**
 * Hashed links of the unread articles each feed page would list, taken from the cache only
 * (never fetched here). Feeds without a cache entry are left out and get no count.
 */
const collectFeedLinks = (): Record<string, string[]> => {
  const feedLinks: Record<string, string[]> = {};
  FEEDS.forEach((feedName) => {
    const cached = getCache<{ title: string; link: string; date: string }[]>(
      `feed_news:${feedName}`,
    );
    if (!Array.isArray(cached)) return;
    feedLinks[feedName] = cached
      .filter((item) => !isSponsored(item.title))
      .sort(
        (first, second) =>
          new Date(second.date).getTime() - new Date(first.date).getTime(),
      )
      .slice(0, MAX_LIST_ARTICLES)
      .filter((item) => !isRead(item.link))
      .map((item) => linkHash(item.link));
  });
  return feedLinks;
};

export default async function handler(
  req: RequestLike,
  res: ResponseLike,
): Promise<void> {
  // Always set X-Robots-Tag to prevent search engine indexing
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");

  // 1. Handle CORS preflight (OPTIONS method)
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.status(204).send("");
    return;
  }

  const url = new URL(req.url || "/", getBaseUrl(req));
  const pathname = url.pathname;

  // Serve robots.txt without authentication
  if (pathname === "/robots.txt") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res
      .status(200)
      .send(
        "User-agent: *\nDisallow: /reader\nDisallow: /article\nDisallow: /\n",
      );
    return;
  }

  // 2. Login / Logout routes (persistent HttpOnly cookie auth)
  if (pathname === "/login") {
    res.setHeader("Cache-Control", "no-store");
    const nextFromQuery =
      getQueryParam(req.query?.next) ||
      url.searchParams.get("next") ||
      undefined;

    if (req.method === "POST") {
      const body = parseFormOrJsonBody(req);
      const submittedPassword =
        typeof body.password === "string" ? body.password : undefined;
      const nextPath = sanitizeNextPath(
        typeof body.next === "string" ? body.next : nextFromQuery,
      );

      if (isPasswordValid(submittedPassword)) {
        res.setHeader(
          "Set-Cookie",
          buildAuthCookieHeader(isSecureRequest(req)),
        );
        res.setHeader("Location", nextPath);
        res.status(303).send("");
        return;
      }

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.status(401).send(
        renderLoginHtml({
          next: nextPath,
          error: "Falsches Passwort. Bitte erneut versuchen.",
        }),
      );
      return;
    }

    const nextPath = sanitizeNextPath(nextFromQuery);
    if (isValidAuthCookie(req.headers.cookie)) {
      res.setHeader("Location", nextPath);
      res.status(302).send("");
      return;
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(renderLoginHtml({ next: nextPath }));
    return;
  }

  if (pathname === "/logout" && req.method === "POST") {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Set-Cookie",
      buildClearAuthCookieHeader(isSecureRequest(req)),
    );
    res.setHeader("Location", "/login");
    res.status(303).send("");
    return;
  }

  // 3. Authentication Check (persistent cookie or ?password= for RSS/API clients)
  const queryPassword =
    getQueryParam(req.query?.password) ||
    url.searchParams.get("password") ||
    undefined;
  const isAuthenticated =
    isValidAuthCookie(req.headers.cookie) || isPasswordValid(queryPassword);

  if (!isAuthenticated) {
    res.setHeader("Cache-Control", "no-store");
    if (isHtmlPageRequest(req, pathname, url)) {
      const nextTarget = sanitizeNextPath(`${pathname}${url.search}`);
      res.setHeader(
        "Location",
        `/login?next=${encodeURIComponent(nextTarget)}`,
      );
      res.status(302).send("");
      return;
    }
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  // 3. Reader Mode API Route
  if (pathname === "/reader" || pathname === "/article") {
    const targetUrl =
      getQueryParam(req.query?.url) || url.searchParams.get("url");
    if (!targetUrl) {
      res.status(400).json({ error: "Missing url parameter" });
      return;
    }

    try {
      const article = await fetchReaderArticle(targetUrl);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      if (article.isFallback) {
        // A failed extraction (paywall, timeout, rate limit) must not stick in any cache
        res.setHeader("X-Reader-Fallback", "1");
        res.setHeader("Cache-Control", "no-store");
      } else {
        res.setHeader(
          "Cache-Control",
          `public, s-maxage=${ONE_DAY_IN_SECONDS}, stale-while-revalidate=86400`,
        );
      }
      res
        .status(200)
        .send(renderReaderHtml(article, { summarize: isSummaryEnabled() }));
    } catch (error) {
      res.status(500).json({
        error: `Failed to load article in reader mode: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
    return;
  }

  // AI summary of the article text the reader already shows
  if (pathname === "/summary" && req.method === "POST") {
    res.setHeader("Cache-Control", "no-store");
    if (!isSummaryEnabled()) {
      res.status(503).json({ error: "Zusammenfassungen sind nicht aktiviert" });
      return;
    }

    const body = parseJsonBody(req.body);
    const { url: articleUrl, title, text } = body;
    if (typeof articleUrl !== "string" || typeof text !== "string") {
      res.status(400).json({ error: "Missing url or text" });
      return;
    }
    if (text.trim().length < 200) {
      res
        .status(422)
        .json({ error: "Der Artikel ist zu kurz für eine Zusammenfassung" });
      return;
    }

    try {
      const summary = await summarizeArticle(
        articleUrl,
        typeof title === "string" ? title : "",
        text,
      );
      res.status(200).json(summary);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }

  // Web push routes
  if (pathname === "/push/config") {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(getPushConfig());
    return;
  }

  if (pathname === "/push/subscribe" && req.method === "POST") {
    const body = parseJsonBody(req.body);
    try {
      const isNew = addSubscription(body.subscription);
      if (isNew && body.welcome === true) {
        await sendWelcomeNotification(
          body.subscription as Parameters<typeof sendWelcomeNotification>[0],
        );
      }
      res.status(200).json({ success: true });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }

  if (pathname === "/push/unsubscribe" && req.method === "POST") {
    const body = parseJsonBody(req.body);
    if (typeof body.endpoint === "string") {
      removeSubscription(body.endpoint);
    }
    res.status(200).json({ success: true });
    return;
  }

  // Mark As Read API Route
  if (pathname === "/mark-read") {
    const link = getQueryParam(req.query?.link) || url.searchParams.get("link");
    if (!link) {
      res.status(400).json({ error: "Missing link parameter" });
      return;
    }
    markAsRead(link);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.status(200).json({ success: true });
    return;
  }

  // Mark As Unread API Route
  if (pathname === "/mark-unread") {
    const link = getQueryParam(req.query?.link) || url.searchParams.get("link");
    if (!link) {
      res.status(400).json({ error: "Missing link parameter" });
      return;
    }
    markAsUnread(link);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.status(200).json({ success: true });
    return;
  }

  // Mark All As Read API Route
  if (pathname === "/mark-all-read") {
    const linksParam =
      getQueryParam(req.query?.links) || url.searchParams.get("links");
    if (!linksParam) {
      res.status(400).json({ error: "Missing links parameter" });
      return;
    }
    const links = linksParam.split(",");
    markAllAsRead(links);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.status(200).json({ success: true });
    return;
  }

  // Merkliste API routes: save a snapshot of an article, remove it, query its state
  if (pathname === "/save" || pathname === "/unsave") {
    res.setHeader("Cache-Control", "no-store");
    const link = getQueryParam(req.query?.link) || url.searchParams.get("link");
    if (!link) {
      res.status(400).json({ error: "Missing link parameter" });
      return;
    }
    if (pathname === "/unsave") {
      removeBookmark(link);
      res.status(200).json({ success: true, saved: false });
      return;
    }
    if (!addBookmark(link, parseJsonBody(req.body))) {
      res.status(404).json({ error: "Unknown article" });
      return;
    }
    res.status(200).json({ success: true, saved: true });
    return;
  }

  if (pathname === "/save-status") {
    res.setHeader("Cache-Control", "no-store");
    const link = getQueryParam(req.query?.link) || url.searchParams.get("link");
    if (!link) {
      res.status(400).json({ error: "Missing link parameter" });
      return;
    }
    res.status(200).json({ saved: isBookmarked(link) });
    return;
  }

  const feed = getQueryParam(req.query?.feed) || url.searchParams.get("feed");
  const format =
    getQueryParam(req.query?.format) || url.searchParams.get("format") || "rss";

  if (!feed) {
    res.status(400).json({
      error: "Missing feed parameter",
      supportedFeeds: [...FEEDS, "feed"],
    });
    return;
  }

  // The Merkliste spans all feeds and only exists as a page
  if (feed === "saved" && format === "html") {
    res.setHeader("Cache-Control", "private, no-cache");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(renderSavedFeed(getBookmarks(), collectFeedLinks()));
    return;
  }

  const isDirect = feed.endsWith("_direct");
  const baseFeed = isDirect ? feed.replace("_direct", "") : feed;

  if (baseFeed !== "feed" && !isSupportedFeed(baseFeed)) {
    res.status(404).json({
      error: `Unsupported feed "${feed}"`,
      supportedFeeds: [
        ...FEEDS,
        "feed",
        ...FEEDS.map((f) => `${f}_direct`),
        "feed_direct",
      ],
    });
    return;
  }

  if (format !== "rss" && format !== "html") {
    res.status(400).json({
      error: `Unsupported format "${format}"`,
      supportedFormats: ["rss", "html"],
    });
    return;
  }

  let news;
  try {
    news =
      baseFeed === "feed"
        ? await fetchAllFeeds()
        : await fetchFeedNews(baseFeed);
  } catch (error) {
    res.status(500).json({
      error: `Failed to load news for ${feed}: ${error instanceof Error ? error.message : String(error)}`,
    });
    return;
  }

  // 4. Safety net filtering of sponsored news (even if they were previously cached)
  const filteredNews = news.filter((item) => !isSponsored(item.title));

  if (filteredNews.length === 0) {
    res.status(404).json({
      error: `No posts found for ${feed}`,
    });
    return;
  }

  if (format === "html") {
    // The HTML view contains per-user read status, so it must not be served from a shared CDN cache
    res.setHeader("Cache-Control", "private, no-cache");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res
      .status(200)
      .send(
        renderHtmlFeed(
          baseFeed,
          filteredNews,
          50,
          collectFeedLinks(),
          getBookmarkedLinks(),
        ),
      );
    return;
  }

  res.setHeader(
    "Cache-Control",
    `public, s-maxage=${FOUR_HOURS_IN_SECONDS}, stale-while-revalidate=3600`,
  );
  res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
  res
    .status(200)
    .send(renderRssFeed(feed, filteredNews, getBaseUrl(req), isDirect));
}
