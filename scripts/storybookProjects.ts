/** The two Storybook projects `testStorybook.ts` writes: one component with a stylesheet and four stories each. */

export interface StorybookProject {
  name: 'React' | 'Vue';
  /** Installed from the public registry, each at its newest. */
  packages: string[];
  /** The renderer, whose version is told. */
  renderer: string;
  files: Record<string, string>;
  /** The file the component's styles are in, and the component's and its stories' own. */
  styles: string;
  component: string;
  stories: string;
}

/** The styles the check changes: a rounder corner arrives by hot update, a taller top is what the edit asks for. */
export const BEFORE = { radius: 'border-radius: 6px;', padding: 'padding: 8px 16px;' };
export const AFTER = { radius: 'border-radius: 11px;', padding: 'padding: 14px 16px 8px;' };

const STYLE = `.btn { ${BEFORE.padding} border: 0; ${BEFORE.radius} background-color: #1d4ed8; color: #ffffff; }\n`;

const storiesFile = (from: string) => `import Button from '${from}';

export default { title: 'Forms/Button', component: Button };
export const Default = {};
export const Disabled = { args: { disabled: true } };
export const Throws = { args: { broken: true } };
export const Hidden = { tags: ['!dev'] };
`;

const config = (framework: string) => ({
  '.storybook/main.js': `export default {
  stories: ['../src/**/*.stories.js'],
  framework: '${framework}',
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
};
`,
  '.storybook/preview.js': "export default { parameters: { layout: 'padded' } };\n",
});

export const PROJECTS: StorybookProject[] = [
  {
    name: 'React',
    packages: ['storybook', '@storybook/react-vite', 'vite', 'react', 'react-dom'],
    renderer: 'react',
    styles: 'src/Button.css',
    component: 'src/Button.jsx',
    stories: 'src/Button.stories.js',
    files: {
      ...config('@storybook/react-vite'),
      'src/Button.css': STYLE,
      'src/Button.jsx': `import './Button.css';

export default function Button({ disabled, broken }) {
  if (broken) throw new Error('This story throws as it renders');
  return (
    <button type="button" className="btn" disabled={disabled}>
      Save
    </button>
  );
}
`,
      'src/Button.stories.js': storiesFile('./Button.jsx'),
    },
  },
  {
    name: 'Vue',
    packages: ['storybook', '@storybook/vue3-vite', 'vite', '@vitejs/plugin-vue', 'vue'],
    renderer: 'vue',
    styles: 'src/Button.vue',
    component: 'src/Button.vue',
    stories: 'src/Button.stories.js',
    files: {
      ...config('@storybook/vue3-vite'),
      'vite.config.js': "import vue from '@vitejs/plugin-vue';\n\nexport default { plugins: [vue()] };\n",
      'src/Button.vue': `<script setup>
const props = defineProps({ disabled: Boolean, broken: Boolean });
if (props.broken) throw new Error('This story throws as it renders');
</script>

<template>
  <button type="button" class="btn" :disabled="disabled">Save</button>
</template>

<style scoped>
${STYLE}</style>
`,
      'src/Button.stories.js': storiesFile('./Button.vue'),
    },
  },
];
