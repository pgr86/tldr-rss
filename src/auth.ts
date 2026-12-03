import { createHash, createHmac, timingSafeEqual } from "crypto";

import { BACKGROUND_COLOR, THEME_COLOR } from "./pwa";

export const AUTH_COOKIE_NAME = "tldr_auth";
export const AUTH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year
const DEFAULT_PASSWORD = "Test@123";
const DEFAULT_NEXT_PATH = "/tech.html";

export const getAuthPassword = (): string =>
  process.env.AUTH_PASSWORD || DEFAULT_PASSWORD;

const sha256 = (value: string): Buffer =>
  createHash("sha256").update(value, "utf8").digest();

export const isPasswordValid = (candidate: string | undefined): boolean => {
  if (typeof candidate !== "string" || candidate.length === 0) {
    return false;
  }
  return timingSafeEqual(sha256(candidate), sha256(getAuthPassword()));
};

export const createAuthToken = (): string => {
  const password = getAuthPassword();
  const secret = process.env.AUTH_SECRET || password;
  return createHmac("sha256", secret)
    .update(`tldr-rss:auth:v1:${password}`, "utf8")
    .digest("base64url");
};

export const parseCookies = (
  cookieHeader: string | string[] | undefined,
): Record<string, string> => {
  const raw = Array.isArray(cookieHeader)
    ? cookieHeader.join("; ")
    : cookieHeader;
  if (!raw) return {};

  const cookies: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex === -1) continue;
    const name = part.slice(0, separatorIndex).trim();
    const value = part.slice(separatorIndex + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
};

export const isValidAuthCookie = (
  cookieHeader: string | string[] | undefined,
): boolean => {
  const token = parseCookies(cookieHeader)[AUTH_COOKIE_NAME];
  if (!token) return false;
  return timingSafeEqual(sha256(token), sha256(createAuthToken()));
};

export const buildAuthCookieHeader = (isSecure: boolean): string => {
  const expires = new Date(
    Date.now() + AUTH_COOKIE_MAX_AGE_SECONDS * 1000,
  ).toUTCString();
  const parts = [
    `${AUTH_COOKIE_NAME}=${createAuthToken()}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${AUTH_COOKIE_MAX_AGE_SECONDS}`,
    `Expires=${expires}`,
  ];
  if (isSecure) {
    parts.push("Secure");
  }
  return parts.join("; ");
};

