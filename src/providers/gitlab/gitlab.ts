import type {
    ActivityEvent,
    Blocker,
    FetchLike,
    Identity,
    MergeRequest,
    Review,
} from '#standup.types'

import { classify, markMissingPipelines } from '#buckets/buckets'
import { isoDay, localAt, localDay } from '#dates/dates'
import { MS_PER_DAY } from '#dates/dates.constants'
import { extractErrors } from '#trace/trace'
import pMap from 'p-map'

import type { Provider } from '../base/base.types'
import type { GitLabClient } from './gitlab.client'
import type { RawEvent, RawMr, RawNote } from './gitlab.types'

import { degradable, undiagnosed } from '../base/diagnosis'
import {
    ApiError,
    apiFailure,
    orNull,
    REQUEST_CONCURRENCY,
    retryingFetch,
    tailTextFetch,
    timedFetch,
} from '../base/http'
import { createGitLabClient } from './gitlab.client'
import { FRESH_REVIEW_DAYS, PAGE_CAP, PAGE_SIZE } from './gitlab.constants'

const PAGES = { maxPages: PAGE_CAP, perPage: PAGE_SIZE }

export class GitLabProvider implements Provider {
    readonly api: string
    readonly host: string
    readonly kind = 'gitlab' as const
    private readonly client: GitLabClient
    private readonly logFetch: FetchLike
    private readonly token: string

    constructor(
        host: string,
        token: string,
        fetchImpl: FetchLike = timedFetch()
    ) {
        this.host = host
        this.token = token
        this.api = `https://${host}/api/v4`
        this.client = createGitLabClient(host, token, fetchImpl)
        this.logFetch = tailTextFetch(retryingFetch(fetchImpl), host)
    }

    async getBlockers(mrs: MergeRequest[]): Promise<Blocker[]> {
        const red = mrs.filter(mr => mr.pipeline === 'failed')
        const diagnosed = await pMap(red, mr => this.tryDiagnose(mr), {
            concurrency: REQUEST_CONCURRENCY,
        })

        return diagnosed.filter((row): row is Blocker => row !== null)
    }

    async getEvents(since: Date): Promise<ActivityEvent[]> {
        const raw = ((await orNull(
            this.client.events.all({ after: isoDay(since), ...PAGES })
        )) ?? []) as RawEvent[]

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
                const push = event.push_data

                return {
                    action: event.action_name,
                    at: localAt(event.created_at),
                    branch: push?.ref ?? '',
                    commits: push?.commit_count ?? 0,
                    commitTitle: push?.commit_title ?? '',
                    project: paths.get(event.project_id ?? -1) ?? '',
                    targetType: event.target_type ?? '',
                    title: event.target_title ?? '',
                }
            })
            .sort((a, b) => a.at.localeCompare(b.at))
    }

    async getIdentity(): Promise<Identity> {
        const me = await orNull(this.client.users.showCurrentUser())

        if (!me) {
            throw new Error(
                `Could not reach ${this.host}. Check the host, the token, and network access.`
            )
        }

        return { id: me.id, username: me.username }
    }

    async getMyMrs(today: Date): Promise<MergeRequest[]> {
        const raw = await this.mergeRequests({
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

    async getReviews(identity: Identity, today: Date): Promise<Review[]> {
        const raw = await this.mergeRequests({
            reviewerId: identity.id,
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

    async getText(projectId: number, jobId: number): Promise<string> {
        const response = await this.logFetch(
            `${this.api}/projects/${projectId}/jobs/${jobId}/trace`,
            { headers: { authorization: `Bearer ${this.token}` } }
        )

        if (response.ok) {
            return await response.text()
        }

        if (response.status === 404) {
            return ''
        }

        throw apiFailure(this.host, response.status, name =>
            response.headers.get(name)
        )
    }

    async projectPath(projectId: number): Promise<string> {
        const project = await orNull(this.client.projects.show(projectId))

        return project?.path_with_namespace ?? String(projectId)
    }

    private async approvedByMe(
        projectId: number,
        iid: number,
        uid: number
    ): Promise<boolean> {
        const approvals = await orNull(
            this.client.approvals.showConfiguration(projectId, {
                mergerequestIId: iid,
            })
        )

        return (approvals?.approved_by ?? []).some(
            entry => entry.user.id === uid
        )
    }

    private async countUnresolved(
        projectId: number,
        iid: number
    ): Promise<number> {
        const discussions =
            (await orNull(
                this.client.discussions.all(projectId, iid, PAGES)
            )) ?? []

        return discussions.filter(discussion => {
            const notes = ((discussion.notes ?? []) as RawNote[]).filter(
                n => !n.system
            )

            return (
                notes.length > 0 && notes.some(n => n.resolvable && !n.resolved)
            )
        }).length
    }

    private async diagnose(mr: MergeRequest): Promise<Blocker | null> {
        if (mr.pipelineId === null) {
            throw new ApiError(`merge request !${mr.iid} has no pipeline`)
        }

        const jobs =
            (await orNull(
                this.client.jobs.all(mr.projectId, {
                    maxPages: 1,
                    perPage: PAGE_SIZE,
                    pipelineId: mr.pipelineId,
                    scope: 'failed',
                })
            )) ?? []
        const job = jobs.find(j => j.status === 'failed')

        if (!job) {
            throw new ApiError(
                `no failed job found in pipeline ${mr.pipelineId}`
            )
        }

        const trace = await this.getText(mr.projectId, job.id)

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

    private async mergeRequests(
        filter: Record<string, number | string>
    ): Promise<RawMr[]> {
        const rows = await orNull(
            this.client.mergeRequests.all({ ...filter, ...PAGES })
        )

        return rows ?? []
    }

    private async shapeMr(mr: RawMr): Promise<MergeRequest> {
        const projectId: number = mr.project_id
        const iid: number = mr.iid

        const [detail, unresolved] = await Promise.all([
            orNull(this.client.mergeRequests.show(projectId, iid)),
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
            if (degradable(cause)) {
                return undiagnosed(mr, cause)
            }

            throw cause
        }
    }
}
