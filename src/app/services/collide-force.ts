import type { AvoidNode } from './card-avoid-force'

export interface CollideForce {
    (alpha: number): void
    initialize(nodes: AvoidNode[]): void
}

/** Share of an overlap removed per tick; like d3's forceCollide, not scaled by alpha */
const STRENGTH = 0.7

/**
 * d3 force keeping dots from overlapping: two nodes closer than the sum of
 * their radii (plus `padding`) are pushed apart along the line between them.
 * Nodes are bucketed in a grid so only nearby pairs are compared. Pinned nodes
 * do not move; the other node takes the whole push. A radius of 0 opts a node out.
 */
export function createCollideForce(getRadius: (id: string) => number, padding = 8): CollideForce {
    let nodes: AvoidNode[] = []

    const isPinned = (n: AvoidNode): boolean => n.fx != null && n.fy != null

    const tick = (): void => {
        const placed: { n: AvoidNode; r: number }[] = []
        let maxR = 0
        for (const n of nodes) {
            if (n.x == null || n.y == null) continue
            const r = getRadius(n.id)
            if (r <= 0) continue
            const padded = r + padding / 2
            placed.push({ n, r: padded })
            maxR = Math.max(maxR, padded)
        }
        if (placed.length < 2) return

        const cell = maxR * 2
        const grid = new Map<string, { n: AvoidNode; r: number }[]>()
        const key = (cx: number, cy: number): string => `${cx},${cy}`
        for (const item of placed) {
            const k = key(Math.floor(item.n.x! / cell), Math.floor(item.n.y! / cell))
            const bucket = grid.get(k)
            if (bucket) bucket.push(item)
            else grid.set(k, [item])
        }

        for (const a of placed) {
            const cx = Math.floor(a.n.x! / cell)
            const cy = Math.floor(a.n.y! / cell)
            for (let i = -1; i <= 1; i++) {
                for (let j = -1; j <= 1; j++) {
                    for (const b of grid.get(key(cx + i, cy + j)) ?? []) {
                        // Each pair once
                        if (b.n.id <= a.n.id) continue
                        const ax = a.n.x! + (a.n.vx ?? 0)
                        const ay = a.n.y! + (a.n.vy ?? 0)
                        const bx = b.n.x! + (b.n.vx ?? 0)
                        const by = b.n.y! + (b.n.vy ?? 0)
                        let dx = bx - ax
                        let dy = by - ay
                        let d = Math.hypot(dx, dy)
                        const min = a.r + b.r
                        if (d >= min) continue
                        if (d === 0) {
                            // Same spot: separate sideways, deterministically
                            dx = 1
                            dy = 0
                            d = 1
                        }
                        const push = ((min - d) / d) * STRENGTH
                        const aPinned = isPinned(a.n)
                        const bPinned = isPinned(b.n)
                        if (aPinned && bPinned) continue
                        const share = aPinned || bPinned ? 1 : 0.5
                        if (!aPinned) {
                            a.n.vx = (a.n.vx ?? 0) - dx * push * share
                            a.n.vy = (a.n.vy ?? 0) - dy * push * share
                        }
                        if (!bPinned) {
                            b.n.vx = (b.n.vx ?? 0) + dx * push * share
                            b.n.vy = (b.n.vy ?? 0) + dy * push * share
                        }
                    }
                }
            }
        }
    }

    return Object.assign(tick, {
        initialize: (next: AvoidNode[]): void => {
            nodes = next
        }
    })
}
