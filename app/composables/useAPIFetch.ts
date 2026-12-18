import type {
  AnalysisNode,
  ListServices,
  Project,
  ServiceHealthHistory,
} from "~/services/Api";

import {
  useAsyncData,
  useFetch,
  type UseFetchOptions,
  useNuxtApp,
} from "nuxt/app";
import {
  fetchAllProjectNodes,
  type HubFetch,
} from "~/utils/project-analysis-data";

export function useAPIFetch<T>(
  request: string | (() => string),
  options: UseFetchOptions<T> = {},
) {
  return useFetch(request, {
    ...options,
    $fetch: useNuxtApp().$hubApi as typeof $fetch,
  });
}

// Health endpoints
export function getServiceHealthHistory(
  query: {
    start_date?: string;
    end_date?: string;
    service?: string[];
    include_checks?: boolean;
    limit?: number;
    resolution?: number;
  } = {},
  opts?,
) {
  return useNuxtApp().$hubApi<ServiceHealthHistory>(
    "/health/services/history",
    {
      ...opts,
      method: "GET",
      query,
    },
  );
}

// Hub endpoints
export function getProjectNodes() {
  const hubApi = useNuxtApp().$hubApi as unknown as HubFetch;
  return useAsyncData("project-nodes", () => fetchAllProjectNodes(hubApi));
}

export function getProjects(opts?) {
  return useAPIFetch<Project[]>("/projects", {
    ...opts,
    method: "GET",
    query: {
      sort: "-updatedAt",
    },
  });
}

export function getAnalysisNodes(opts?) {
  return useAPIFetch<AnalysisNode[] | undefined>(
    "/analysis-nodes?include=analysis",
    {
      ...opts,
      method: "GET",
      query: {
        sort: "-updatedAt",
      },
    },
  );
}

// Kong endpoints
export function getDataStores(includeProject: boolean, opts?) {
  return useAPIFetch<ListServices>("/kong/datastore", {
    ...opts,
    method: "GET",
    query: {
      detailed: includeProject,
    },
  });
}

export function deleteDataStore(
  dataStoreIdOrName: string,
  cascade: boolean = false,
  opts?,
) {
  return useNuxtApp().$hubApi(`/kong/datastore/${dataStoreIdOrName}`, {
    ...opts,
    method: "DELETE",
    query: {
      cascade,
    },
  });
}
