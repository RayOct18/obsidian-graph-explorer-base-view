import type { App, TFile } from 'obsidian'

/** What the Note Review plugin offers other plugins (its `api`, version 1) */
export interface NoteReviewApi {
    version: 1
    /** In the review folders, not archived, not reviewed within the interval */
    isCandidate(path: string): boolean
    isRecentlyReviewed(path: string): boolean
    markReviewed(file: TFile): Promise<void>
    /** False when the note was already archived */
    archive(file: TFile): Promise<boolean>
    /** Done: kept in place but never reviewed again (missing in older Note Review) */
    isDone?(path: string): boolean
    setDone?(file: TFile, done: boolean): Promise<void>
}

/** Note Review's API, or null when that plugin is off or too old. */
export function getNoteReviewApi(app: App): NoteReviewApi | null {
    // app.plugins is not in Obsidian's public typings
    const plugins = (app as unknown as { plugins?: { getPlugin?: (id: string) => unknown } })
        .plugins
    const plugin = plugins?.getPlugin?.('note-review') as { api?: Partial<NoteReviewApi> } | null
    const api = plugin?.api
    if (
        api?.version !== 1 ||
        typeof api.isCandidate !== 'function' ||
        typeof api.isRecentlyReviewed !== 'function' ||
        typeof api.markReviewed !== 'function' ||
        typeof api.archive !== 'function'
    ) {
        return null
    }
    return api as NoteReviewApi
}

/** A random review candidate among the graph's own notes (not frontier or external), skipping `skipId`. */
export function pickReviewNode<T extends { id: string; frontier?: boolean; external?: boolean }>(
    nodes: readonly T[],
    isCandidate: (path: string) => boolean,
    skipId: string | null = null,
    random: () => number = Math.random
): T | null {
    const candidates = nodes.filter(
        (n) => !n.frontier && !n.external && n.id !== skipId && isCandidate(n.id)
    )
    if (candidates.length === 0) return null
    return candidates[Math.floor(random() * candidates.length)] ?? null
}
