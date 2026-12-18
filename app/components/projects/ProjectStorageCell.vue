<script lang="ts" setup>
import type { ProjectMetadata } from "~/services/Api";
import { formatBytes } from "~/utils/format-bytes";

defineProps<{
  storage: ProjectMetadata | null | undefined;
}>();
</script>

<template>
  <div v-if="storage" class="project-storage">
    <span>{{ formatBytes(storage.total_size) }}</span>
    <small>
      {{ storage.files_count }}
      {{ storage.files_count === 1 ? "file" : "files" }}
    </small>
  </div>
  <span
    v-else-if="storage === null"
    v-tooltip.top="'Local storage usage could not be loaded'"
    aria-label="Local storage usage could not be loaded"
    class="help-text"
    role="img"
    >–</span
  >
  <div v-else class="project-storage project-storage-loading">
    <Skeleton height="1rem" width="4rem" />
    <Skeleton height="0.75rem" width="3rem" />
  </div>
</template>

<style scoped>
.project-storage {
  display: flex;
  flex-direction: column;
  align-items: center;
  white-space: nowrap;
}

.project-storage-loading {
  gap: 0.375rem;
}
</style>
