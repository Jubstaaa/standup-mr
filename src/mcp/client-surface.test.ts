import type { McpServer } from '@modelcontextprotocol/server'

import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { expect, test } from 'vitest'

import { createServer } from './server'

async function clientSurface(server: McpServer) {
    const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair()

    await server.connect(serverTransport)
    const client = new Client({ name: 'surface', version: '0.0.0' })

    await client.connect(clientTransport)

    const { tools } = await client.listTools()
    const { prompts } = await client.listPrompts()

    await client.close()

    const surface = {
        prompts,
        tools: tools
            .map(tool => ({
                annotations: tool.annotations,
                description: tool.description,
                inputKeys: Object.keys(
                    tool.inputSchema.properties ?? {}
                ).sort(),
                name: tool.name,
                required: tool.inputSchema.required ?? [],
                title: tool.title,
            }))
            .sort((a, b) => a.name.localeCompare(b.name)),
    }
    const wire = JSON.stringify(surface)

    return JSON.parse(wire) as unknown
}

test('the local stdio server shows clients the same surface', async () => {
    expect(await clientSurface(createServer())).toMatchSnapshot()
})
