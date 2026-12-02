/**
 * Groups drawn around notes on the graph. A group gets its members from a rule
 * (folder, tag, property value, or none for a hand-made group), plus notes
 * added (`include`) or taken out (`exclude`) by hand. A note can be in several
 * groups, so a subfolder group sits inside its parent folder's group.
 * Saved per view as a JSON string under `canvasGroups`.
 */

import { VALUE_PALETTE } from './value-colors'

export type GroupRule =
    | { kind: 'folder'; folder: string }
    | { kind: 'tag'; tag: string }
    | { kind: 'property'; property: string; value: string }
    | { kind: 'manual' }

export interface GroupPoint {
    x: number
    y: number
}

export interface CanvasGroup {
    id: string
    name: string
    rule: GroupRule
    /** Added by hand (for a manual group: all its members) */
    include: string[]
    /** Taken out by hand although the rule matches */
    exclude: string[]
    /** `#rrggbb` */
    color: string
    /** Where the group was last dragged to; members are pulled toward it */
    center?: GroupPoint
}

/** The note fields membership rules read */
export interface GroupableNode {
    id: string
    tags: string[]
    frontmatter: Record<string, unknown>
    frontier: boolean
}

export function newGroupId(): string {
    return `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

/** First palette color no group uses yet; cycles when all are taken. */
export function nextGroupColor(groups: CanvasGroup[]): string {
    const used = new Set(groups.map((g) => g.color))
    const free = VALUE_PALETTE.find((c) => !used.has(c))
    return free ?? VALUE_PALETTE[groups.length % VALUE_PALETTE.length] ?? '#3b82f6'
}

export function normalizeTag(tag: string): string {
    const trimmed = tag.trim().replace(/^#+/, '')
    return trimmed ? `#${trimmed}` : ''
}

/** Body tags and frontmatter `tags` / `tag`, as `#tag`. */
export function noteTags(node: Pick<GroupableNode, 'tags' | 'frontmatter'>): string[] {
    const out = new Set<string>()
    for (const t of node.tags) {
        const n = normalizeTag(t)
        if (n) out.add(n)
    }
    for (const key of ['tags', 'tag']) {
        for (const v of propertyValues(node.frontmatter[key])) {
            const n = normalizeTag(v)
            if (n) out.add(n)
        }
    }
    return [...out]
}

/** A property's values as strings; lists give one value per item, empty values none. */
export function propertyValues(raw: unknown): string[] {
    if (raw == null) return []
    if (Array.isArray(raw)) return raw.flatMap((v) => propertyValues(v))
    if (typeof raw === 'object') return []
    const text = String(raw as string | number | boolean).trim()
    return text ? [text] : []
}

function ruleMatches(rule: GroupRule, node: GroupableNode): boolean {
    switch (rule.kind) {
        case 'folder':
            return rule.folder === '/' || rule.folder === ''
                ? true
                : node.id.startsWith(`${rule.folder}/`)
        case 'tag': {
            const tag = rule.tag.toLowerCase()
            return noteTags(node).some((t) => {
                const lower = t.toLowerCase()
                return lower === tag || lower.startsWith(`${tag}/`)
            })
        }
        case 'property':
            return propertyValues(node.frontmatter[rule.property]).includes(rule.value)
        case 'manual':
            return false
    }
}

/** Members of each group among `nodes` (group id → note ids). Frontier nodes are never members. */
export function resolveGroupMembers(
    groups: CanvasGroup[],
    nodes: GroupableNode[]
): Map<string, Set<string>> {
    const result = new Map<string, Set<string>>()
    for (const group of groups) {
        const include = new Set(group.include)
        const exclude = new Set(group.exclude)
        const members = new Set<string>()
        for (const node of nodes) {
            if (node.frontier || exclude.has(node.id)) continue
            if (include.has(node.id) || ruleMatches(group.rule, node)) members.add(node.id)
        }
        result.set(group.id, members)
    }
    return result
}

function ruleKey(rule: GroupRule): string {
    switch (rule.kind) {
        case 'folder':
            return `folder:${rule.folder}`
        case 'tag':
            return `tag:${rule.tag.toLowerCase()}`
        case 'property':
            return `property:${rule.property}=${rule.value}`
        case 'manual':
            return 'manual'
    }
}

