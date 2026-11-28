import type { IConfiguration } from 'dependency-cruiser'

type BuiltInModules = NonNullable<
    NonNullable<IConfiguration['options']>['builtInModules']
>

const TEST_ONLY = '[.](?:test|fixtures|cases)[.]ts$'

const config: IConfiguration = {
    extends: './node_modules/@jubstaa/config/dist/dependency-cruiser.js',
    forbidden: [
        {
            from: { orphan: true, pathNot: ['[.]d[.]ts$'] },
            name: 'no-orphans',
            severity: 'error',
            to: {},
        },

        {
            comment:
                'src/ and mcp/ ship to npm and must not pull in the remote server.',

            from: { path: '^(src|mcp)/', pathNot: TEST_ONLY },
            name: 'package-not-to-server',
            severity: 'error',
            to: { path: '^remote/' },
        },
        {
            comment:
                'src/ is the core library; the MCP surface builds on it, not the reverse.',

            from: { path: '^src/', pathNot: '^src/cli/cli[.]ts$' },
            name: 'core-not-to-mcp',
            severity: 'error',
            to: { path: '^mcp/' },
        },

        {
            comment:
                'src/ and mcp/ run on Node (engines.node); Bun-only modules break npm users.',
            from: { path: '^(src|mcp)/', pathNot: TEST_ONLY },
            name: 'no-bun-runtime-in-package',
            severity: 'error',
            to: { path: '^(bun|bun:[a-z]+)$' },
        },
        {
            from: { path: '^(src|mcp|remote/src)/', pathNot: TEST_ONLY },
            name: 'not-to-dev-dep',
            severity: 'error',
            to: {
                dependencyTypes: ['npm-dev'],
                dependencyTypesNot: ['type-only'],
                pathNot: ['node_modules/@types/'],
            },
        },
        {
            from: { pathNot: TEST_ONLY },
            name: 'not-to-test',
            severity: 'error',
            to: { path: TEST_ONLY },
        },
    ],
    options: {
        builtInModules: {
            add: ['bun', 'bun:sqlite', 'bun:test'],
        } as BuiltInModules,

        combinedDependencies: true,
        enhancedResolveOptions: {
            conditionNames: ['import', 'require', 'node', 'default', 'types'],
            exportsFields: ['exports'],
            extensions: ['.ts'],
            mainFields: ['module', 'main', 'types', 'typings'],
        },
        skipAnalysisNotInRules: true,
    },
}

export default config
