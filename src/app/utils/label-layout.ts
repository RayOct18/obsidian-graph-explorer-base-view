export interface LabelBox {
    /** Center x and bottom y (text baseline 'bottom', centered) */
    x: number
    y: number
    w: number
    h: number
    /** Higher goes first and wins overlaps */
    priority: number
}

function overlaps(a: LabelBox, b: LabelBox, gap: number): boolean {
    return (
        Math.abs(a.x - b.x) * 2 < a.w + b.w + gap * 2 &&
        a.y - a.h - gap < b.y &&
        b.y - b.h - gap < a.y
    )
}

/**
 * Indices of the labels to draw: by priority (ties keep input order), each
 * kept only if it doesn't overlap a label already kept. `gap` is extra room
 * between labels, in the same units as the boxes.
 */
export function placeLabels(labels: LabelBox[], gap = 0): number[] {
    const order = labels
        .map((_, i) => i)
        .sort((a, b) => labels[b]!.priority - labels[a]!.priority || a - b)
    // Kept labels are filed under every grid cell they cover, so each label is
    // only checked against its neighbors (title mode places thousands per frame)
    let cell = 0
    for (const l of labels) cell = Math.max(cell, l.w + gap * 2, l.h + gap * 2)
    if (cell <= 0) cell = 1
    const grid = new Map<string, number[]>()
    const span = (b: LabelBox): [number, number, number, number] => [
        Math.floor((b.x - b.w / 2 - gap) / cell),
        Math.floor((b.x + b.w / 2 + gap) / cell),
        Math.floor((b.y - b.h - gap) / cell),
        Math.floor((b.y + gap) / cell)
    ]
    const kept: number[] = []
    for (const i of order) {
        const box = labels[i]!
        const [x0, x1, y0, y1] = span(box)
        let blocked = false
        for (let cx = x0; cx <= x1 && !blocked; cx++) {
            for (let cy = y0; cy <= y1 && !blocked; cy++) {
                blocked = (grid.get(`${cx},${cy}`) ?? []).some((k) =>
                    overlaps(box, labels[k]!, gap)
                )
            }
        }
        if (blocked) continue
        kept.push(i)
        for (let cx = x0; cx <= x1; cx++) {
            for (let cy = y0; cy <= y1; cy++) {
                const key = `${cx},${cy}`
                const bucket = grid.get(key)
                if (bucket) bucket.push(i)
                else grid.set(key, [i])
            }
        }
    }
    return kept
}
