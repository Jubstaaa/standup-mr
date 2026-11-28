import type { Request } from 'express'

import { ipKeyGenerator } from 'express-rate-limit'

export function clientKey(req: Request): string {
    const header = req.headers['cf-connecting-ip']
    const ip = (Array.isArray(header) ? header[0] : header) ?? req.ip ?? ''
    return ipKeyGenerator(ip)
}