export const buildClearAuthCookieHeader = (isSecure: boolean): string => {
  const parts = [
    `${AUTH_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (isSecure) {
    parts.push("Secure");
  }
  return parts.join("; ");
};

export const sanitizeNextPath = (raw: string | undefined): string => {
  if (!raw || typeof raw !== "string") return DEFAULT_NEXT_PATH;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return DEFAULT_NEXT_PATH;
  }
  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") return DEFAULT_NEXT_PATH;
    if (parsed.pathname === "/login" || parsed.pathname === "/logout") {
      return DEFAULT_NEXT_PATH;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return DEFAULT_NEXT_PATH;
  }
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const renderLoginHtml = (options?: {
  next?: string;
  error?: string;
}): string => {
  const nextPath = sanitizeNextPath(options?.next);
  const errorMessage = options?.error ? escapeHtml(options.error) : "";

  return `<!DOCTYPE html>
<html lang="de">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="theme-color" content="${THEME_COLOR}">
    <meta name="color-scheme" content="dark">
    <meta name="robots" content="noindex, nofollow, noarchive, nosnippet">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="TLDR">
    <link rel="manifest" href="/manifest.webmanifest">
    <link rel="icon" type="image/png" href="/favicon.png">
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
    <title>Anmelden · TLDR Reader</title>
    <script>
        if (window.self !== window.top) {
            try {
                window.top.location.replace(window.location.href);
            } catch (e) {}
        }
    </script>
    <style>
        :root {
            --bg-color: ${BACKGROUND_COLOR};
            --card-bg: #111827;
            --input-bg: #0b1220;
            --text-primary: #f3f4f6;
            --text-secondary: #9ca3af;
            --accent-color: #38bdf8;
            --accent-hover: #7dd3fc;
            --border-color: rgba(255, 255, 255, 0.08);
            --error-bg: rgba(239, 68, 68, 0.14);
            --error-border: rgba(239, 68, 68, 0.35);
            --error-text: #fca5a5;
            --font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        html, body {
            height: 100%;
            background-color: var(--bg-color);
            color: var(--text-primary);
            font-family: var(--font-family);
            -webkit-font-smoothing: antialiased;
        }

        body {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100dvh;
            padding: calc(20px + env(safe-area-inset-top, 0px)) 20px calc(20px + env(safe-area-inset-bottom, 0px));
            background:
                radial-gradient(circle at 50% 0%, rgba(56, 189, 248, 0.14), transparent 55%),
                var(--bg-color);
        }

        .login-card {
            width: 100%;
            max-width: 380px;
            background: var(--card-bg);
            border: 1px solid var(--border-color);
            border-radius: 18px;
            padding: 32px 26px 28px;
            box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
        }

        .brand {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 14px;
            margin-bottom: 24px;
            text-align: center;
        }

        .brand-orb {
            position: relative;
            width: 56px;
            height: 56px;
        }

        .brand-orb::before {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(56, 189, 248, 0.5) 0%, rgba(56, 189, 248, 0.14) 45%, rgba(56, 189, 248, 0) 72%);
        }

        .brand-orb::after {
            content: "";
            position: absolute;
            inset: 16px;
            border-radius: 50%;
            background: radial-gradient(circle at 42% 38%, #e0f7ff 0%, #7dd3fc 35%, #38bdf8 70%, #0ea5e9 100%);
            box-shadow: 0 0 16px rgba(56, 189, 248, 0.8), 0 0 32px rgba(56, 189, 248, 0.35);
        }

        h1 {
            font-size: 1.35rem;
            font-weight: 700;
            letter-spacing: -0.02em;
        }

        .subtitle {
            font-size: 0.9rem;
            color: var(--text-secondary);
        }

        .error-banner {
            margin-bottom: 16px;
            padding: 10px 12px;
            border-radius: 10px;
            background: var(--error-bg);
            border: 1px solid var(--error-border);
            color: var(--error-text);
            font-size: 0.88rem;
            text-align: center;
        }

        form {
            display: flex;
            flex-direction: column;
            gap: 14px;
        }

        label {
            display: block;
            font-size: 0.82rem;
            font-weight: 500;
            color: var(--text-secondary);
            margin-bottom: 6px;
        }

        input[type="password"] {
            width: 100%;
            padding: 12px 14px;
            border-radius: 10px;
            border: 1px solid var(--border-color);
            background: var(--input-bg);
            color: var(--text-primary);
            font-size: 1rem;
            font-family: inherit;
            outline: none;
            transition: border-color 0.18s ease, box-shadow 0.18s ease;
        }

        input[type="password"]:focus {
            border-color: var(--accent-color);
            box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
        }

        button[type="submit"] {
            width: 100%;
            padding: 12px 16px;
            border: none;
            border-radius: 10px;
            background: var(--accent-color);
            color: #082f49;
            font-size: 0.96rem;
            font-weight: 600;
            font-family: inherit;
            cursor: pointer;
            transition: background-color 0.18s ease, transform 0.1s ease;
        }

        button[type="submit"]:hover {
            background: var(--accent-hover);
        }

        button[type="submit"]:active {
            transform: scale(0.99);
        }

        .hint {
            margin-top: 16px;
            font-size: 0.78rem;
            color: var(--text-secondary);
            text-align: center;
        }
    </style>
</head>
<body>
    <main class="login-card">
        <div class="brand">
            <div class="brand-orb" aria-hidden="true"></div>
            <div>
                <h1>TLDR Reader</h1>
                <p class="subtitle">Bitte Passwort eingeben</p>
            </div>
        </div>
        ${errorMessage ? `<div class="error-banner" role="alert">${errorMessage}</div>` : ""}
        <form method="POST" action="/login">
            <input type="hidden" name="next" value="${escapeHtml(nextPath)}">
            <div>
                <label for="password">Passwort</label>
                <input
                    id="password"
                    name="password"
                    type="password"
                    autocomplete="current-password"
                    required
                    autofocus
                    placeholder="Passwort eingeben"
                >
            </div>
            <button type="submit">Anmelden</button>
        </form>
        <p class="hint">Die Anmeldung bleibt dauerhaft im Cookie gespeichert.</p>
    </main>
</body>
</html>`;
};
