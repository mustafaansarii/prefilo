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
  manifest: ({ browser }) => ({
    name: 'Job Application Assistant',
    description: 'Local-first AI job application autofill: CV parsing, smart form filling, and you always submit manually.',
    homepage_url: 'https://github.com/mustafaansari12/job_application_assistant',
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
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              // Must stay stable forever once published on AMO.
              id: 'job-application-assistant@mustafaansari12.github.io',
              strict_min_version: '128.0',
              // Nothing leaves the browser unless the user enables optional AI.
              data_collection_permissions: {
                required: ['none'],
                optional: ['personallyIdentifyingInfo', 'websiteContent'],
              },
            },
          },
        }
      : {
          // Enterprise policy (chrome.storage.managed) for Chrome, Edge and Opera.
          storage: { managed_schema: 'managed_schema.json' },
        }),
  }),
  zip: {
    // AMO requires reviewable source for bundled code.
    sourcesRoot: '..',
    excludeSources: ['**/node_modules/**', '**/.output/**', '**/.wxt/**', '**/.git/**'],
  },
});
