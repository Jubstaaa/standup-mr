import pMap from 'p-map'

import type {
    ActivityEvent,
    Blocker,
    FetchLike,
    Identity,
    MergeRequest,
    Review,
} from '../../standup.types'
import type { Provider } from '../base/base.types'
import type { RawEvent, RawJob, RawMr, RawNote } from './gitlab.types'

import { classify, markMissingPipelines } from '../../buckets/buckets'
import { isoDay, localAt, localDay } from '../../dates/dates'
import { MS_PER_DAY } from '../../dates/dates.constants'
import { extractErrors } from '../../trace/trace'
import { degradable, undiagnosed } from '../base/diagnosis'
import {
    ApiError,
    assertUsable,
    buildUrl,
    readJsonResponse,
    readTail,
    REQUEST_CONCURRENCY,
    sendWithRetry,
    timedFetch,
} from '../base/http'
import { FRESH_REVIEW_DAYS, PAGE_SIZE } from './gitlab.constants'

type Params = Record<string, number | string>

export class GitLabProvider implements Provider {
    readonly api: string
    readonly host: string
    readonly kind = 'gitlab' as const
    private readonly fetchImpl: FetchLike
    private readonly token: string

    constructor(
        host: string,
        token: string,
        fetchImpl: FetchLike = timedFetch()
    ) {
        this.host = host
        this.token = token
        this.api = `https://${host}/api/v4`
        this.fetchImpl = fetchImpl
    }

    async getBlockers(mrs: MergeRequest[]): Promise<Blocker[]> {
        const red = mrs.filter(mr => mr.pipeline === 'failed')
        const diagnosed = await pMap(red, mr => this.tryDiagnose(mr), {
            concurrency: REQUEST_CONCURRENCY,
        })
        return diagnosed.filter((row): row is Blocker => row !== null)
    }

    async getEvents(since: Date): Promise<ActivityEvent[]> {
        const raw = await this.getPaged<RawEvent>('events', {
            after: isoDay(since),
        })

        const ids = [
            ...new Set(raw.map(e => e.project_id).filter(Boolean)),
        ] as number[]
        const paths = new Map(
            await pMap(
                ids,
                async id => [id, await this.projectPath(id)] as const,
                { concurrency: REQUEST_CONCURRENCY }
            )
        )

        return raw
            .map(event => {
                const push = event.push_data ?? {}
                return {
                    action: event.action_name,
                    at: localAt(event.created_at),
                    branch: push.ref ?? '',
                    commits: push.commit_count ?? 0,
                    commitTitle: push.commit_title ?? '',
                    project: paths.get(event.project_id ?? -1) ?? '',
                    targetType: event.target_type ?? '',
                    title: event.target_title ?? '',
                }
            })
            .sort((a, b) => a.at.localeCompare(b.at))
    }

    async getIdentity(): Promise<Identity> {
        const me = await this.getJson<{ id: number; username: string }>('user')
        if (!me) {
            throw new Error(
                `Could not reach ${this.host}. Check the host, the token, and network access.`
            )
        }
        return { id: me.id, username: me.username }
    }

    async getJson<T>(path: string, params?: Params): Promise<null | T> {
        const response = await this.send(buildUrl(this.api, path, params))
        if (!response.ok) return null
        return (await readJsonResponse(response, this.host, path)) as T
    }

    async getMyMrs(today: Date): Promise<MergeRequest[]> {
        const raw = await this.getPaged<RawMr>('merge_requests', {
            scope: 'created_by_me',
            state: 'opened',
        })
        const rows = await pMap(raw, mr => this.shapeMr(mr), {
            concurrency: REQUEST_CONCURRENCY,
        })

        markMissingPipelines(rows)
        for (const row of rows) {
            row.bucket = classify(row, today)
        }
        return rows
    }

    async getPaged<T>(
        path: string,
        params: Params = {},
        cap = 5
    ): Promise<T[]> {
        const rows: T[] = []
        for (let page = 1; page <= cap; page += 1) {
            const chunk = await this.getJson<T[]>(path, {
                ...params,
                page,
                per_page: PAGE_SIZE,
            })
            if (!chunk || chunk.length === 0) break
            rows.push(...chunk)
            if (chunk.length < PAGE_SIZE) break
        }
        return rows
    }

