const IN_FOLDER = /file\.inFolder\(\s*["']([^"']+)["']\s*\)/g
const FORBIDDEN_NAME_CHARS = /[\\/:*?"<>|#^[\]]/

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function trimSlashes(path: string): string {
    return path.replace(/^\/+|\/+$/g, '')
}

function collectInFolder(node: unknown, out: Set<string>): void {
    if (typeof node === 'string') {
        if (node.trim().startsWith('!')) return
        for (const match of node.matchAll(IN_FOLDER)) {
            if (match[1]) out.add(trimSlashes(match[1]))
        }
    } else if (Array.isArray(node)) {
        for (const item of node) collectInFolder(item, out)
    } else if (isRecord(node)) {
        for (const [key, value] of Object.entries(node)) {
            if (key !== 'not') collectInFolder(value, out)
        }
    }
}

/**
 * Folder for notes created from a base: its `newNoteFolder` key, else the folder of
 * its only `file.inFolder()` filter (base-wide filters first, then all views').
 * Same rule as Ray's base-new-note-folder vault plugin, so both put notes in one place.
 */
export function newNoteFolderFromBase(config: unknown): string | null {
    if (!isRecord(config)) return null
    const explicit = config['newNoteFolder']
    if (typeof explicit === 'string' && explicit.trim()) return trimSlashes(explicit.trim())

    const folders = new Set<string>()
    collectInFolder(config['filters'], folders)
    if (folders.size === 0 && Array.isArray(config['views'])) {
        for (const view of config['views']) {
            if (isRecord(view)) collectInFolder(view['filters'], folders)
        }
    }
    const [only] = folders
    return folders.size === 1 && only ? only : null
}

/** Trimmed note name without `.md`, or null when empty or unusable in a file name or link. */
export function cleanNoteName(raw: string): string | null {
    const name = raw.trim().replace(/\.md$/i, '').trim()
    if (!name || FORBIDDEN_NAME_CHARS.test(name)) return null
    return name
}

/** `folder/name.md`, numbered (`name 1.md`, …) when the path is taken. */
export function availableNotePath(
    folder: string,
    name: string,
    exists: (path: string) => boolean
): string {
    const prefix = trimSlashes(folder) ? `${trimSlashes(folder)}/` : ''
    let path = `${prefix}${name}.md`
    for (let i = 1; exists(path); i++) path = `${prefix}${name} ${i}.md`
    return path
}

/** Adds a line at the end of a note, on its own line. */
export function appendLine(content: string, line: string): string {
    if (!content) return `${line}\n`
    return `${content}${content.endsWith('\n') ? '' : '\n'}${line}\n`
}
