import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import type { MarkdownRenderer } from 'vitepress';

type CoreState = Parameters<Parameters<MarkdownRenderer['core']['ruler']['push']>[1]>[0];
type Token = CoreState['tokens'][number];

interface DemoEnv {
  path?: string;
  realPath?: string;
  includes?: string[];
}

// Keep the tag syntax in sync with `injectDemoSources` in internal/build/src/ai/pages.ts,
// which inlines the same tags into the generated AI docs.
const DEMO_OPEN_RE = /<demo[\s/>]/;
const DEMO_TAG_RE = /<demo(\s[^>]*?)?\/>/g;
const COMMENT_RE = /<!--[\s\S]*?-->/g;
const SCRIPT_RE = /^\s*<script\b/;
const SCRIPT_SETUP_RE = /^\s*<script\b[^>]*\bsetup\b[^>]*>/;
const SCRIPT_LANG_RE = /^\s*<script\b[^>]*\blang=["']([\w-]+)["']/;
const PLACEMENT = '<demo> must be a self-closing tag on a line of its own';

function getAttr(attrs: string, name: string): string | undefined {
  const match = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]+)"|'([^']+)')`));
  return match?.[1] ?? match?.[2];
}

function demoError(env: DemoEnv, message: string): Error {
  return new Error(`${env.realPath ?? env.path}: ${message}`);
}

function resolveDemo(env: DemoEnv, attrs: string): string {
  const page = env.realPath ?? env.path;
  if (!page) throw new Error('<demo> needs env.path to resolve its "vue" file');
  const src = getAttr(attrs, 'vue');
  if (!src) throw demoError(env, '<demo> is missing the "vue" attribute');
  const file = resolve(dirname(page), src);
  if (!existsSync(file)) throw demoError(env, `demo file not found: ${src}`);
  return file;
}

function createToken(state: CoreState, type: string, tag: string, map: Token['map']): Token {
  const token = new state.Token(type, tag, 0);
  token.block = true;
  token.map = map;
  return token;
}

function renderOpen(md: MarkdownRenderer, env: DemoEnv, attrs: string, name: string): string {
  const title = getAttr(attrs, 'title');
  const description = getAttr(attrs, 'description');
  const titleAttr = title ? ` title="${md.utils.escapeHtml(title)}"` : '';
  const descriptionSlot = description
    ? `<template #description><div v-pre>${md.renderInline(description, env)}</div></template>`
    : '';
  return `<DemoBlock${titleAttr}><template #preview><${name} /></template>${descriptionSlot}<template #code>\n`;
}

function expandDemos(
  md: MarkdownRenderer,
  state: CoreState,
  html: Token,
  imports: string[],
): Token[] | undefined {
  const content = html.content.replace(COMMENT_RE, '');
  if (!DEMO_OPEN_RE.test(content)) return undefined;

  const env = state.env as DemoEnv;
  const tags = [...content.matchAll(DEMO_TAG_RE)];
  if (!tags.length || content.replace(DEMO_TAG_RE, '').trim()) {
    throw demoError(env, `${PLACEMENT}: ${content.trim()}`);
  }

  const out: Token[] = [];
  for (const [, attrs = ''] of tags) {
    const file = resolveDemo(env, attrs);
    const name = `DocDemo${imports.length}`;
    env.includes?.push(file);
    imports.push(`import ${name} from ${JSON.stringify(file.split(sep).join('/'))};`);

    const open = createToken(state, 'html_block', '', html.map);
    open.content = renderOpen(md, env, attrs, name);
    const code = createToken(state, 'fence', 'code', html.map);
    code.info = 'vue';
    code.markup = '```';
    code.content = `${readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trimEnd()}\n`;
    const close = createToken(state, 'html_block', '', html.map);
    close.content = '</template></DemoBlock>\n';
    out.push(open, code, close);
  }
  return out;
}

function assertNoInlineDemo(state: CoreState, token: Token): void {
  const inline = token.children?.find(
    (child) =>
      child.type === 'html_inline' &&
      !child.content.startsWith('<!--') &&
      DEMO_OPEN_RE.test(child.content),
  );
  if (inline) throw demoError(state.env as DemoEnv, `${PLACEMENT}: ${inline.content}`);
}

function injectImports(state: CoreState, imports: string[]): void {
  const code = imports.join('\n');
  const scripts = state.tokens.filter(
    (token) => token.type === 'html_block' && SCRIPT_RE.test(token.content),
  );
  const setup = scripts.find((token) => SCRIPT_SETUP_RE.test(token.content));
  if (setup) {
    setup.content = setup.content.replace(SCRIPT_SETUP_RE, (open) => `${open}\n${code}`);
    return;
  }

  // Vue requires `<script>` and `<script setup>` in one SFC to share the same `lang`.
  const lang = scripts.map((token) => SCRIPT_LANG_RE.exec(token.content)?.[1]).find(Boolean);
  const script = createToken(state, 'html_block', '', null);
  script.content = `<script setup${lang ? ` lang="${lang}"` : ''}>\n${code}\n</script>\n`;
  state.tokens.push(script);
}

/**
 * Renders `<demo vue="./demo/basic.vue" title="..." description="..." />` as a live preview
 * plus its highlighted source. The tag must be self-closing and sit on a line of its own.
 */
export function demoPlugin(md: MarkdownRenderer): void {
  md.core.ruler.push('demo', (state) => {
    if (state.inlineMode) return;

    const imports: string[] = [];
    const tokens: Token[] = [];
    for (const token of state.tokens) {
      if (token.type === 'inline') assertNoInlineDemo(state, token);
      // VitePress emits a line that starts with a self-closing component tag as a top-level
      // `html_inline` token rather than an `html_block`.
      const expanded =
        (token.type === 'html_block' || token.type === 'html_inline') &&
        expandDemos(md, state, token, imports);
      if (expanded) tokens.push(...expanded);
      else tokens.push(token);
    }
    if (!imports.length) return;

    state.tokens = tokens;
    injectImports(state, imports);
  });
}
