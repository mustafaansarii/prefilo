import { installAutofillMessaging } from '../services/autofill-runtime';

/**
 * Always-on message listener. It no longer fills on page load: filling happens
 * only when the user presses the popup button or the keyboard shortcut. It
 * never submits anything.
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_idle',
  main() {
    installAutofillMessaging();
  },
});
