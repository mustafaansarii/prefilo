import { installAutofillMessaging } from '../services/autofill-runtime';

/** Fallback injection used when the always-on content script is not present yet. */
export default defineUnlistedScript(() => {
  installAutofillMessaging();
});
