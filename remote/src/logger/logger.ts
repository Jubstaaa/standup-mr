import pino from 'pino'

export const logger = pino({ base: { service: 'standup-mr-remote' } })
