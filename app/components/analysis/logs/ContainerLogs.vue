<script lang="ts" setup>
import { useIntervalFn } from "@vueuse/core";
import PreviousRunLogs from "~/components/analysis/logs/PreviousRunLogs.vue";
import { useLogChunks } from "~/composables/useLogChunks";
import { useNuxtApp } from "nuxt/app";
import type { AnalysisLogsResponse, AnalysisNode } from "~/services/Api";
import { ProcessStatus } from "~/types/analysis";

const props = defineProps<{
  analysisId: string;
  analysisNodeId?: string;
}>();
const { analysisId, analysisNodeId } = props;
const analysis = ref<AnalysisNode | null>(null);

const logChunks = useLogChunks(analysisId);
const lastFetchedAt = ref<string | null>(null);
const showTimestamps = ref(false);
const showDebug = ref(false);

await logChunks.initialize();
if (logChunks.httpError.value === 403) {
  await navigateTo("/error/403");
} else {
  if (logChunks.initialized.value) {
    const allLines = [
      ...logChunks.nginxLines.value,
      ...logChunks.analysisLines.value,
    ];
    lastFetchedAt.value =
      allLines.length > 0
        ? allLines.reduce(
            (max, l) => (l.timestamp > max ? l.timestamp : max),
            allLines[0]!.timestamp,
          )
        : new Date().toISOString();
  }

  await fetchAnalysis();
}

const previousRuns = computed(() =>
  logChunks.runNumbers.value
    .filter((run) => run !== logChunks.runNumber.value)
    .sort((a, b) => b - a),
);

// Each run's logs are only requested once its panel has been opened
const openedRuns = ref(new Set<number>());

function onRunToggle(run: number, collapsed: boolean) {
  if (!collapsed) openedRuns.value.add(run);
}

async function fetchAnalysis() {
  if (!analysisNodeId) return;
  const result = (await useNuxtApp()
    .$hubApi(`/analysis-nodes/${analysisNodeId}`, {
      method: "GET",
      query: { include: "analysis" },
    })
    .catch(() => undefined)) as AnalysisNode | undefined;
  if (result) {
    analysis.value = result;
  }
}

const { pause, resume, isActive } = useIntervalFn(
  () => {
    refreshLogs();
  },
  5000,
  { immediate: analysis.value?.executionStatus === ProcessStatus.Executing },
);

async function refreshLogs() {
  if (!lastFetchedAt.value) return;
  const fetchTime = new Date().toISOString();
  const result = await useNuxtApp()
    .$hubApi<AnalysisLogsResponse>(`/logs/${analysisId}`, {
      method: "GET",
      query: { start_date: lastFetchedAt.value },
    })
    .catch(() => undefined);
  if (result) {
    logChunks.appendPolled(result);
    const allLogs = [...result.nginx_logs, ...result.analysis_logs];
    lastFetchedAt.value =
      allLogs.length > 0
        ? allLogs.reduce(
            (max, l) => (l.timestamp > max ? l.timestamp : max),
            allLogs[0]!.timestamp,
          )
        : fetchTime;
  }
}

function onRefreshToggle() {
  // eslint-disable-next-line @typescript-eslint/no-unused-expressions
  isActive.value ? pause() : resume();
}
</script>

<template>
  <Card class="content-card">
    <template #title>Analysis</template>
    <template #subtitle>
      <div class="table-header-row">
        <div class="analysis-subtitle">
          <span v-if="analysis?.analysis?.name" class="analysis-name">{{
            analysis.analysis.name
          }}</span>
          <span class="analysis-id">{{ analysisId }}</span>
        </div>
        <div class="log-header-controls">
          <ToggleButton
            v-model="showTimestamps"
            onLabel="Timestamps On"
            offLabel="Timestamps Off"
            onIcon="pi pi-clock"
            offIcon="pi pi-clock"
            class="log-timestamp-toggle"
          />
          <ToggleButton
            v-model="showDebug"
            onLabel="Debug On"
            offLabel="Debug Off"
            onIcon="pi pi-eye"
            offIcon="pi pi-eye-slash"
            class="log-debug-toggle"
          />
          <RefreshSwitch
            :disabled="analysis?.executionStatus !== ProcessStatus.Executing"
            :startEnabled="
              analysis?.executionStatus === ProcessStatus.Executing
            "
            @change="onRefreshToggle"
          />
        </div>
      </div>
    </template>
    <template #content>
      <div class="log-container current-logs-card">
        <AnalysisLogCardContent
          :nginxLines="logChunks.nginxLines.value"
          :analysisLines="logChunks.analysisLines.value"
          :showTimestamps="showTimestamps"
          :showDebug="showDebug"
          :nginxHasOlder="logChunks.hasOlder.value"
          :analysisHasOlder="logChunks.hasOlder.value"
          :nginxLoading="logChunks.isLoading.value"
          :analysisLoading="logChunks.isLoading.value"
          :onLoadOlderNginx="logChunks.loadOlderChunk"
          :onLoadOlderAnalysis="logChunks.loadOlderChunk"
        />
      </div>
      <div class="log-container previous-logs-collection-card">
        <Fieldset :toggleable="true" legend="All Previous Runs">
          <div v-if="previousRuns.length > 0" class="previous-logs-card">
            <Fieldset
              v-for="run in previousRuns"
              :key="run"
              :collapsed="true"
              :legend="`Run ${run}`"
              :toggleable="true"
              @update:collapsed="
                (collapsed: boolean) => onRunToggle(run, collapsed)
              "
            >
              <PreviousRunLogs
                v-if="openedRuns.has(run)"
                :analysisId="analysisId"
                :runNumber="run"
                :showTimestamps="showTimestamps"
                :showDebug="showDebug"
              />
            </Fieldset>
          </div>
          <div v-else class="previous-log-card-empty">
            <span>No previous logs found</span>
          </div>
        </Fieldset>
      </div>
    </template>
  </Card>
</template>

<style lang="scss">
.previous-logs-collection-card {
  margin-top: 2em;
}

.analysis-subtitle {
  display: flex;
  flex-direction: column;
  gap: 0.1em;
}

.analysis-name {
  font-weight: 600;
  font-size: 1em;
}

.analysis-id {
  font-size: 0.85em;
  opacity: 0.7;
}

.log-header-controls {
  display: flex;
  align-items: center;
  gap: 0.75em;
}

.log-timestamp-toggle,
.log-debug-toggle {
  font-size: 0.8em;
}
</style>
