import { expect, it } from 'bun:test'

import { escapeHtml } from './escape-html'

it('escapes the five characters that can break out of HTML text or attributes', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
        '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;'
    )
})

it('leaves other text, including non-ASCII, untouched', () => {
    expect(escapeHtml('Dün `code` 100%')).toBe('Dün `code` 100%')
})

it('escapes an ampersand once, not twice', () => {
    expect(escapeHtml('&amp;')).toBe('&amp;amp;')
})
