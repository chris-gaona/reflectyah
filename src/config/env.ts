export type AppEnv = 'development' | 'preview' | 'production'

const APP_ENVS: readonly AppEnv[] = ['development', 'preview', 'production']

export function resolveAppEnv(value: string | undefined): AppEnv {
  // Local runs without EAS may not set this, so default to development.
  if (value === undefined || value === '') {
    return 'development'
  }

  if (APP_ENVS.includes(value as AppEnv)) {
    return value as AppEnv
  }

  throw new Error(
    `EXPO_PUBLIC_APP_ENV must be one of ${APP_ENVS.join(', ')}, got "${value}"`,
  )
}

// Expo inlines process.env.EXPO_PUBLIC_* at bundle time. Keep dot notation.
export const APP_ENV: AppEnv = resolveAppEnv(process.env.EXPO_PUBLIC_APP_ENV)

export const IS_PRODUCTION = APP_ENV === 'production'