    async getReviews(identity: Identity, today: Date): Promise<Review[]> {
        const raw = await this.getPaged<RawMr>('merge_requests', {
            reviewer_id: identity.id,
            scope: 'all',
            state: 'opened',
        })
        const cutoff = isoDay(
            new Date(today.getTime() - FRESH_REVIEW_DAYS * MS_PER_DAY)
        )

        const rows = await pMap(
            raw,
            async mr => {
                const updated = localDay(mr.updated_at)
                return {
                    approvedByMe: await this.approvedByMe(
                        mr.project_id,
                        mr.iid,
                        identity.id
                    ),
                    author: mr.author.name,
                    draft: mr.draft,
                    fresh: updated >= cutoff,
                    iid: mr.iid,
                    project: mr.references.full.split('!')[0] ?? '',
                    provider: 'gitlab' as const,
                    title: mr.title,
                    updated,
                    url: mr.web_url,
                }
            },
            { concurrency: REQUEST_CONCURRENCY }
        )

        return rows.sort((a, b) => b.updated.localeCompare(a.updated))
    }

    async getText(path: string): Promise<string> {
        const response = await this.send(buildUrl(this.api, path))
        if (!response.ok) return ''
        return await readTail(response)
    }

    async projectPath(projectId: number): Promise<string> {
        const project = await this.getJson<{ path_with_namespace?: string }>(
            `projects/${projectId}`
        )
        return project?.path_with_namespace ?? String(projectId)
    }

    private async approvedByMe(
        projectId: number,
        iid: number,
        uid: number
    ): Promise<boolean> {
        const approvals = await this.getJson<{
            approved_by?: { user?: { id?: number } }[]
        }>(`projects/${projectId}/merge_requests/${iid}/approvals`)
        if (!approvals) return false
        return (approvals.approved_by ?? []).some(
            entry => entry.user?.id === uid
        )
    }

    private async countUnresolved(
        projectId: number,
        iid: number
    ): Promise<number> {
        const discussions = await this.getJson<{ notes?: RawNote[] }[]>(
            `projects/${projectId}/merge_requests/${iid}/discussions`,
            {
                per_page: PAGE_SIZE,
            }
        )
        if (!discussions) return 0

        return discussions.filter(discussion => {
            const notes = (discussion.notes ?? []).filter(n => !n.system)
            return (
                notes.length > 0 && notes.some(n => n.resolvable && !n.resolved)
            )
        }).length
    }

    private async diagnose(mr: MergeRequest): Promise<Blocker | null> {
        const jobs =
            (await this.getJson<RawJob[]>(
                `projects/${mr.projectId}/pipelines/${mr.pipelineId}/jobs`,
                { 'per_page': PAGE_SIZE, 'scope[]': 'failed' }
            )) ?? []
        const job = jobs.find(j => j.status === 'failed')
        if (!job) {
            throw new ApiError(
                `no failed job found in pipeline ${mr.pipelineId}`
            )
        }

        const trace = await this.getText(
            `projects/${mr.projectId}/jobs/${job.id}/trace`
        )
        return {
            errors: extractErrors(trace),
            job: job.name,
            mr: mr.iid,
            project: mr.project,
            provider: 'gitlab',
            stage: job.stage,
            title: mr.title,
            url: mr.url,
        }
    }

    private async send(url: string): Promise<Response> {
        const response = await sendWithRetry(
            this.fetchImpl,
            url,

            { headers: { Authorization: `Bearer ${this.token}` } },
            this.host
        )
        assertUsable(response, this.host)
        return response
    }

    private async shapeMr(mr: RawMr): Promise<MergeRequest> {
        const projectId: number = mr.project_id
        const iid: number = mr.iid

        const [detail, unresolved] = await Promise.all([
            this.getJson<{
                head_pipeline?: null | { id: number; status: string }
            }>(`projects/${projectId}/merge_requests/${iid}`),
            this.countUnresolved(projectId, iid),
        ])
        const latest = detail?.head_pipeline ?? undefined

        return {
            branch: mr.source_branch,
            bucket: 'ready',
            draft: mr.draft,
            iid,
            mergeStatus: mr.detailed_merge_status ?? null,
            pipeline: latest?.status ?? null,
            pipelineId: latest?.id ?? null,
            pipelineMissing: false,
            project: mr.references.full.split('!')[0] ?? '',
            projectId,
            provider: 'gitlab',
            target: mr.target_branch,
            title: mr.title,
            unresolved,
            updated: localDay(mr.updated_at),
            url: mr.web_url,
        }
    }

    private async tryDiagnose(mr: MergeRequest): Promise<Blocker | null> {
        try {
            return await this.diagnose(mr)
        } catch (cause) {
            if (degradable(cause)) return undiagnosed(mr, cause)
            throw cause
        }
    }
}
