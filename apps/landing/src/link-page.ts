import { startAnalytics } from './analytics.ts';

// The api's device-link page names a device. Its content carries
// `ph-no-capture`, so its page view counts and nothing else of it.
startAnalytics();
