import * as Sentry from '@sentry/react-native'

Sentry.init({
  // Development builds send nothing, so local testing doesn't fill the dashboard with noise.
  enabled: !__DEV__,
  dsn: 'https://b14c5d63a857cc5317b9907bc04c486b@o4504613202362368.ingest.us.sentry.io/4512637512581120',
  // A low sample rate in production to stay on the free tier. Sentry is disabled in development, so this only applies to release builds.
  tracesSampleRate: 0.1,
  integrations: [Sentry.expoRouterIntegration()],
})
