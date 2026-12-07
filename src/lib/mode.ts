/**
 * Which way the app runs:
 * - `single`: one family, configured by environment variables, behind the shared ACCESS_TOKEN (today's app).
 * - `household`: households, owners and devices kept in Postgres. Switched on by setting DATABASE_URL.
 */
export type AppMode = 'single' | 'household'

export function appMode(env: NodeJS.ProcessEnv = process.env): AppMode {
  return env.DATABASE_URL?.trim() ? 'household' : 'single'
}
