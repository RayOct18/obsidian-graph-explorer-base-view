import { parseYaml, TFile, TFolder } from 'obsidian'
import type { App, Plugin } from 'obsidian'
import { availableNotePath, newNoteFolderFromBase } from '../utils/new-note'
import { log } from '../../utils/log'

/**
 * Sync and other plugins also create files while a base is open, so only notes
 * appearing this soon after a click inside a base are moved.
 */
export const BASE_CLICK_WINDOW_MS = 3000

/**
 * Folder to move a just-created note to, or null to leave it: a Markdown note
 * Obsidian put in its default new-note folder, shortly after a click in a base
 * whose folder (see newNoteFolderFromBase) exists and is elsewhere.
 */
export function newNoteMoveTarget(note: {
    extension: string
    parentPath: string
    defaultParentPath: string
    clickAgeMs: number
    folder: string | null
    folderExists: boolean
}): string | null {
    if (note.extension !== 'md' || note.clickAgeMs > BASE_CLICK_WINDOW_MS) return null
    if (note.parentPath !== note.defaultParentPath) return null
    if (!note.folder || note.folder === note.parentPath || !note.folderExists) return null
    return note.folder
}

function baseFileFor(app: App, el: EventTarget | null): TFile | null {
    if (!(el instanceof Node)) return null
    let found: TFile | null = null
    app.workspace.iterateAllLeaves((leaf) => {
        if (found) return
        const view = leaf.view as { file?: unknown; containerEl: HTMLElement }
        if (leaf.view.getViewType() !== 'bases') return
        if (!(view.file instanceof TFile) || view.file.extension !== 'base') return
        if (view.containerEl.contains(el)) found = view.file
    })
    return found
}

/**
 * Notes created from any base (its New button, in any view type) go to the
 * folder that base names; was Ray's separate base-new-note-folder plugin.
 */
export function registerBaseNewNoteFolder(plugin: Plugin): void {
    const { app } = plugin
    let lastClick: { base: TFile; time: number } | null = null

    plugin.registerDomEvent(
        activeDocument,
        'pointerdown',
        (evt) => {
            const base = baseFileFor(app, evt.target)
            if (base) lastClick = { base, time: Date.now() }
        },
        true
    )

    const onCreate = async (file: TFile): Promise<void> => {
        const click = lastClick
        if (!click) return
        let folder: string | null = null
        try {
            folder = newNoteFolderFromBase(parseYaml(await app.vault.cachedRead(click.base)))
        } catch (error) {
            log(`Could not read ${click.base.path}`, 'warn', error)
            return
        }
        const target = newNoteMoveTarget({
            extension: file.extension,
            parentPath: file.parent?.path ?? '/',
            defaultParentPath: app.fileManager.getNewFileParent('').path,
            clickAgeMs: Date.now() - click.time,
            folder,
            folderExists:
                folder != null && app.vault.getAbstractFileByPath(folder) instanceof TFolder
        })
        if (!target) return
        lastClick = null
        // Let Obsidian finish opening the new note before it moves
        window.setTimeout(() => {
            const path = availableNotePath(target, file.basename, (p) =>
                Boolean(app.vault.getAbstractFileByPath(p))
            )
            void app.fileManager.renameFile(file, path)
        }, 50)
    }

    app.workspace.onLayoutReady(() => {
        plugin.registerEvent(
            app.vault.on('create', (file) => {
                if (file instanceof TFile) void onCreate(file)
            })
        )
    })
}
