import type { Framework } from '../../src/shared/edit.ts';

/** The UI framework a project's dependencies name. */
export function frameworkOf(has: (name: string) => boolean): Framework {
  if (has('@angular/core')) return 'angular';
  if (has('svelte') || has('@sveltejs/kit')) return 'svelte';
  if (has('vue') || has('nuxt')) return 'vue';
  if (has('react') || has('next') || has('preact')) return 'react';
  return 'html';
}

const LABELS: Record<Framework, string> = {
  react: 'React',
  vue: 'Vue',
  angular: 'Angular',
  svelte: 'Svelte',
  html: 'Plain HTML',
  unknown: 'Unknown',
};

/** What was found, for the board title's tooltip. */
export function frameworkNote(framework: Framework): string {
  return framework === 'html' ? 'No UI framework in package.json.' : `${LABELS[framework]} from package.json.`;
}
