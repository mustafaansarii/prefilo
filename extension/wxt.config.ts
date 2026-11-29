import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
    build: {
      // pdf.js ships a worker as a separate asset; keep it out of the bundle chunk-size warnings.
      chunkSizeWarningLimit: 1200,
    },
  }),
  manifest: {
    name: 'Job Application Assistant',
    description: 'Local-first profile, CV parsing and autofill preparation for job applications.',
    version: '0.1.0',
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
    action: {
      default_icon: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
      },
    },
    permissions: ['storage', 'activeTab', 'scripting', 'webNavigation'],
    // Required so the popup/shortcut can fill the current page only on demand.
    host_permissions: ['<all_urls>'],
    commands: {
      'fill-again': {
        suggested_key: {
          default: 'Alt+F',
          mac: 'Alt+F',
        },
        description: 'Fill this form now',
      },
    },
  },
});
