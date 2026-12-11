/**
 * Keys of a Graph Explorer view's config that are shared through the Base file
 * (view options and what the graph saves). Device-only state is in
 * local-view-state.
 */
export const SHARED_CONFIG_KEYS: readonly string[] = [
    'exploredProperty',
    'maturityProperty',
    'graduatedNotesProperty',
    'showExternalNodes',
    'revealSelectedNeighbors',
    'showFrontier',
    'edgeSource',
    'exploredFilter',
    'colorBy',
    'colorProperty',
    'nodeDisplay',
    'sizeBy',
    'sizeProperty',
    'ringProperty',
    'labelProperty',
    'nodeSpacing',
    'showGroups',
    'groupStrength',
    'preset',
    'linkPull',
    'nodeScale',
    'textScale',
    'cardFontSize',
    'canvasGroups',
    'nodePositions',
    'expandedCards'
]

/**
 * Config changes that bring an open view in line with the Base file on disk
 * (parsed YAML): `[key, value]` for each shared key whose value differs from
 * `current`, null for a key the file no longer has. Empty when the file has no
 * view of this type and name.
 */
export function configUpdatesFromFile(
    file: unknown,
    viewType: string,
    viewName: string,
    current: (key: string) => unknown
): [string, unknown][] {
    if (typeof file !== 'object' || file === null) return []
    const views = (file as { views?: unknown }).views
    if (!Array.isArray(views)) return []
    const entry = views.find(
        (v): v is Record<string, unknown> =>
            typeof v === 'object' &&
            v !== null &&
            (v as Record<string, unknown>)['type'] === viewType &&
            (v as Record<string, unknown>)['name'] === viewName
    )
    if (!entry) return []
    const updates: [string, unknown][] = []
    for (const key of SHARED_CONFIG_KEYS) {
        const next = entry[key] ?? null
        if (JSON.stringify(next) !== JSON.stringify(current(key) ?? null)) {
            updates.push([key, next])
        }
    }
    return updates
}
