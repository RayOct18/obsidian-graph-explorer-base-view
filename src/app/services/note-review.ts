import { MarkdownView, Notice, Platform, TFile, TFolder, normalizePath } from 'obsidian'
import type { App, CachedMetadata } from 'obsidian'
import type { GraphExplorerPlugin } from '../plugin'
import { availableNotePath } from '../utils/new-note'
import {
    REVIEW_DONE_VALUE,
    isRecentlyReviewed,
    isReviewCandidate,
    isReviewDone,
    reviewDate,
    reviewHeaderActions,
    type ReviewHeaderAction,
    type ReviewNote,
    type ReviewRules
} from '../utils/note-review'

/**
 * Note review: a `reviewed` date, a done state and an archive folder, plus a
 * random pick of notes due for review. Used from the graph (🔀, side panel
 * buttons, badges) and on its own through commands, note header buttons and
 * the file menu. It was the standalone Note Review plugin until 2026-12-05.
 */
export class NoteReview {
    /** The note last opened by a random review; acting on it from a header button opens the next */
    private reviewingPath: string | null = null
    constructor(private readonly plugin: GraphExplorerPlugin) {}

    private get app(): App {
        return this.plugin.app
    }

    private get rules(): ReviewRules {
        const s = this.plugin.settings
        return {
            intervalDays: s.reviewIntervalDays,
            archiveFolder: this.archiveFolder(),
            includedFolders: s.reviewIncludedFolders,
            excludedFolders: s.reviewExcludedFolders
        }
    }

    private toNote(path: string, cache: CachedMetadata | null): ReviewNote {
        const fm = cache?.frontmatter
        const s = this.plugin.settings
        return {
            path,
            reviewed: fm?.[s.reviewedPropertyName] as unknown,
            done: fm?.[s.reviewDonePropertyName] as unknown
        }
    }

    private noteAt(path: string): ReviewNote {
        return this.toNote(path, this.app.metadataCache.getCache(path))
    }

    isCandidate(path: string): boolean {
        return isReviewCandidate(this.noteAt(path), this.rules)
    }

    isRecentlyReviewed(path: string): boolean {
        return isRecentlyReviewed(this.noteAt(path), this.rules)
    }

    isDone(path: string): boolean {
        return isReviewDone(this.noteAt(path).done)
    }

    archiveFolder(): string {
        return normalizePath(this.plugin.settings.reviewArchiveFolder.trim() || 'Archive')
    }

    private inArchive(file: TFile): boolean {
        return file.path.startsWith(`${this.archiveFolder()}/`)
    }

