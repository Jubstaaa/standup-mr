import { defineConfig } from 'vitest/config'

const timezone = (name: string, file: string, tz: string) => ({
    extends: true,
    test: { env: { TZ: tz }, include: [file], name },
})

export default defineConfig({
    resolve: { tsconfigPaths: true },
    test: {
        projects: [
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
