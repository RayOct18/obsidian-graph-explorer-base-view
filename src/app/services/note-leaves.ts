import type { OpenViewState, TFile } from 'obsidian'

/** The part of a `WorkspaceLeaf` used here (structural, so specs need no Obsidian runtime) */
export interface NoteLeaf {
    openFile(file: TFile, openState?: OpenViewState): Promise<void>
}

export interface NoteLeafHost<L extends NoteLeaf> {
    /** A new leaf beside the graph (a split on desktop, a tab on a phone) */
    newSideLeaf(): L
    /** A new leaf under `leaf` */
    splitBelow(leaf: L): L
    /** Whether the leaf is still in the workspace (the user may have closed it) */
    isAttached(leaf: L): boolean
}

/**
 * The Obsidian tabs the graph opens notes in: one beside the graph, reused for every note,
 * and optionally one under it. Notes open without taking focus, so the graph keeps the keyboard.
 */
export class NoteLeaves<L extends NoteLeaf> {
    private main: L | null = null
    private lower: L | null = null
    private lowerActive = false

    constructor(private readonly host: NoteLeafHost<L>) {}

    isOpen(): boolean {
        return this.attached(this.main) !== null
    }

    /** Whether the leaf is one of the graph's note tabs */
    owns(leaf: unknown): boolean {
        return leaf != null && (leaf === this.main || leaf === this.lower)
    }

    /** Uses an existing leaf as the tab beside the graph (restoring after a reload) */
    adopt(leaf: L): void {
        this.main = leaf
        this.lower = null
        this.lowerActive = false
    }

    async open(file: TFile): Promise<void> {
        let main = this.attached(this.main)
        if (!main) {
            main = this.host.newSideLeaf()
            this.main = main
            this.lower = null
            this.lowerActive = false
        }
        await main.openFile(file, { active: false })
    }

    /** Opens under the tab beside the graph; with no such tab, opens it there instead */
    async openBelow(file: TFile): Promise<void> {
        const main = this.attached(this.main)
        if (!main) return this.open(file)
        let lower = this.attached(this.lower)
        if (!lower) {
            lower = this.host.splitBelow(main)
            this.lower = lower
        }
        this.lowerActive = true
        await lower.openFile(file, { active: false })
    }

    /** Shows a clicked note in whichever tab last had the cursor */
    async follow(file: TFile): Promise<void> {
        const lower = this.lowerActive ? this.attached(this.lower) : null
        if (lower) await lower.openFile(file, { active: false })
        else await this.open(file)
    }

    /** Remembers which of the two tabs last had the cursor */
    noteActivated(leaf: unknown): void {
        if (leaf != null && leaf === this.lower) this.lowerActive = true
        else if (leaf != null && leaf === this.main) this.lowerActive = false
    }

    private attached(leaf: L | null): L | null {
        return leaf && this.host.isAttached(leaf) ? leaf : null
    }
}
