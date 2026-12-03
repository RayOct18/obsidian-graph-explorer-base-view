/**
 * Viewing state kept on this device (Obsidian local storage) instead of the
 * Base file: zoom, selection and open panels change on every pan or click, and
 * each such write let a device with an outdated copy of the view overwrite the
 * whole view config for every device through Sync.
 */
export interface LocalViewState {
    camera?: string
    selectedNode?: string | null
    sidePanelOpen?: boolean
    sidePanelCompare?: string
    leftPanelHidden?: boolean
}

export type LocalViewKey = keyof LocalViewState

export const LOCAL_VIEW_KEYS: readonly LocalViewKey[] = [
    'camera',
    'selectedNode',
    'sidePanelOpen',
    'sidePanelCompare',
    'leftPanelHidden'
]

export function localViewStateKey(basePath: string, viewName: string): string {
    return `graph-explorer-view:${basePath}#${viewName}`
}

/** Reads a stored state, keeping only fields of the right type. */
export function parseLocalViewState(raw: unknown): LocalViewState {
    if (typeof raw !== 'object' || raw === null) return {}
    const r = raw as Record<string, unknown>
    const out: LocalViewState = {}
    if (typeof r['camera'] === 'string') out.camera = r['camera']
    if (typeof r['selectedNode'] === 'string' || r['selectedNode'] === null)
        out.selectedNode = r['selectedNode']
    if (typeof r['sidePanelOpen'] === 'boolean') out.sidePanelOpen = r['sidePanelOpen']
    if (typeof r['sidePanelCompare'] === 'string') out.sidePanelCompare = r['sidePanelCompare']
    if (typeof r['leftPanelHidden'] === 'boolean') out.leftPanelHidden = r['leftPanelHidden']
    return out
}
