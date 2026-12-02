import type { AvoidNode } from './card-avoid-force'

export interface GravityForce {
    (alpha: number): void
    initialize(nodes: AvoidNode[]): void
}

/**
 * d3 force pulling every node toward the origin (d3's forceX + forceY at the
 * same strength). force-graph's own `center` force only shifts the whole graph,
 * so without this, clusters with few links between them drift apart.
 */
export function createGravityForce(strength: number): GravityForce {
    let nodes: AvoidNode[] = []
    const tick = (alpha: number): void => {
        const k = strength * alpha
        for (const n of nodes) {
            if (n.x == null || n.y == null || (n.fx != null && n.fy != null)) continue
            n.vx = (n.vx ?? 0) - n.x * k
            n.vy = (n.vy ?? 0) - n.y * k
        }
    }
    return Object.assign(tick, {
        initialize: (next: AvoidNode[]): void => {
            nodes = next
        }
    })
}
