import type { GraphData, GraphLink, GraphNode } from '../types/graph-types'

/** Layout state the simulation owns; never copied from a rebuilt node */
const LAYOUT_KEYS = new Set(['x', 'y', 'vx', 'vy', 'fx', 'fy', 'index'])
/** Ends and simulation state of a link; never copied from a rebuilt link */
const LINK_KEYS = new Set(['source', 'target', 'index'])

function endId(end: unknown): string {
    if (typeof end === 'string') return end
    if (typeof end === 'object' && end !== null) {
        const id = (end as { id?: unknown }).id
        return typeof id === 'string' ? id : ''
    }
    return ''
}

function linkKey(link: GraphLink): string {
    return `${endId(link.source)}\t${endId(link.target)}`
}

/**
 * Copies the properties of freshly built nodes and links onto the objects the
 * simulation already holds, so a rebuild with the same notes and links does not
 * hand force-graph new data (which restarts the layout at full heat).
 * Layout state stays; saved positions are re-applied as pins.
 */
export function refreshInPlace(
    current: { nodes: GraphNode[]; links: GraphLink[] },
    fresh: GraphData,
    savedPositions: Map<string, { x: number; y: number }>
): void {
    const freshNodes = new Map(fresh.nodes.map((n) => [n.id, n]))
    for (const node of current.nodes) {
        const next = freshNodes.get(node.id)
        if (!next) continue
        const target = node as unknown as Record<string, unknown>
        for (const [key, value] of Object.entries(next)) {
            if (!LAYOUT_KEYS.has(key)) target[key] = value
        }
        const saved = savedPositions.get(node.id)
        if (saved) {
            node.fx = saved.x
            node.fy = saved.y
        }
    }

    const freshLinks = new Map(fresh.links.map((l) => [linkKey(l), l]))
    for (const link of current.links) {
        const next = freshLinks.get(linkKey(link))
        if (!next) continue
        const target = link as unknown as Record<string, unknown>
        for (const [key, value] of Object.entries(next)) {
            if (!LINK_KEYS.has(key)) target[key] = value
        }
    }
}
