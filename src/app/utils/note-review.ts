/** `<doneProperty>: done` keeps a note where it is but out of the random review */
export const REVIEW_DONE_VALUE = 'done'

export interface ReviewRules {
    intervalDays: number
    archiveFolder: string
    /** Folder paths; none means the whole vault */
    includedFolders: readonly string[]
    excludedFolders: readonly string[]
}

/** A note's review frontmatter values, as read from the cache */
export interface ReviewNote {
    path: string
    reviewed?: unknown
    done?: unknown
}

export function isReviewDone(value: unknown): boolean {
    return typeof value === 'string' && value.trim().toLowerCase() === REVIEW_DONE_VALUE
}

/** Local `YYYY-MM-DD` */
export function reviewDate(now: Date = new Date()): string {
    const pad = (n: number): string => String(n).padStart(2, '0')
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Days from a reviewed value ("YYYY-MM-DD…", or a list of them: latest wins) to `now`; null if none. */
export function daysSinceReviewed(value: unknown, now: Date = new Date()): number | null {
    const values: unknown[] = Array.isArray(value) ? value : [value]
    let latest: number | null = null
    for (const v of values) {
        const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(v) : null
        if (!m) continue
        const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
        if (latest === null || t > latest) latest = t
    }
    if (latest === null) return null
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    return Math.round((startOfToday - latest) / 86400000)
}

/** Folder paths ("a/b", "/a/b/", …) as "a/b/" prefixes; blanks dropped. */
export function folderPrefixes(folders: readonly string[]): string[] {
    return folders
        .map((f) => f.trim().replace(/^\/+|\/+$/g, ''))
        .filter((f) => f !== '')
        .map((f) => `${f}/`)
}

/** Reviewed within the interval */
export function isRecentlyReviewed(note: ReviewNote, rules: ReviewRules, now?: Date): boolean {
    const days = daysSinceReviewed(note.reviewed, now)
    return days !== null && days < rules.intervalDays
}

/**
 * Whether a random review may pick the note: inside the included folders (any,
 * when none are set), outside the excluded folders and the archive folder, not
 * marked done, and not reviewed within the interval.
 */
export function isReviewCandidate(note: ReviewNote, rules: ReviewRules, now?: Date): boolean {
    const included = folderPrefixes(rules.includedFolders)
    const excluded = folderPrefixes([rules.archiveFolder, ...rules.excludedFolders])
    if (excluded.some((f) => note.path.startsWith(f))) return false
    if (included.length > 0 && !included.some((f) => note.path.startsWith(f))) return false
    if (isReviewDone(note.done)) return false
    return !isRecentlyReviewed(note, rules, now)
}

/** Folder lists are edited one per line */
export function parseFolderLines(text: string): string[] {
    return text
        .split('\n')
        .map((f) => f.trim())
        .filter((f) => f !== '')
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

export interface ReviewSettings {
    reviewedPropertyName: string
    reviewDonePropertyName: string
    reviewIntervalDays: number
    reviewArchiveFolder: string
    reviewIncludedFolders: string[]
    reviewExcludedFolders: string[]
}

/** Keys the standalone Note Review plugin used in its data.json */
const LEGACY_KEYS: Record<keyof ReviewSettings, string> = {
    reviewedPropertyName: 'reviewedProperty',
    reviewDonePropertyName: 'doneProperty',
    reviewIntervalDays: 'intervalDays',
    reviewArchiveFolder: 'archiveFolder',
    reviewIncludedFolders: 'includedFolders',
    reviewExcludedFolders: 'excludedFolders'
}

/**
 * The valid review settings in `raw`: this plugin's saved data, or with
 * `legacy` the data.json of the Note Review plugin this replaced. Missing or
 * malformed values are left out, so defaults stay.
 */
export function readReviewSettings(raw: unknown, legacy = false): Partial<ReviewSettings> {
    if (typeof raw !== 'object' || raw === null) return {}
    const data = raw as Record<string, unknown>
    const get = (key: keyof ReviewSettings): unknown => data[legacy ? LEGACY_KEYS[key] : key]
    const out: Partial<ReviewSettings> = {}
    const text = (
        key: 'reviewedPropertyName' | 'reviewDonePropertyName' | 'reviewArchiveFolder'
    ): void => {
        const v = get(key)
        if (typeof v === 'string' && v.trim() !== '') out[key] = v.trim()
    }
    const folders = (key: 'reviewIncludedFolders' | 'reviewExcludedFolders'): void => {
        const v = get(key)
        if (Array.isArray(v) && v.every((f) => typeof f === 'string')) {
            out[key] = parseFolderLines(v.join('\n'))
        }
    }
    text('reviewedPropertyName')
    text('reviewDonePropertyName')
    text('reviewArchiveFolder')
    const days = get('reviewIntervalDays')
    if (typeof days === 'number' && Number.isInteger(days) && days >= 0) {
        out.reviewIntervalDays = days
    }
    folders('reviewIncludedFolders')
    folders('reviewExcludedFolders')
    return out
}

export type ReviewHeaderAction = 'archive' | 'done' | 'reviewed' | 'random'

/**
 * Buttons on each note's header, in `addAction` order (the first ends up rightmost).
 * The mobile app gets only the random pick: header buttons stay in the top-right
 * corner there, and the state buttons were too easy to tap by mistake.
 */
export function reviewHeaderActions(mobile: boolean): ReviewHeaderAction[] {
    return mobile ? ['random'] : ['archive', 'done', 'reviewed']
}
