import { ref } from "vue";
import { useNuxtApp } from "nuxt/app";
import type {
  AnalysisLogHistoryResponse,
  AnalysisLogsResponse,
  PodLog,
} from "~/services/Api";
import type { FlatLogLine } from "~/types/logs";
import { flattenLogs } from "~/utils/flatten-logs";

const CHUNK_SIZE = 300;

function oldestTimestampOf(a: PodLog[], b: PodLog[]): string | null {
  const candidates = [a[0]?.timestamp, b[0]?.timestamp].filter(
    Boolean,
  ) as string[];
  if (candidates.length === 0) return null;
  return candidates.reduce((min, t) => (t < min ? t : min));
}

/**
 * Loads the logs of one analysis run in chunks, newest first.
 * Without a run number the latest run is used.
 */
export function useLogChunks(analysisId: string, run?: number) {
  const nginxLines = ref<FlatLogLine[]>([]);
  const analysisLines = ref<FlatLogLine[]>([]);
  const oldestTimestamp = ref<string | null>(null);
  const hasOlder = ref(false);
  const isLoading = ref(false);
  const initialized = ref(false);
  const httpError = ref<number | null>(null);
  const runNumber = ref<number | null>(null);
  const runNumbers = ref<number[]>([]);

  function onFetchError(err: { statusCode?: number; status?: number }) {
    httpError.value = err?.statusCode ?? err?.status ?? null;
    return undefined;
  }

  async function fetchChunk(query: {
    end_date?: string;
  }): Promise<AnalysisLogsResponse | undefined> {
    if (run === undefined) {
      return useNuxtApp()
        .$hubApi<AnalysisLogsResponse>(`/logs/${analysisId}`, {
          method: "GET",
          query: { limit: CHUNK_SIZE, ...query },
        })
        .catch(onFetchError);
    }

    const history = await useNuxtApp()
      .$hubApi<AnalysisLogHistoryResponse>(`/history/${analysisId}`, {
        method: "GET",
        query: { limit: CHUNK_SIZE, run_number: run, ...query },
      })
      .catch(onFetchError);
    if (!history) return undefined;

    const runLogs = history.runs.find((r) => r.run_number === run);
    return {
      analysis_id: history.analysis_id,
      run_number: run,
      nginx_logs: runLogs?.nginx_logs ?? [],
      analysis_logs: runLogs?.analysis_logs ?? [],
    };
  }

  async function initialize(): Promise<void> {
    if (isLoading.value) return;
    httpError.value = null;
    isLoading.value = true;
    try {
      const result = await fetchChunk({ end_date: new Date().toISOString() });
      if (result) {
        nginxLines.value = flattenLogs(result.nginx_logs);
        analysisLines.value = flattenLogs(result.analysis_logs);
        oldestTimestamp.value = oldestTimestampOf(
          result.nginx_logs,
          result.analysis_logs,
        );
        hasOlder.value =
          result.nginx_logs.length === CHUNK_SIZE ||
          result.analysis_logs.length === CHUNK_SIZE;
        initialized.value = true;
        runNumber.value = result.run_number;
        runNumbers.value = result.run_numbers ?? [];
      }
    } finally {
      isLoading.value = false;
    }
  }

  async function loadOlderChunk(): Promise<void> {
    if (isLoading.value || !hasOlder.value || !oldestTimestamp.value) return;
    isLoading.value = true;
    try {
      const result = await fetchChunk({ end_date: oldestTimestamp.value });
      if (result) {
        const nginxBoundary = nginxLines.value[0]?.timestamp;
        const analysisBoundary = analysisLines.value[0]?.timestamp;
        const dedupedNginx = result.nginx_logs.filter(
          (l) => l.timestamp !== nginxBoundary,
        );
        const dedupedAnalysis = result.analysis_logs.filter(
          (l) => l.timestamp !== analysisBoundary,
        );
        hasOlder.value =
          result.nginx_logs.length === CHUNK_SIZE ||
          result.analysis_logs.length === CHUNK_SIZE;
        nginxLines.value = [...flattenLogs(dedupedNginx), ...nginxLines.value];
        analysisLines.value = [
          ...flattenLogs(dedupedAnalysis),
          ...analysisLines.value,
        ];
        oldestTimestamp.value = oldestTimestampOf(
          dedupedNginx,
          dedupedAnalysis,
        );
      }
    } finally {
      isLoading.value = false;
    }
  }

  function appendPolled(result: AnalysisLogsResponse): void {
    nginxLines.value = [...nginxLines.value, ...flattenLogs(result.nginx_logs)];
    analysisLines.value = [
      ...analysisLines.value,
      ...flattenLogs(result.analysis_logs),
    ];
  }

  function reset(): void {
    nginxLines.value = [];
    analysisLines.value = [];
    oldestTimestamp.value = null;
    hasOlder.value = false;
    isLoading.value = false;
    initialized.value = false;
    httpError.value = null;
    runNumber.value = null;
    runNumbers.value = [];
  }

  return {
    nginxLines,
    analysisLines,
    oldestTimestamp,
    hasOlder,
    isLoading,
    initialized,
    httpError,
    runNumber,
    runNumbers,
    initialize,
    loadOlderChunk,
    appendPolled,
    reset,
  };
}
