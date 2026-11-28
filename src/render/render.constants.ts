import type { Bucket, ProviderKind } from '../standup.types'
import type { Strings } from './render.types'

export const STRINGS: Record<string, Strings> & { en: Strings } = {
    en: {
        blocked: 'Blocked',
        blockers: 'Blockers',
        digest: 'Structured digest — not a written note.',
        draft: 'Drafts',
        noPipeline: 'no pipeline ran',
        nothing: 'No activity recorded.',
        pending: 'pending',
        previous: 'Previous working day',
        ready: 'Ready to merge',
        reviews: 'Reviews',
        stale: 'Stale',
        today: 'Today',
        unresolved: 'unresolved comment(s)',
    },
    tr: {
        blocked: 'Engelli',
        blockers: 'Blocker',
        digest: 'Yapılandırılmış döküm — yazılmış not değil.',
        draft: 'Draftlar',
        noPipeline: 'pipeline hiç çalışmamış',
        nothing: 'Kayıtlı aktivite yok.',
        pending: 'bekliyor',
        previous: 'Önceki iş günü',
        ready: "Merge'e hazır",
        reviews: 'Review',
        stale: 'Bayat',
        today: 'Bugün',
        unresolved: 'çözülmemiş yorum',
    },
}

export const BUCKET_ORDER: Bucket[] = ['ready', 'blocked', 'draft', 'stale']

export const REF_PREFIX: Record<ProviderKind, string> = {
    github: '#',
    gitlab: '!',
}

export const PROVIDER_STRINGS: Record<
    ProviderKind,
    Record<string, Partial<Strings>>
> = {
    github: {
        en: { unresolved: 'change request(s)' },
        tr: { unresolved: 'değişiklik isteği' },
    },
    gitlab: {},
}