/** True when a rule-based group with the same rule exists (manual groups never clash). */
export function hasSameRule(groups: CanvasGroup[], rule: GroupRule): boolean {
    if (rule.kind === 'manual') return false
    const key = ruleKey(rule)
    return groups.some((g) => ruleKey(g.rule) === key)
}

export function createGroup(
    groups: CanvasGroup[],
    name: string,
    rule: GroupRule,
    include: string[] = [],
    id = newGroupId()
): CanvasGroup {
    return {
        id,
        name: name.trim() || defaultGroupName(rule),
        rule,
        include: [...new Set(include)],
        exclude: [],
        color: nextGroupColor(groups)
    }
}

export function defaultGroupName(rule: GroupRule): string {
    switch (rule.kind) {
        case 'folder':
            return rule.folder.split('/').pop() || rule.folder || 'Vault'
        case 'tag':
            return rule.tag
        case 'property':
            return `${rule.property}: ${rule.value}`
        case 'manual':
            return 'Group'
    }
}

/**
 * One group per value of `property` among `nodes`, skipping values that already
 * have a group. Returns only the new groups.
 */
export function groupsByPropertyValues(
    groups: CanvasGroup[],
    property: string,
    nodes: GroupableNode[],
    makeId: () => string = newGroupId
): CanvasGroup[] {
    const values = new Set<string>()
    for (const node of nodes) {
        if (node.frontier) continue
        for (const v of propertyValues(node.frontmatter[property])) values.add(v)
    }
    const created: CanvasGroup[] = []
    for (const value of [...values].sort((a, b) => a.localeCompare(b))) {
        const rule: GroupRule = { kind: 'property', property, value }
        if (hasSameRule([...groups, ...created], rule)) continue
        created.push(createGroup([...groups, ...created], '', rule, [], makeId()))
    }
    return created
}

/** Adds a note to a group: drops it from `exclude`, and adds it to `include` unless the rule already matches. */
export function addToGroup(group: CanvasGroup, id: string, ruleMatchesNote: boolean): CanvasGroup {
    const exclude = group.exclude.filter((p) => p !== id)
    const include =
        ruleMatchesNote || group.include.includes(id) ? group.include : [...group.include, id]
    return { ...group, include, exclude }
}

/** Takes a note out of a group: drops it from `include`, and excludes it when the rule still matches. */
export function removeFromGroup(
    group: CanvasGroup,
    id: string,
    ruleMatchesNote: boolean
): CanvasGroup {
    const include = group.include.filter((p) => p !== id)
    const exclude =
        ruleMatchesNote && !group.exclude.includes(id) ? [...group.exclude, id] : group.exclude
    return { ...group, include, exclude }
}

/** Whether the group's rule alone (without include / exclude) matches the note. */
export function groupRuleMatches(group: CanvasGroup, node: GroupableNode): boolean {
    return !node.frontier && ruleMatches(group.rule, node)
}

/** Follows a renamed note or folder (a folder rename moves every path under it). Returns the same array when nothing changed. */
export function renamePath(groups: CanvasGroup[], from: string, to: string): CanvasGroup[] {
    const prefix = `${from}/`
    const moved = (p: string): string =>
        p === from ? to : p.startsWith(prefix) ? to + p.slice(from.length) : p
    const sameList = (a: string[], b: string[]): boolean => a.every((p, i) => p === b[i])
    let changed = false
    const next = groups.map((group) => {
        const include = group.include.map(moved)
        const exclude = group.exclude.map(moved)
        const rule: GroupRule =
            group.rule.kind === 'folder'
                ? { kind: 'folder', folder: moved(group.rule.folder) }
                : group.rule
        const ruleChanged =
            rule.kind === 'folder' && group.rule.kind === 'folder'
                ? rule.folder !== group.rule.folder
                : false
        if (!ruleChanged && sameList(include, group.include) && sameList(exclude, group.exclude)) {
            return group
        }
        changed = true
        return { ...group, include, exclude, rule }
    })
    return changed ? next : groups
}

