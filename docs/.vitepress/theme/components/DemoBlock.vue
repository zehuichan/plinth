<script setup lang="ts">
import { ref } from 'vue';

defineProps<{
  title?: string;
}>();

const expanded = ref(false);
</script>

<template>
  <div class="demo-block">
    <div class="demo-block__preview">
      <slot name="preview" />
    </div>
    <div v-if="title || $slots.description" class="demo-block__meta">
      <p v-if="title" class="demo-block__title">{{ title }}</p>
      <div v-if="$slots.description" class="demo-block__description">
        <slot name="description" />
      </div>
    </div>
    <div class="demo-block__actions">
      <button
        type="button"
        class="demo-block__toggle"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? '隐藏代码' : '显示代码' }}
      </button>
    </div>
    <div v-show="expanded" class="demo-block__code">
      <slot name="code" />
    </div>
  </div>
</template>

<style scoped>
.demo-block {
  margin: 16px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
}

.demo-block__preview {
  padding: 24px;
}

.demo-block__meta {
  padding: 12px 24px;
  border-top: 1px solid var(--vp-c-divider);
}

.demo-block__title {
  margin: 0;
  font-weight: 600;
  line-height: 24px;
}

.demo-block__description {
  font-size: 14px;
  line-height: 22px;
  color: var(--vp-c-text-2);
}

.demo-block__actions {
  display: flex;
  justify-content: flex-end;
  padding: 4px 12px;
  border-top: 1px dashed var(--vp-c-divider);
}

.demo-block__toggle {
  padding: 4px 8px;
  font-size: 13px;
  color: var(--vp-c-text-2);
  transition: color 0.25s;
}

.demo-block__toggle:hover {
  color: var(--vp-c-brand-1);
}

.demo-block__code :deep(div[class*='language-']) {
  margin: 0;
  border-radius: 0 0 7px 7px;
}
</style>
