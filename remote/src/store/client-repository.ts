import type { OAuthClientInformationFull } from '@modelcontextprotocol/sdk/shared/auth.js'
import type { Database } from 'bun:sqlite'

import { z } from 'zod'

import { parseStored } from './stored-json'

const storedClientSchema = z.looseObject({
    client_id: z.string(),
    client_name: z.string().optional(),
    client_secret: z.string().optional(),
    client_secret_expires_at: z.number().optional(),
    redirect_uris: z.array(z.string()),
    token_endpoint_auth_method: z.string().optional(),
})

export class ClientRepository {
    constructor(private readonly db: Database) {}

    get(id: string): OAuthClientInformationFull | undefined {
        const row = this.db
            .query<{ info: string }, [string]>(
                'SELECT info FROM clients WHERE id = ?'
            )
            .get(id)
        if (!row) return undefined

        return parseStored(storedClientSchema, row.info, 'client')
    }

    save(client: OAuthClientInformationFull, now: number): void {
        this.db
            .query(
                'INSERT OR REPLACE INTO clients (id, info, created_at) VALUES (?, ?, ?)'
            )
            .run(client.client_id, JSON.stringify(client), now)
    }
}
