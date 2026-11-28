import { readFileSync, writeFileSync } from 'node:fs'

const version = JSON.parse(readFileSync('package.json', 'utf8')).version

const manifests = [
    '.claude-plugin/plugin.json',
    '.claude-plugin/marketplace.json',
    'gemini-extension.json',
    'server.json',
]

for (const file of manifests) {
    const before = readFileSync(file, 'utf8')
    const after = before.replaceAll(
        /("version":\s*")\d+\.\d+\.\d+(")/g,
        `$1${version}$2`
    )
    if (after !== before) {
        writeFileSync(file, after)
        console.log(`${file} -> ${version}`)
    }
}
