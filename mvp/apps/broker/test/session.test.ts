import { describe, expect, it } from "vitest";
import { extractSessionToken, parseCookies, resolveSession } from "../src/auth/session.js";
import { MemoryStore } from "../src/store/index.js";

const COOKIE_NAME = "better-auth.session_token";

describe("parseCookies", () => {
  it("reads one cookie out of a crowded header", () => {
    const jar = parseCookies(`theme=dark; ${COOKIE_NAME}=abc.def; other=1`);
    expect(jar.get(COOKIE_NAME)).toBe("abc.def");
  });

  it("percent-decodes values and tolerates a missing header", () => {
    expect(parseCookies("a=hello%20world").get("a")).toBe("hello world");
    expect(parseCookies(undefined).size).toBe(0);
    expect(parseCookies("junk").size).toBe(0);
  });
});

describe("extractSessionToken", () => {
  it("takes the token half of Better Auth's signed cookie", () => {
    expect(extractSessionToken("tokenpart.signaturepart")).toBe("tokenpart");
    expect(extractSessionToken("unsigned")).toBe("unsigned");
    expect(extractSessionToken(".onlysignature")).toBeNull();
    expect(extractSessionToken(undefined)).toBeNull();
  });
});

describe("resolveSession", () => {
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);

  function storeWith(token: string, expiresAt: Date) {
    const store = new MemoryStore();
    store.seedSession(token, { userId: "user-1", expiresAt });
    return store;
  }

  it("resolves a live session to its user", async () => {
    const store = storeWith("sess-1", future);
    const session = await resolveSession(store, `${COOKIE_NAME}=sess-1.sig`, COOKIE_NAME);
    expect(session?.userId).toBe("user-1");
  });

  it("rejects missing, unknown and expired sessions alike", async () => {
    const store = storeWith("sess-1", future);

    expect(await resolveSession(store, undefined, COOKIE_NAME)).toBeNull();
    expect(await resolveSession(store, "theme=dark", COOKIE_NAME)).toBeNull();
    expect(await resolveSession(store, `${COOKIE_NAME}=nope.sig`, COOKIE_NAME)).toBeNull();

    const expired = storeWith("sess-2", past);
    expect(await resolveSession(expired, `${COOKIE_NAME}=sess-2.sig`, COOKIE_NAME)).toBeNull();
  });
});
