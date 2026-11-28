import type { ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js'

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { packageVersion } from '../manifest/manifest'
import { readStandupSkillBody } from '../skill/skill'
import {
    INSTRUCTIONS_TOOL_ANNOTATIONS,
    INSTRUCTIONS_TOOL_DESCRIPTION,
    INSTRUCTIONS_TOOL_TITLE,
    POST_TOOL_ANNOTATIONS,
    POST_TOOL_TITLE,
    SERVER_ICONS,
    STANDUP_PROMPT_DESCRIPTION,
    STANDUP_PROMPT_TITLE,
    STANDUP_TOOL_ANNOTATIONS,
    STANDUP_TOOL_TITLE,
} from './mcp-tools.constants'

export interface ToolResult {
    [key: string]: unknown
    content: { text: string; type: 'text' }[]
    isError?: true
}

export function failure(body: string): ToolResult {
    return { content: [{ text: body, type: 'text' as const }], isError: true }
}

export function text(body: string): ToolResult {
    return { content: [{ text: body, type: 'text' as const }] }
}

function isBareHost(value: string): boolean {
    try {
        return new URL(`https://${value}`).host === value.toLowerCase()
    } catch {
        return false
    }
}

export const HOST_SCHEMA = z.string().max(253).refine(isBareHost, {
    error: 'Pass a bare host such as gitlab.example.com, without a scheme or path.',
})

export const LANG_ARG_SCHEMA = z
    .enum(['en', 'tr'])
    .optional()
    .describe(
        'Language for the date labels inside the returned JSON: en (default) or tr. ' +
            'It relabels dates and nothing else — no field is translated, and the ' +
            'standup note itself is written by the caller, in whatever language they ' +
            'are speaking.'
    )

export const POST_TEXT_ARG_SCHEMA = z
    .string()
    .min(1)
    .describe(
        'The note to post, as the chat should render it. Slack and Discord both take ' +
            'Markdown, so send the written note rather than the raw JSON from ' +
            'get_standup_data.'
    )

export function runInstructionsTool(): Promise<ToolResult> {
    return new Promise(resolve => {
        resolve(text(readStandupSkillBody()))
    })
}

const STANDUP_PROMPT_SCHEMA = {
    account: z
        .string()
        .optional()
        .describe(
            'Which account to read when several are linked: github, gitlab, or a host.'
        ),
}

export interface StandupServerTools<
    StandupShape extends z.ZodRawShape = z.ZodRawShape,
    PostShape extends z.ZodRawShape = z.ZodRawShape,
> {
    post: ToolDefinition<PostShape>
    standup: ToolDefinition<StandupShape>
}

interface ToolDefinition<Shape extends z.ZodRawShape> {
    description: string
    inputSchema: Shape
    run: ToolCallback<Shape>
}

export function createStandupServer<
    StandupShape extends z.ZodRawShape,
    PostShape extends z.ZodRawShape,
>(tools: StandupServerTools<StandupShape, PostShape>): McpServer {
    const server = new McpServer({
        icons: SERVER_ICONS,
        name: 'standup-mr',
        version: packageVersion(import.meta.url),
    })

    server.registerTool(
        'get_standup_data',
        {
            annotations: STANDUP_TOOL_ANNOTATIONS,
            description: tools.standup.description,
            inputSchema: tools.standup.inputSchema,
            title: STANDUP_TOOL_TITLE,
        },
        tools.standup.run
    )

    server.registerTool(
        'post_standup_note',
        {
            annotations: POST_TOOL_ANNOTATIONS,
            description: tools.post.description,
            inputSchema: tools.post.inputSchema,
            title: POST_TOOL_TITLE,
        },
        tools.post.run
    )

    server.registerTool(
        'get_note_instructions',
        {
            annotations: INSTRUCTIONS_TOOL_ANNOTATIONS,
            description: INSTRUCTIONS_TOOL_DESCRIPTION,
            title: INSTRUCTIONS_TOOL_TITLE,
        },
        async () => await runInstructionsTool()
    )

    server.registerPrompt(
        'standup',
        {
            argsSchema: STANDUP_PROMPT_SCHEMA,
            description: STANDUP_PROMPT_DESCRIPTION,
            title: STANDUP_PROMPT_TITLE,
        },
        args => standupPrompt(args)
    )

    return server
}

function standupPrompt(args: { account?: string | undefined }) {
    const account = args.account?.trim()
    const which = account
        ? ` Read the ${account} account (pass it as provider or host).`
        : ''
    return {
        messages: [
            {
                content: {
                    text:
                        'Write my standup note. First call get_note_instructions and ' +
                        'follow its rules, then call get_standup_data.' +
                        which +
                        ' If several accounts are linked and I did not say which, ask me. ' +
                        "Write the note in the language I'm using. Do not post it anywhere " +
                        'unless I ask.',
                    type: 'text' as const,
                },
                role: 'user' as const,
            },
        ],
    }
}
