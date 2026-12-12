import type { SizeLimitConfig } from 'size-limit'

import { sizeLimit } from '@jubstaa/config/size-limit'

const config: SizeLimitConfig = sizeLimit({
    cli: {
        limit: '21 kB',
        path: ['dist/cli.js', 'dist/chunk-*.js', 'dist/server-*.js'],
    },
    library: {
        limit: '18 kB',
        path: ['dist/index.js', 'dist/chunk-*.js'],
    },
})

export default config
