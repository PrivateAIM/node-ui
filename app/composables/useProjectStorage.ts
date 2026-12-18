import { onScopeDispose, ref } from "vue";
import { useNuxtApp } from "nuxt/app";
import type { ProjectMetadata } from "~/services/Api";
import type { HubFetch } from "~/utils/project-analysis-data";

const MAX_CONCURRENT_REQUESTS = 5;

// Loads local storage usage per project; an `undefined` entry is still pending, `null` means unavailable
export function useProjectStorage() {
  const hubApi = useNuxtApp().$hubApi as unknown as HubFetch;

  const storage = ref<Map<string, ProjectMetadata | null>>(new Map());
  const loaded = ref(false);
  let latestRun = 0;

  onScopeDispose(() => latestRun++, true);

  async function loadStorage(projectIds: string[]) {
    const run = ++latestRun;
    const isStale = () => run !== latestRun;

    // A reload is swapped in at the end so rows sorted by size do not jump around
    const target = loaded.value
      ? new Map<string, ProjectMetadata | null>()
      : storage.value;

    const queue = [...projectIds];
    let serviceDown = false;

    async function fetchMetadata(projectId: string) {
      if (serviceDown) return null;
      try {
        return (await hubApi("/local", {
          method: "GET",
          query: { project_id: projectId },
        })) as ProjectMetadata;
      } catch (error) {
        const { statusCode } = error as { statusCode?: number };
        if (statusCode && statusCode >= 500) serviceDown = true;
        return null;
      }
    }

    async function worker() {
      while (queue.length > 0 && !isStale()) {
        const projectId = queue.shift()!;
        const metadata = await fetchMetadata(projectId);
        if (!isStale()) target.set(projectId, metadata);
      }
    }

    await Promise.all(Array.from({ length: MAX_CONCURRENT_REQUESTS }, worker));
    if (isStale()) return;

    storage.value = target;
    loaded.value = true;
  }

  function storageFor(projectId: string | undefined | null) {
    return projectId ? storage.value.get(projectId) : null;
  }

  return { loaded, loadStorage, storageFor };
}