/** Drops paths that no longer exist from include / exclude. Returns the same array when nothing changed. */
export function prunePaths(
    groups: CanvasGroup[],
    exists: (path: string) => boolean
): CanvasGroup[] {
    let changed = false
    const next = groups.map((group) => {
        const include = group.include.filter(exists)
        const exclude = group.exclude.filter(exists)
        if (include.length === group.include.length && exclude.length === group.exclude.length) {
            return group
        }
        changed = true
        return { ...group, include, exclude }
    })
    return changed ? next : groups
}

/** Saved node positions without the given notes, and how many were removed. */
export function withoutPositions<T>(
    positions: Record<string, T>,
    ids: Iterable<string>
): { positions: Record<string, T>; removed: number } {
    const drop = new Set(ids)
    const next: Record<string, T> = {}
    let removed = 0
    for (const [id, pos] of Object.entries(positions)) {
        if (drop.has(id)) removed++
        else next[id] = pos
    }
    return { positions: next, removed }
}

/** Groups without saved centers, and how many had one. Returns the same array when none had. */
export function withoutCenters(groups: CanvasGroup[]): { groups: CanvasGroup[]; released: number } {
    let released = 0
    const next = groups.map((group) => {
        if (!group.center) return group
        released++
        const { center: _center, ...rest } = group
        return rest
    })
    return { groups: released > 0 ? next : groups, released }
}

// ── Persistence ─────────────────────────────────────────────

function isString(v: unknown): v is string {
    return typeof v === 'string'
}

function stringList(v: unknown): string[] {
    return Array.isArray(v) ? v.filter(isString) : []
}

function parseRule(o: Record<string, unknown>): GroupRule | null {
    const rule = o['rule']
    if (typeof rule === 'object' && rule !== null) {
        const r = rule as Record<string, unknown>
        if (r['kind'] === 'folder' && isString(r['folder']))
            return { kind: 'folder', folder: r['folder'] }
        if (r['kind'] === 'tag' && isString(r['tag']) && normalizeTag(r['tag'])) {
            return { kind: 'tag', tag: normalizeTag(r['tag']) }
        }
        if (r['kind'] === 'property' && isString(r['property']) && isString(r['value'])) {
            return { kind: 'property', property: r['property'], value: r['value'] }
        }
        if (r['kind'] === 'manual') return { kind: 'manual' }
        return null
    }
    // Earlier format: { name, folder } or { name, members }
    if (isString(o['folder'])) return { kind: 'folder', folder: o['folder'] }
    if (Array.isArray(o['members'])) return { kind: 'manual' }
    return null
}

function parsePoint(v: unknown): GroupPoint | undefined {
    if (typeof v !== 'object' || v === null) return undefined
    const { x, y } = v as Record<string, unknown>
    return typeof x === 'number' &&
        Number.isFinite(x) &&
        typeof y === 'number' &&
        Number.isFinite(y)
        ? { x, y }
        : undefined
}

/** Reads saved groups (JSON string). Entries with a bad shape are dropped; the earlier `{name, folder}` / `{name, members}` format is converted. */
export function parseCanvasGroups(raw: unknown): CanvasGroup[] {
    if (typeof raw !== 'string' || raw === '') return []
    let parsed: unknown
    try {
        parsed = JSON.parse(raw)
    } catch {
        return []
    }
    if (!Array.isArray(parsed)) return []
    const groups: CanvasGroup[] = []
    const ids = new Set<string>()
    for (const item of parsed) {
        if (typeof item !== 'object' || item === null) continue
        const o = item as Record<string, unknown>
        const rule = parseRule(o)
        if (!rule) continue
        let id = isString(o['id']) && o['id'] ? o['id'] : `legacy-${groups.length}`
        while (ids.has(id)) id = `${id}-`
        ids.add(id)
        const include = [...stringList(o['include']), ...stringList(o['members'])]
        const color =
            isString(o['color']) && /^#[0-9a-f]{6}$/i.test(o['color'])
                ? o['color']
                : nextGroupColor(groups)
        const group: CanvasGroup = {
            id,
            name:
                isString(o['name']) && o['name'].trim() ? o['name'].trim() : defaultGroupName(rule),
            rule,
            include: [...new Set(include)],
            exclude: [...new Set(stringList(o['exclude']))],
            color
        }
        const center = parsePoint(o['center'])
        if (center) group.center = center
        groups.push(group)
    }
    return groups
}

export function serializeCanvasGroups(groups: CanvasGroup[]): string {
    return JSON.stringify(groups)
}
