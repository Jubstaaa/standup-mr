import type { Config } from 'prettier'

import preset from '@jubstaa/config/prettier'

const config: Config = {
    ...preset,
    overrides: [
        {
            files: ['remote/src/connect/*.ts', 'remote/src/pages/*.ts'],
            options: { embeddedLanguageFormatting: 'off' },
        },
    ],
}

export default config
