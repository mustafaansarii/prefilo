import { installAutoFill } from '../services/auto-fill';
import { installAutofillMessaging } from '../services/autofill-runtime';

/**
 * Always-on message listener plus a lightweight auto-fill trigger. Auto-fill
 * only starts on pages that look like job applications, only fills empty
 * fields, and never submits anything. The popup button and Alt + F still work
 * as a manual refill on any page.
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_idle',
  main() {
    installAutofillMessaging();
    installAutoFill();
  },
});
