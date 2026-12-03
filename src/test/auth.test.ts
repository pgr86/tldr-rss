import handler from "../../api/feed";
import {
  AUTH_COOKIE_MAX_AGE_SECONDS,
  AUTH_COOKIE_NAME,
  createAuthToken,
  sanitizeNextPath,
} from "../auth";

type MockResponse = {
  status: number;
  headers: Record<string, string>;
  body: unknown;
};

const invoke = async (options: {
  url: string;
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}): Promise<MockResponse> => {
  const result: MockResponse = {
    status: 200,
    headers: {},
    body: "",
  };
  const res = {
    status: (code: number) => {
      result.status = code;
      return res;
    },
    setHeader: (name: string, value: string) => {
      result.headers[name.toLowerCase()] = value;
    },
    send: (value: string) => {
      result.body = value;
    },
    json: (value: unknown) => {
      result.body = value;
    },
  };
  await handler(
    {
      headers: { host: "localhost:3000", ...options.headers },
      query: options.query,
      url: options.url,
      method: options.method || "GET",
      body: options.body,
    },
    res,
  );
  return result;
};

describe("cookie authentication", () => {
  const originalPassword = process.env.AUTH_PASSWORD;
  const originalSecret = process.env.AUTH_SECRET;

  afterEach(() => {
    if (originalPassword === undefined) {
      delete process.env.AUTH_PASSWORD;
    } else {
      process.env.AUTH_PASSWORD = originalPassword;
    }
    if (originalSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = originalSecret;
    }
  });

  it("rejects Basic auth and never sends WWW-Authenticate", async () => {
    const basicHeader = `Basic ${Buffer.from("user:Test@123").toString("base64")}`;
    const res = await invoke({
      url: "/push/config",
      headers: { authorization: basicHeader },
    });

    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toBeUndefined();
    expect(res.body).toEqual({ error: "Unauthorized" });
  });

  it("redirects unauthenticated HTML page requests to /login with next", async () => {
    const res = await invoke({
      url: "/tech.html",
      query: { feed: "tech", format: "html" },
    });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/login?next=%2Ftech.html");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["www-authenticate"]).toBeUndefined();
  });

  it("returns 401 JSON for X-Refresh background feed checks when unauthenticated", async () => {
    const res = await invoke({
      url: "/tech.html",
      query: { feed: "tech", format: "html" },
      headers: { "x-refresh": "1" },
    });

    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toBeUndefined();
  });

  it("renders the login page on GET /login", async () => {
    const res = await invoke({ url: "/login?next=%2Fai.html" });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(String(res.body)).toContain('action="/login"');
    expect(String(res.body)).toContain('value="/ai.html"');
  });

  it("sets a persistent HttpOnly cookie on valid POST /login and authenticates subsequent requests", async () => {
    const loginRes = await invoke({
      url: "/login",
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-forwarded-proto": "https",
      },
      body: "password=Test%40123&next=%2Fai.html",
    });

    expect(loginRes.status).toBe(303);
    expect(loginRes.headers.location).toBe("/ai.html");

    const setCookie = loginRes.headers["set-cookie"];
    expect(setCookie).toContain(`${AUTH_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain(`Max-Age=${AUTH_COOKIE_MAX_AGE_SECONDS}`);
    expect(setCookie).toContain("Expires=");
    expect(setCookie).toContain("Secure");
    expect(setCookie).not.toContain("Test@123");

    const cookiePair = setCookie.split(";")[0];
    const apiRes = await invoke({
      url: "/push/config",
      headers: { cookie: cookiePair },
    });
    expect(apiRes.status).toBe(200);

    // Already authenticated users visiting /login are redirected immediately
    const reloginRes = await invoke({
      url: "/login?next=%2Fsaved.html",
      headers: { cookie: cookiePair },
    });
    expect(reloginRes.status).toBe(302);
    expect(reloginRes.headers.location).toBe("/saved.html");
  });

  it("omits Secure flag on plain HTTP localhost requests", async () => {
    const loginRes = await invoke({
      url: "/login",
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=Test%40123",
    });

    expect(loginRes.status).toBe(303);
    expect(loginRes.headers["set-cookie"]).not.toContain("Secure");
  });

  it("returns 401 with error message on invalid password", async () => {
    const loginRes = await invoke({
      url: "/login",
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=wrong-password&next=%2Ftech.html",
    });

    expect(loginRes.status).toBe(401);
    expect(loginRes.headers["set-cookie"]).toBeUndefined();
    expect(String(loginRes.body)).toContain("Falsches Passwort");
  });

  it("clears the cookie on POST /logout", async () => {
    const res = await invoke({
      url: "/logout",
      method: "POST",
      headers: { "x-forwarded-proto": "https" },
    });

    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/login");
    expect(res.headers["set-cookie"]).toContain(`${AUTH_COOKIE_NAME}=;`);
    expect(res.headers["set-cookie"]).toContain("Max-Age=0");
    expect(res.headers["set-cookie"]).toContain("Secure");
  });

  it("respects AUTH_PASSWORD and invalidates tokens when it changes", async () => {
    process.env.AUTH_PASSWORD = "initial-secret-password";
    const oldToken = createAuthToken();

    const okRes = await invoke({
      url: "/push/config",
      headers: { cookie: `${AUTH_COOKIE_NAME}=${oldToken}` },
    });
    expect(okRes.status).toBe(200);

    process.env.AUTH_PASSWORD = "rotated-secret-password";
    const staleRes = await invoke({
      url: "/push/config",
      headers: { cookie: `${AUTH_COOKIE_NAME}=${oldToken}` },
    });
    expect(staleRes.status).toBe(401);
  });

  it("still accepts ?password= query parameter for RSS and API clients", async () => {
    process.env.AUTH_PASSWORD = "rss-password";
    const res = await invoke({
      url: "/push/config?password=rss-password",
    });
    expect(res.status).toBe(200);
  });

  it("sanitizes next paths against open redirects and loops", () => {
    expect(sanitizeNextPath("/ai.html")).toBe("/ai.html");
    expect(sanitizeNextPath("/reader?url=https%3A%2F%2Fexample.com")).toBe(
      "/reader?url=https%3A%2F%2Fexample.com",
    );
    expect(sanitizeNextPath("//evil.com/phish")).toBe("/tech.html");
    expect(sanitizeNextPath("https://evil.com")).toBe("/tech.html");
    expect(sanitizeNextPath("/login")).toBe("/tech.html");
    expect(sanitizeNextPath("/logout")).toBe("/tech.html");
    expect(sanitizeNextPath(undefined)).toBe("/tech.html");
  });
});
