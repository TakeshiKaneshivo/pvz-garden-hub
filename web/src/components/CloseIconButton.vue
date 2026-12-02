<template>
  <button
    type="button"
    class="pvz-btn-slate sm pvz-close-btn"
    :aria-label="label"
    :title="label"
    @click="$emit('click', $event)"
  >
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  </button>
</template>

<script setup lang="ts">
defineProps<{
  label: string;
}>();

defineEmits<{
  click: [event: MouseEvent];
}>();
</script>
