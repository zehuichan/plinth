import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';
import DemoBlock from './components/DemoBlock.vue';
import { installUi } from './ui';
import './styles/layout.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('DemoBlock', DemoBlock);
    installUi(app);
  },
} satisfies Theme;
