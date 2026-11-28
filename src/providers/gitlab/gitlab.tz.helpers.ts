import { routedFetch } from '../base/routes.helpers'
import { GitLabProvider } from './gitlab'

export function gitlabAt(instant: string): GitLabProvider {
    return new GitLabProvider(
        'h',
        't',
        routedFetch({
            '/events': [
                {
                    action_name: 'pushed to',
                    created_at: instant,
                    project_id: 1,
                },
            ],
            '/projects/1': { path_with_namespace: 'acme/web' },
            'approvals': { approved_by: [] },
            'discussions': [],
            'merge_requests/7': { head_pipeline: null },
            'reviewer_id=': [mr(instant)],
            'scope=created_by_me': [mr(instant)],
        })
    )
}

function mr(updatedAt: string): Record<string, unknown> {
    return {
        author: { name: 'Dev' },
        draft: false,
        iid: 7,
        project_id: 1,
        references: { full: 'acme/web!7' },
        source_branch: 'feat/thing',
        target_branch: 'main',
        title: 'feat: thing',
        updated_at: updatedAt,
        web_url: 'https://h/acme/web/-/merge_requests/7',
    }
}
