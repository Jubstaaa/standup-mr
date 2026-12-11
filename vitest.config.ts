import { defineConfig } from 'vitest/config'

// The remote server runs on Bun (bun:sqlite, Bun.serve), so the suite runs
// under the Bun runtime: `bun --bun vitest`.
const timezone = (name: string, file: string, tz: string) => ({
    extends: true,
    test: { env: { TZ: tz }, include: [file], name },
})

export default defineConfig({
    resolve: { tsconfigPaths: true },
    test: {
        projects: [
            // UTC unless TZ is set, as under `bun test`; the day-boundary
            // cases run below in fixed time zones.
            {
                extends: true,
                test: { env: { TZ: process.env.TZ ?? 'UTC' }, name: 'unit' },
            },
            timezone(
                'tz-istanbul',
                'src/dates/dates.tz.istanbul.cases.ts',
                'Europe/Istanbul'
            ),
            timezone(
                'tz-los-angeles',
                'src/dates/dates.tz.los-angeles.cases.ts',
                'America/Los_Angeles'
            ),
        ],
    },
})
