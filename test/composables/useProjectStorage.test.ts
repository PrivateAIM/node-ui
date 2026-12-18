import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { effectScope } from "vue";
import { useProjectStorage } from "~/composables/useProjectStorage";

const hubApi = vi.hoisted(() => vi.fn());

vi.mock("nuxt/app", () => ({ useNuxtApp: () => ({ $hubApi: hubApi }) }));

const metadata = (total_size: number) => ({ total_size, files_count: 1 });

function deferRequests() {
  const pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (reason: unknown) => void }
  >();
  hubApi.mockImplementation(
    (_url, { query }) =>
      new Promise((resolve, reject) =>
        pending.set(query.project_id, { resolve, reject }),
      ),
  );
  return pending;
}

describe("useProjectStorage", () => {
  beforeEach(() => {
    hubApi.mockReset();
  });

  test("requests nothing until asked to load", () => {
    const { loaded, storageFor } = useProjectStorage();

    expect(hubApi).not.toHaveBeenCalled();
    expect(loaded.value).toBe(false);
    expect(storageFor("a")).toBeUndefined();
  });

  test("fills in each project as it arrives on the first load", async () => {
    const pending = deferRequests();
    const { loaded, loadStorage, storageFor } = useProjectStorage();

    const done = loadStorage(["a", "b"]);
    expect(hubApi).toHaveBeenCalledWith("/local", {
      method: "GET",
      query: { project_id: "a" },
    });
    pending.get("b")!.resolve(metadata(2));
    await flushPromises();

    expect(storageFor("b")).toEqual(metadata(2));
    expect(storageFor("a")).toBeUndefined();
    expect(loaded.value).toBe(false);

    pending.get("a")!.resolve(metadata(1));
    await done;
    expect(loaded.value).toBe(true);
  });

  test("runs at most five requests at a time", async () => {
    const pending = deferRequests();
    const { loadStorage } = useProjectStorage();

    const done = loadStorage(["a", "b", "c", "d", "e", "f"]);
    expect(hubApi).toHaveBeenCalledTimes(5);

    pending.get("c")!.resolve(metadata(1));
    await flushPromises();
    expect(hubApi).toHaveBeenCalledTimes(6);

    pending.forEach(({ resolve }) => resolve(metadata(1)));
    await done;
  });

  test("marks only the failed project when the service is still up", async () => {
    hubApi.mockImplementation(async (_url, { query }) => {
      if (query.project_id === "a") throw { statusCode: 404 };
      return metadata(1);
    });
    const { loadStorage, storageFor } = useProjectStorage();

    await loadStorage(["a", "b", "c", "d", "e", "f"]);

    expect(storageFor("a")).toBeNull();
    expect(storageFor("f")).toEqual(metadata(1));
  });

  test("stops requesting once the service is down", async () => {
    hubApi.mockRejectedValue({ statusCode: 503 });
    const { loaded, loadStorage, storageFor } = useProjectStorage();

    const ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
    await loadStorage(ids);

    expect(hubApi).toHaveBeenCalledTimes(5);
    expect(ids.map(storageFor)).toEqual(ids.map(() => null));
    expect(loaded.value).toBe(true);
  });

  test("treats a missing project id as unavailable", () => {
    expect(useProjectStorage().storageFor(undefined)).toBeNull();
  });

  test("a newer load replaces one that is still running", async () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const stale = deferRequests();
    const { loaded, loadStorage, storageFor } = useProjectStorage();
    const first = loadStorage(ids);

    const current = deferRequests();
    const second = loadStorage(ids);
    expect(hubApi).toHaveBeenCalledTimes(10);

    stale.forEach(({ resolve }) => resolve(metadata(1)));
    await first;
    expect(hubApi).toHaveBeenCalledTimes(10);
    expect(storageFor("a")).toBeUndefined();
    expect(loaded.value).toBe(false);

    current.forEach(({ resolve }) => resolve(metadata(2)));
    await flushPromises();
    current.get("f")!.resolve(metadata(2));
    await second;
    expect(storageFor("a")).toEqual(metadata(2));
    expect(loaded.value).toBe(true);
  });

  test("stops requesting when its owner is disposed", async () => {
    const pending = deferRequests();
    const scope = effectScope();
    const { loadStorage } = scope.run(() => useProjectStorage())!;
    const done = loadStorage(["a", "b", "c", "d", "e", "f"]);

    scope.stop();
    pending.forEach(({ resolve }) => resolve(metadata(1)));
    await done;

    expect(hubApi).toHaveBeenCalledTimes(5);
  });

  test("keeps the previous values until a reload has finished", async () => {
    hubApi.mockResolvedValue(metadata(1));
    const { loaded, loadStorage, storageFor } = useProjectStorage();
    await loadStorage(["a", "b"]);

    const pending = deferRequests();
    const done = loadStorage(["a", "b"]);
    pending.get("a")!.resolve(metadata(9));
    await flushPromises();
    expect(storageFor("a")).toEqual(metadata(1));
    expect(loaded.value).toBe(true);

    pending.get("b")!.resolve(metadata(8));
    await done;
    expect(storageFor("a")).toEqual(metadata(9));
    expect(storageFor("b")).toEqual(metadata(8));
  });
});
