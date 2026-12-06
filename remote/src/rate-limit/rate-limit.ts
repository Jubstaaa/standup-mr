import type { Context } from 'hono'

import { getConnInfo } from '@hono/bun'
import ipaddr from 'ipaddr.js'

const IPV6_SUBNET_BITS = 56

export function clientKey(c: Context): string {
    const forwarded = c.req.header('cf-connecting-ip')
    return subnetKey(forwarded ?? getConnInfo(c).remote.address ?? '')
}

export function subnetKey(ip: string): string {
    if (!ipaddr.isValid(ip)) return ip
    const address = ipaddr.process(ip)
    if (address.kind() === 'ipv4') return address.toString()
    const network = ipaddr.IPv6.networkAddressFromCIDR(
        `${address.toString()}/${IPV6_SUBNET_BITS}`
    )
    return `${network.toString()}/${IPV6_SUBNET_BITS}`
}
