import type {
    ActivityEvent,
    Blocker,
    FetchLike,
    Identity,
    MergeRequest,
    Review,
} from '#standup.types'

import { classify, markMissingPipelines } from '#buckets/buckets'
import { isoDay, localDay } from '#dates/dates'
import { MS_PER_DAY } from '#dates/dates.constants'
import { extractErrors } from '#trace/trace'
import pMap from 'p-map'

import type { Provider } from '../base/base.types'
import type { GitHubClient } from './github.client'
import type { SearchItem } from './github.types'

import { degradable, undiagnosed } from '../base/diagnosis'
import {
    ApiError,
    orNull,
    REQUEST_CONCURRENCY,
    retryingFetch,
    tailTextFetch,
    timedFetch,
} from '../base/http'
import { createGitHubClient } from './github.client'
import {
    DOT_COM,
    EVENTS_PAGE_CAP,
    FAILED_CONCLUSIONS,
    FRESH_REVIEW_DAYS,
    PAGE_SIZE,
    REVIEW_PAGE_CAP,
    SEARCH_CAP,
} from './github.constants'
import { mapEvent, repoFromUrl } from './github.map'
import {
    approvedBy,
    countChangesRequested,
    normalizeChecks,
} from './github.state'

function ownerRepo(project: string): { owner: string; repo: string } {
    const [owner = '', repo = ''] = project.split('/')

    return { owner, repo }
}

function upTo<T>(cap: number) {
    let pages = 0

    return (response: { data: T[] }, done: () => void): T[] => {
        pages += 1

        if (pages >= cap) {
            done()
        }

        return response.data
    }
}

const failed = (conclusion: null | string | undefined): boolean =>
    conclusion !== null &&
    conclusion !== undefined &&
    FAILED_CONCLUSIONS.has(conclusion)

export class GitHubProvider implements Provider {
    readonly api: string
    readonly host: string
    readonly kind = 'github' as const
    private readonly client: GitHubClient
    private identity: Identity | null = null
    private readonly logFetch: FetchLike
    private readonly warningList: string[] = []

    constructor(
        host: string,
        token: string,
        fetchImpl: FetchLike = timedFetch()
    ) {
        this.host = host
        this.api =
            host === DOT_COM
                ? 'https://api.github.com'
                : `https://${host}/api/v3`
        this.logFetch = tailTextFetch(retryingFetch(fetchImpl), host)
        this.client = createGitHubClient(this.api, host, token, fetchImpl)
    }

    async getBlockers(mrs: MergeRequest[]): Promise<Blocker[]> {
        const red = mrs.filter(mr => mr.pipeline === 'failed')
        const diagnosed = await pMap(red, mr => this.tryDiagnose(mr), {
            concurrency: REQUEST_CONCURRENCY,
        })

        return diagnosed.filter((row): row is Blocker => row !== null)
    }

    async getEvents(since: Date): Promise<ActivityEvent[]> {
        const username = (await this.getIdentity()).username
        const raw = await this.client.paginate(
            this.client.rest.activity.listEventsForAuthenticatedUser,
            { per_page: PAGE_SIZE, username },
            upTo(EVENTS_PAGE_CAP)
        )

        if (raw.length === 0) {
            this.warningList.push(
                `the ${this.host} events feed returned nothing. Private activity ` +
                    'is only visible to a token that belongs to the same account.'
            )
        }

        const floor = isoDay(since)

        return raw
            .map(event => mapEvent(event))
            .filter(event => event.at.slice(0, 10) >= floor)
            .sort((a, b) => a.at.localeCompare(b.at))
    }

    async getIdentity(): Promise<Identity> {
        if (this.identity) {
            return this.identity
        }

        const me = await orNull(this.client.rest.users.getAuthenticated())

        if (!me) {
            throw new ApiError(
                `Could not read the ${this.host} user. Check the host, the token, and network access.`
            )
        }

        this.identity = { id: me.data.id, username: me.data.login }

        return this.identity
    }

    async getLogText(project: string, jobId: number): Promise<string> {
        const first = await orNull(
            this.client.rest.actions.downloadJobLogsForWorkflowRun({
                ...ownerRepo(project),
                job_id: jobId,
                request: { fetch: this.logFetch, redirect: 'manual' },
            })
        )
        const location = first?.headers.location

        if (!location) {
            return typeof first?.data === 'string' ? first.data : ''
        }

        const blob = await this.logFetch(location)

        if (!blob.ok) {
            throw new ApiError(
                `job log unavailable: HTTP ${blob.status}`,
                blob.status
            )
        }

        return await blob.text()
    }

    async getMyMrs(today: Date): Promise<MergeRequest[]> {
        const login = (await this.getIdentity()).username
        const items = await this.search(
            `is:pr is:open author:${login} archived:false`
        )
        const shaped = await pMap(items, item => this.shapePr(item), {
            concurrency: REQUEST_CONCURRENCY,
        })
        const rows = shaped.filter((row): row is MergeRequest => row !== null)

        markMissingPipelines(rows)

        for (const row of rows) {
            row.bucket = classify(row, today)
        }

        return rows
    }

