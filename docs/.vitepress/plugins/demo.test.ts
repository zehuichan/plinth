import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { createMarkdownRenderer, disposeMdItInstance, type MarkdownRenderer } from 'vitepress';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { demoPlugin } from './demo';

interface SfcBlock {
  tagOpen: string;
  content: string;
}

interface RenderEnv {
  path: string;
  includes: string[];
  sfcBlocks?: { scripts: SfcBlock[]; scriptSetup: SfcBlock | null };
}

const DEMO = '<template>\n  <button>{{ label }}</button>\n</template>\n';

let md: MarkdownRenderer;
const roots: string[] = [];

beforeAll(async () => {
  md = await createMarkdownRenderer(tmpdir(), { config: (instance) => instance.use(demoPlugin) });
});

afterAll(() => {
  disposeMdItInstance();
});

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function render(page: string, files: Record<string, string> = { 'demo/basic.vue': DEMO }) {
  const root = mkdtempSync(join(tmpdir(), 'docs-demo-'));
  roots.push(root);
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  const env: RenderEnv = { path: join(root, 'index.md'), includes: [] };
  const html = md.render(page, env);
  return { html, env, demo: (name: string) => join(root, 'demo', name) };
}

const importOf = (name: string, file: string) =>
  `import ${name} from ${JSON.stringify(file.split(sep).join('/'))};`;

describe('demoPlugin', () => {
  it('renders the preview, the highlighted source and an import for the demo', () => {
    const { html, env, demo } = render(
      '# Card\n\n<demo vue="./demo/basic.vue" title="基础" description="用 `type` 切换" />\n',
    );
    expect(html).toContain('<DemoBlock title="基础"><template #preview><DocDemo0 /></template>');
    expect(html).toContain('<div v-pre>用 <code>type</code> 切换</div>');
    expect(html).toMatch(/<div class="language-vue[^"]*">[\s\S]*<pre [^>]*v-pre/);
    expect(html).toContain('</template></DemoBlock>');
    expect(html).not.toContain('<demo');
    expect(env.includes).toEqual([demo('basic.vue')]);
    expect(env.sfcBlocks?.scriptSetup?.tagOpen).toBe('<script setup>');
    expect(env.sfcBlocks?.scriptSetup?.content).toContain(importOf('DocDemo0', demo('basic.vue')));
  });

  it('merges imports into a script setup that comes after the demo', () => {
    const { env, demo } = render(
      '<demo vue="./demo/basic.vue" />\n\n<script setup lang="ts">\nconst n = 1;\n</script>\n',
    );
    expect(env.sfcBlocks?.scripts).toHaveLength(1);
    expect(env.sfcBlocks?.scriptSetup?.content).toBe(
      `<script setup lang="ts">\n${importOf('DocDemo0', demo('basic.vue'))}\nconst n = 1;\n</script>`,
    );
  });

  it('gives a new script setup the same lang as the existing script', () => {
    const { env } = render(
      '<script lang="ts">\nexport const x = 1;\n</script>\n\n<demo vue="./demo/basic.vue" />\n',
    );
    expect(env.sfcBlocks?.scriptSetup?.tagOpen).toBe('<script setup lang="ts">');
  });

  it('expands demos on consecutive lines', () => {
    const { html, env, demo } = render(
      '<demo vue="./demo/a.vue" />\n<demo vue="./demo/b.vue" />\n',
      { 'demo/a.vue': DEMO, 'demo/b.vue': DEMO },
    );
    expect(html).toContain('<DocDemo0 />');
    expect(html).toContain('<DocDemo1 />');
    expect(env.includes).toEqual([demo('a.vue'), demo('b.vue')]);
  });

  it('ignores commented-out demos', () => {
    const { html, env } = render('<!-- <demo vue="./demo/missing.vue" /> -->\n');
    expect(html).not.toContain('DemoBlock');
    expect(env.sfcBlocks?.scriptSetup).toBeNull();
  });

  it('accepts a demo line right after a paragraph line', () => {
    const { html } = render('text\n<demo vue="./demo/basic.vue" />\n');
    expect(html).toContain('<p>text</p>');
    expect(html).toContain('<DocDemo0 />');
  });

  it.each([
    [
      'a missing demo file',
      '<demo vue="./demo/missing.vue" />\n',
      'demo file not found: ./demo/missing.vue',
    ],
    ['a missing vue attribute', '<demo title="x" />\n', 'missing the "vue" attribute'],
    [
      'a demo in the middle of a line',
      'text <demo vue="./demo/basic.vue" />\n',
      'on a line of its own',
    ],
    [
      'a demo closed on the same line',
      '<demo vue="./demo/basic.vue"></demo>\n',
      'on a line of its own',
    ],
    [
      'a demo closed on a later line',
      '<demo vue="./demo/basic.vue">\n</demo>\n',
      'on a line of its own',
    ],
  ])('throws on %s', (_, page, message) => {
    expect(() => render(page)).toThrow(message);
  });
});
