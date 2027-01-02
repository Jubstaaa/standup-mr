import type { IConfiguration } from 'dependency-cruiser'

type BuiltInModules = NonNullable<
    NonNullable<IConfiguration['options']>['builtInModules']
>

const TEST_ONLY = '[.](?:test|fixtures|cases)[.]ts$'

const config: IConfiguration = {
    extends: '@jubstaa/config/dependency-cruiser',
    forbidden: [
        {
            from: { orphan: true, pathNot: ['[.]d[.]ts$'] },
            name: 'no-orphans',
            severity: 'error',
            to: {},
        },

        {
            comment:
                'src/ is the core library; the stdio MCP server in src/mcp/ builds on it, not the reverse.',

            from: { path: '^src/(?!mcp/)', pathNot: '^src/cli/cli[.]ts$' },
            name: 'core-not-to-mcp',
            severity: 'error',
            to: { path: '^src/mcp/' },
        },
        {
            comment:
                'src/ runs on Node (engines.node); Bun-only modules break npm users.',
            from: { path: '^src/', pathNot: TEST_ONLY },
            name: 'no-bun-runtime-in-package',
            severity: 'error',
            to: { path: '^(bun|bun:[a-z]+)$' },
        },
        {
            from: { path: '^src/', pathNot: TEST_ONLY },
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
            add: ['bun', 'bun:sqlite'],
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
