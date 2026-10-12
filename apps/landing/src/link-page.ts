import { startAnalytics, storedConsent } from './analytics.ts';

// The api's device-link page names a device. A visitor who allowed
// analytics on the site has its page view counted, and nothing else of it.
if (storedConsent() === 'allowed') void startAnalytics(true);
