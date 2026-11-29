import { defineConfig } from 'tsup'

export default defineConfig([
    {
        banner: { js: '#!/usr/bin/env node' },
        clean: true,
        dts: true,
        entry: {
            cli: 'src/cli/cli.ts',
            index: 'src/index.ts',
        },
        format: ['esm'],
        target: 'node22',
    },
    {
        banner: { js: '#!/usr/bin/env node' },
        clean: false,
        dts: false,
        entry: {
            'mcp/server': 'src/mcp/server.ts',
        },
        format: ['esm'],
        target: 'node22',
    },
])