    async markReviewed(file: TFile): Promise<void> {
        const date = reviewDate()
        const key = this.plugin.settings.reviewedPropertyName
        await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
            fm[key] = date
        })
        new Notice(`Reviewed: ${file.basename} (${date})`)
    }

    async setDone(file: TFile, done: boolean): Promise<void> {
        const key = this.plugin.settings.reviewDonePropertyName
        await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
            if (done) fm[key] = REVIEW_DONE_VALUE
            else if (isReviewDone(fm[key])) delete fm[key]
        })
        new Notice(
            done ? `Done, no more review: ${file.basename}` : `Back in review: ${file.basename}`
        )
    }

    /** False when the note was already in the archive folder */
    async archive(file: TFile): Promise<boolean> {
        const folder = this.archiveFolder()
        if (this.inArchive(file)) {
            new Notice(`${file.basename} is already in ${folder}`)
            return false
        }
        if (!(this.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) {
            await this.app.vault.createFolder(folder)
        }
        const target = availableNotePath(folder, file.basename, (p) =>
            Boolean(this.app.vault.getAbstractFileByPath(p))
        )
        const from = file.path
        await this.app.fileManager.renameFile(file, target)
        new Notice(`Moved ${from} → ${target}`)
        return true
    }

    /** Opens a random candidate from the whole vault in the current tab; `skip` is the note just handled. */
    async openRandom(skip?: TFile): Promise<void> {
        const candidates = this.app.vault
            .getMarkdownFiles()
            .filter((f) => f.path !== skip?.path && this.isCandidate(f.path))
        const pick = candidates[Math.floor(Math.random() * candidates.length)]
        if (!pick) {
            new Notice(
                `No note left to review (all reviewed within ${this.plugin.settings.reviewIntervalDays} days)`
            )
            return
        }
        this.reviewingPath = pick.path
        await this.app.workspace.getLeaf(false).openFile(pick)
    }

    register(): void {
        const plugin = this.plugin
        plugin.app.workspace.onLayoutReady(() => this.addHeaderButtons())
        plugin.registerEvent(
            plugin.app.workspace.on('layout-change', () => this.addHeaderButtons())
        )
        plugin.registerEvent(
            plugin.app.vault.on('rename', (file, oldPath) => {
                if (oldPath === this.reviewingPath) this.reviewingPath = file.path
            })
        )

        plugin.addRibbonIcon('shuffle', 'Open random note to review', () => void this.openRandom())
        plugin.addCommand({
            id: 'open-random-review',
            name: 'Open random note to review',
            callback: () => void this.openRandom()
        })
        this.addNoteCommand('mark-reviewed', 'Mark note as reviewed today', (f) =>
            this.markReviewed(f)
        )
        this.addNoteCommand(
            'mark-reviewed-next',
            'Mark note as reviewed and open next',
            async (f) => {
                await this.markReviewed(f)
                await this.openRandom(f)
            }
        )
        this.addNoteCommand('done', 'Mark note as done (no more review)', (f) =>
            this.setDone(f, true)
        )
        this.addNoteCommand('done-next', 'Mark note as done and open next', async (f) => {
            await this.setDone(f, true)
            await this.openRandom(f)
        })
        this.addNoteCommand('resume', 'Resume reviewing note', (f) => this.setDone(f, false))
        this.addNoteCommand('archive', 'Move note to archive folder', async (f) => {
            await this.archive(f)
        })
        this.addNoteCommand(
            'archive-next',
            'Move note to archive folder and open next',
            async (f) => {
                if (await this.archive(f)) await this.openRandom(f)
            }
        )

        plugin.registerEvent(
            plugin.app.workspace.on('file-menu', (menu, file) => {
                if (!(file instanceof TFile) || file.extension !== 'md') return
                menu.addItem((item) =>
                    item
                        .setTitle('Mark as reviewed today')
                        .setIcon('calendar-check')
                        .onClick(() => void this.markReviewed(file))
                )
                const done = this.isDone(file.path)
                menu.addItem((item) =>
                    item
                        .setTitle(done ? 'Resume reviewing' : 'Mark as done (no more review)')
                        .setIcon(done ? 'rotate-ccw' : 'check-check')
                        .onClick(() => void this.setDone(file, !done))
                )
                if (!this.inArchive(file)) {
                    menu.addItem((item) =>
                        item
                            .setTitle(`Move to ${this.archiveFolder()}`)
                            .setIcon('archive')
                            .onClick(() => void this.archive(file))
                    )
                }
            })
        )
    }

    private readonly headerButtons: HTMLElement[] = []
    private readonly viewsWithButtons = new WeakSet<MarkdownView>()

    /** Removes the note header buttons; views stay open after the plugin unloads */
    unload(): void {
        for (const el of this.headerButtons) el.remove()
    }

    private addHeaderButtons(): void {
        for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
            const view = leaf.view
            if (!(view instanceof MarkdownView) || this.viewsWithButtons.has(view)) continue
            this.viewsWithButtons.add(view)
            const fromHeader = (run: (f: TFile) => Promise<boolean>) => (): void => {
                if (view.file) void this.handleFromHeader(view.file, run)
            }
            const buttons: Record<ReviewHeaderAction, () => HTMLElement> = {
                archive: () =>
                    view.addAction(
                        'archive',
                        'Move to archive folder',
                        fromHeader((f) => this.archive(f))
                    ),
                done: () =>
                    view.addAction(
                        'check-check',
                        'Mark as done (no more review)',
                        fromHeader(async (f) => {
                            await this.setDone(f, true)
                            return true
                        })
                    ),
                reviewed: () =>
                    view.addAction(
                        'calendar-check',
                        'Mark as reviewed today',
                        fromHeader(async (f) => {
                            await this.markReviewed(f)
                            return true
                        })
                    ),
                random: () =>
                    view.addAction(
                        'shuffle',
                        'Open random note to review',
                        () => void this.openRandom(view.file ?? undefined)
                    )
            }
            for (const action of reviewHeaderActions(Platform.isMobile)) {
                this.headerButtons.push(buttons[action]())
            }
        }
    }

    /** During a random review the next note opens after the action; otherwise only the action runs. */
    private async handleFromHeader(
        file: TFile,
        run: (f: TFile) => Promise<boolean>
    ): Promise<void> {
        const reviewing = file.path === this.reviewingPath
        if (!(await run(file))) return
        if (reviewing) await this.openRandom(file)
    }

    private addNoteCommand(id: string, name: string, run: (file: TFile) => Promise<void>): void {
        this.plugin.addCommand({
            id,
            name,
            checkCallback: (checking) => {
                const file = this.app.workspace.getActiveFile()
                if (!file || file.extension !== 'md') return false
                if (!checking) void run(file)
                return true
            }
        })
    }
}
