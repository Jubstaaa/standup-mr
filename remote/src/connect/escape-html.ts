const ESCAPES: Record<string, string> = {
    '"': '&quot;',
    '&': '&amp;',
    "'": '&#39;',
    '<': '&lt;',
    '>': '&gt;',
}

export function escapeHtml(value: string): string {
    return value.replaceAll(/["&'<>]/g, char => ESCAPES[char] ?? char)
}