    async getReviews(identity: Identity, today: Date): Promise<Review[]> {
        const items = await this.search(
            `is:pr is:open review-requested:${identity.username}`
        )
        const cutoff = isoDay(
            new Date(today.getTime() - FRESH_REVIEW_DAYS * MS_PER_DAY)
        )

        const rows = await pMap(
            items,
            async item => {
                const project = repoFromUrl(item.repository_url)
                const reviews = await this.reviews(project, item.number)
                const updated = localDay(item.updated_at)

                return {
                    approvedByMe: approvedBy(reviews, identity.username),
                    author: item.user?.login ?? '',
                    draft: item.draft ?? false,
                    fresh: updated >= cutoff,
                    iid: item.number,
                    project,
                    provider: 'github' as const,
                    title: item.title,
                    updated,
                    url: item.html_url,
                }
            },
            { concurrency: REQUEST_CONCURRENCY }
        )

        return rows.sort((a, b) => b.updated.localeCompare(a.updated))
    }

    warnings(): string[] {
        return [...this.warningList]
    }

    private async actionsBlocker(
        mr: MergeRequest,
        sha: string
    ): Promise<Blocker | null> {
        const repo = ownerRepo(mr.project)
        const runs = await orNull(
            this.client.rest.actions.listWorkflowRunsForRepo({
                ...repo,
                head_sha: sha,
                per_page: 10,
            })
        )
        const run = runs?.data.workflow_runs.find(row => failed(row.conclusion))

        if (!run) {
            return null
        }

        const jobs = await orNull(
            this.client.rest.actions.listJobsForWorkflowRun({
                ...repo,
                filter: 'latest',
                per_page: PAGE_SIZE,
                run_id: run.id,
            })
        )
        const job = jobs?.data.jobs.find(row => failed(row.conclusion))

        if (!job) {
            return null
        }

        let errors: string[]

        try {
            errors = extractErrors(await this.getLogText(mr.project, job.id))
        } catch (cause) {
            if (!degradable(cause)) {
                throw cause
            }

            errors = [cause.message]
        }

        return {
            errors,
            job: job.name,
            mr: mr.iid,
            project: mr.project,
            provider: 'github',
            stage: run.name ?? '',
            title: mr.title,
            url: mr.url,
        }
    }

    private async checkRunBlocker(
        mr: MergeRequest,
        sha: string
    ): Promise<Blocker | null> {
        const checks = await this.checkRuns(mr.project, sha)
        const run = checks.find(row => failed(row.conclusion))

        if (!run) {
            return null
        }

        const summary = [run.output.summary ?? '', run.output.text ?? '']
            .filter(Boolean)
            .join('\n')
        const errors = extractErrors(summary)

        if (errors.length === 0) {
            return null
        }

        return {
            errors,
            job: run.name,
            mr: mr.iid,
            project: mr.project,
            provider: 'github',
            stage: run.app?.slug ?? 'check',
            title: mr.title,
            url: mr.url,
        }
    }

    private async checkRuns(project: string, sha: string) {
        const checks = await orNull(
            this.client.rest.checks.listForRef({
                ...ownerRepo(project),
                per_page: PAGE_SIZE,
                ref: sha,
            })
        )

        return checks?.data.check_runs ?? []
    }

    private async diagnose(mr: MergeRequest): Promise<Blocker | null> {
        const pull = await this.pull(mr.project, mr.iid)
        const sha = pull?.head.sha

        if (!sha) {
            throw new ApiError(
                `the head commit of #${mr.iid} could not be read`
            )
        }

        const actions = await this.actionsBlocker(mr, sha)

        if (actions?.errors.length) {
            return actions
        }

        const blocker = (await this.checkRunBlocker(mr, sha)) ?? actions

        if (!blocker) {
            throw new ApiError(`no failed job found for commit ${sha}`)
        }

        return blocker
    }

    private async pull(project: string, iid: number) {
        const pull = await orNull(
            this.client.rest.pulls.get({
                ...ownerRepo(project),
                pull_number: iid,
            })
        )

        return pull?.data ?? null
    }

    private async reviews(project: string, iid: number) {
        return await this.client.paginate(
            this.client.rest.pulls.listReviews,
            { ...ownerRepo(project), per_page: PAGE_SIZE, pull_number: iid },
            upTo(REVIEW_PAGE_CAP)
        )
    }

    private async search(query: string): Promise<SearchItem[]> {
        return await this.client.paginate(
            this.client.rest.search.issuesAndPullRequests,
            { per_page: PAGE_SIZE, q: query },
            upTo(SEARCH_CAP)
        )
    }

    private async shapePr(item: SearchItem): Promise<MergeRequest | null> {
        const project = repoFromUrl(item.repository_url)
        const iid = item.number

        const pull = await this.pull(project, iid)

        if (!pull) {
            return null
        }

        const sha = pull.head.sha
        const [checks, reviews] = await Promise.all([
            sha ? this.checkRuns(project, sha) : Promise.resolve([]),
            this.reviews(project, iid),
        ])

        const { pipeline, pipelineId } = normalizeChecks(checks)

        return {
            branch: pull.head.ref,
            bucket: 'ready',
            draft: pull.draft ?? false,
            iid,
            mergeStatus: pull.mergeable_state,
            pipeline,
            pipelineId,
            pipelineMissing: false,
            project,
            projectId: pull.base.repo.id,
            provider: 'github',
            target: pull.base.ref,
            title: pull.title,
            unresolved: countChangesRequested(reviews),
            updated: localDay(pull.updated_at),
            url: pull.html_url,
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
