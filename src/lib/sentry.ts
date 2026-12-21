import * as Sentry from '@sentry/react-native'

Sentry.init({
  dsn: 'https://b14c5d63a857cc5317b9907bc04c486b@o4504613202362368.ingest.us.sentry.io/4512637512581120',
  // Full tracing in development so traces are easy to see while testing; a low sample rate in production to stay on the free tier.
  tracesSampleRate: __DEV__ ? 1.0 : 0.1,
  integrations: [Sentry.expoRouterIntegration()],
})
