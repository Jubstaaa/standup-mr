export interface BucketInput {
    draft: boolean
    pipeline: null | string
    unresolved: number
    updated: string
}

export interface PipelineInput {
    pipeline: null | string
    pipelineMissing?: boolean
    project: string
}
