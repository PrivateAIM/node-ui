import { beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { ref } from "vue";
import { useAuth } from "@sidebase/nuxt-auth";
import { testServer } from "@/test/mockapi/setup";
import apiPlugin from "~/plugins/api";

vi.mock("#app/nuxt", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRuntimeConfig: () => ({
    public: { hubAdapterUrl: "https://fakenode.com/api", idpProvider: "hub" },
  }),
}));

interface FakeSession {
  accessToken?: string;
  expiresAt?: number;
  error?: string;
}

const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

function setup(cached: FakeSession | null, fetched: FakeSession | null = null) {
  const data = ref<FakeSession | null>(cached);
  const status = ref(cached ? "authenticated" : "unauthenticated");
  const getSession = vi.fn(async () => {
    data.value = fetched;
    status.value = fetched ? "authenticated" : "unauthenticated";
    return fetched;
  });
  const signIn = vi.fn();
  vi.mocked(useAuth).mockReturnValue({
    status,
    data,
    getSession,
    refresh: getSession,
    signIn,
    signOut: vi.fn(),
  } as never);

  const plugin = apiPlugin as unknown as () => {
    provide: { hubApi: typeof $fetch };
  };
  return { hubApi: plugin().provide.hubApi, getSession, signIn };
}

describe("hubApi session handling", () => {
  let authHeaders: (string | null)[];

  beforeEach(() => {
    authHeaders = [];
    testServer.use(
      http.get("*/session-test", ({ request }) => {
        authHeaders.push(request.headers.get("Authorization"));
        return HttpResponse.json({});
      }),
    );
  });

  it("reuses a valid cached session without fetching it", async () => {
    const { hubApi, getSession } = setup({
      accessToken: "cached",
      expiresAt: inSeconds(3600),
    });
    await Promise.all([hubApi("/session-test"), hubApi("/session-test")]);
    expect(getSession).not.toHaveBeenCalled();
    expect(authHeaders).toEqual(["Bearer cached", "Bearer cached"]);
  });

  it.each([
    ["about to expire", 60],
    ["already expired", -10],
  ])(
    "refreshes once for parallel requests when the token is %s",
    async (_, seconds) => {
      const { hubApi, getSession } = setup(
        { accessToken: "old", expiresAt: inSeconds(seconds) },
        { accessToken: "new", expiresAt: inSeconds(3600) },
      );
      await Promise.all([hubApi("/session-test"), hubApi("/session-test")]);
      expect(getSession).toHaveBeenCalledTimes(1);
      expect(authHeaders).toEqual(["Bearer new", "Bearer new"]);
    },
  );

  it.each([
    ["missing", null],
    ["in an error state", { error: "RefreshAccessTokenError" }],
  ])("fetches the session when the cached one is %s", async (_, cached) => {
    const { hubApi, getSession, signIn } = setup(cached, {
      accessToken: "new",
      expiresAt: inSeconds(3600),
    });
    await hubApi("/session-test");
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
    expect(authHeaders).toEqual(["Bearer new"]);
  });

  it("signs in again when the fetched session still has an error", async () => {
    const failed = { error: "RefreshAccessTokenError" };
    const { hubApi, signIn } = setup(failed, failed);
    await hubApi("/session-test");
    expect(signIn).toHaveBeenCalledWith("hub");
  });
});
