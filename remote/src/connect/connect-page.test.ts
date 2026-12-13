import { describe, expect, test } from 'vitest'

import { renderConsentPage, renderMessagePage } from './connect-page'

const HOSTILE = `<script>alert('x')</script>"&`

describe('rendered pages', () => {
    test('escape a hostile client name, host and query', async () => {
        const page = String(
            await renderConsentPage(
                { isRecognized: false, name: HOSTILE, redirectHost: HOSTILE },
                `a=1&b="><img>`
            )
        )

        expect(page).not.toContain('<script>')
        expect(page).toContain(
            '&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;&quot;&amp;'
        )
        expect(page).toContain('value="a=1&amp;b=&quot;&gt;&lt;img&gt;"')
    })

    test('keep their own markup and styles unescaped', async () => {
        const page = String(await renderMessagePage(HOSTILE, 'Body'))

        expect(page).toMatch(/^<!doctype html>/)
        expect(page).toContain('<style>\n:root {')
        expect(page).toContain('<p class="lede">Body</p>')
        expect(page).not.toContain('&lt;div')
    })
})
