/** The parts of an Obsidian Bases `Value` the graph reads (structural, so specs need no Obsidian runtime) */
export interface BasesValueLike {
    toString(): string
    isTruthy(): boolean
}

/** A Base property value reduced to what the graph's color, size and ring need */
export interface ValueSnapshot {
    /** Display text, or null when the value is missing or empty */
    text: string | null
    /** The value as a finite number, when its text is one */
    number: number | null
    truthy: boolean
}

export const EMPTY_VALUE: ValueSnapshot = { text: null, number: null, truthy: false }

/** Reads a Base property of one note, by property id (`note.x`, `formula.x`, `file.x`) */
export type ValueReader = (propertyId: string) => ValueSnapshot

const PROPERTY_ID = /^(note|formula|file)\.\S/

/** Whether a configured name is a Bases property id rather than a plain frontmatter key */
export function isPropertyId(name: string): boolean {
    return PROPERTY_ID.test(name)
}

export function snapshotValue(value: BasesValueLike | null | undefined): ValueSnapshot {
    if (value == null) return EMPTY_VALUE
    const raw = value.toString()
    const truthy = value.isTruthy()
    // NullValue renders as "null" (or nothing) and is never truthy
    const text = raw === '' || (raw === 'null' && !truthy) ? null : raw
    const num = text != null && text.trim() !== '' ? Number(text) : NaN
    return { text, number: Number.isFinite(num) ? num : null, truthy }
}

/**
 * A reader over one entry's `getValue`, memoized per property id: nodes are painted every
 * frame, and a formula must not be evaluated that often. A throwing lookup reads as empty.
 */
export function createValueReader(
    getValue: (propertyId: string) => BasesValueLike | null
): ValueReader {
    const cache = new Map<string, ValueSnapshot>()
    return (propertyId) => {
        const hit = cache.get(propertyId)
        if (hit) return hit
        let snap: ValueSnapshot
        try {
            snap = snapshotValue(getValue(propertyId))
        } catch {
            snap = EMPTY_VALUE
        }
        cache.set(propertyId, snap)
        return snap
    }
}
