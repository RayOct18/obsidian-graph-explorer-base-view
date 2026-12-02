import { Component } from 'obsidian'

export interface QuickAddCallbacks {
    /** Note the button belongs to (the selection), or null to hide it */
    getTargetId: () => string | null
    /** Screen point just below the note's shape, or null when it is not on the graph */
    getAnchor: (id: string) => { x: number; y: number } | null
    onClick: (id: string) => void
}

/** Gap between the note's shape and the button, in px */
const GAP = 6

/**
 * "+" button shown under the selected note; creates a linked note. `position()`
 * runs after every canvas frame so the button follows the node.
 */
export class QuickAddButton extends Component {
    private buttonEl: HTMLElement

    constructor(
        containerEl: HTMLElement,
        private callbacks: QuickAddCallbacks
    ) {
        super()
        this.buttonEl = containerEl.createEl('button', {
            cls: 'ge-quick-add clickable-icon ge-quick-add--hidden',
            text: '+',
            attr: { 'aria-label': 'New linked note', 'title': 'New linked note' }
        })
        // The canvas must not see these, or the click would also clear the selection
        for (const type of ['pointerdown', 'mousedown', 'dblclick'] as const) {
            this.registerDomEvent(this.buttonEl, type, (e) => e.stopPropagation())
        }
        this.registerDomEvent(this.buttonEl, 'click', (e) => {
            e.stopPropagation()
            const id = this.callbacks.getTargetId()
            if (id) this.callbacks.onClick(id)
        })
    }

    override onunload(): void {
        this.buttonEl.remove()
    }

    position(): void {
        const id = this.callbacks.getTargetId()
        const anchor = id ? this.callbacks.getAnchor(id) : null
        this.buttonEl.toggleClass('ge-quick-add--hidden', !anchor)
        if (!anchor) return
        this.buttonEl.style.left = `${anchor.x}px`
        this.buttonEl.style.top = `${anchor.y + GAP}px`
    }
}
