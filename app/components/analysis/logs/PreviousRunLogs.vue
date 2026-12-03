<script lang="ts" setup>
import { onMounted } from "vue";
import AnalysisLogCardContent from "~/components/analysis/logs/AnalysisLogCardContent.vue";
import { useLogChunks } from "~/composables/useLogChunks";

const props = defineProps<{
  analysisId: string;
  runNumber: number;
  showTimestamps?: boolean;
  showDebug?: boolean;
}>();

const logChunks = useLogChunks(props.analysisId, props.runNumber);

onMounted(() => logChunks.initialize());
</script>

<template>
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
</template>
