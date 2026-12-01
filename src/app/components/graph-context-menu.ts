import { Component } from 'obsidian'

export interface ContextMenuItem {
    label: string
    icon?: string
    callback: () => void
    disabled?: boolean
}

/** A menu entry: an action, or a group whose items open beside it on hover. */
export type ContextMenuAction =
    | ContextMenuItem
    | (Omit<ContextMenuItem, 'callback'> & {
          submenu: ContextMenuItem[]
      })

/**
 * Right-click context menu overlay for graph nodes and empty canvas.
 */
export class GraphContextMenu extends Component {
    private menuEl: HTMLElement
    private dismissHandler: ((e: MouseEvent) => void) | null = null

    constructor(containerEl: HTMLElement) {
        super()
        this.menuEl = containerEl.createDiv({ cls: 'ge-context-menu ge-context-menu--hidden' })
    }

    override onunload(): void {
        this.removeDismissHandler()
        this.menuEl.remove()
    }

    show(x: number, y: number, actions: ContextMenuAction[]): void {
        this.menuEl.empty()
        this.menuEl.removeClass('ge-context-menu--hidden')

        // Position with boundary check
        this.menuEl.style.left = `${x}px`
        this.menuEl.style.top = `${y}px`

        for (const action of actions) {
            if ('submenu' in action) this.renderSubmenu(this.menuEl, action)
            else this.renderItem(this.menuEl, action)
        }

        // Adjust position if overflowing
        window.requestAnimationFrame(() => {
            const parent = this.menuEl.parentElement
            if (!parent) return
            const parentRect = parent.getBoundingClientRect()
            const menuRect = this.menuEl.getBoundingClientRect()
            if (menuRect.right > parentRect.right) {
                this.menuEl.style.left = `${x - menuRect.width}px`
            }
            if (menuRect.bottom > parentRect.bottom) {
                this.menuEl.style.top = `${y - menuRect.height}px`
            }
        })

        // Dismiss on click outside (deferred to avoid immediate dismiss)
        this.removeDismissHandler()
        this.dismissHandler = (e: MouseEvent) => {
            if (!this.menuEl.contains(e.target as Node)) {
                this.hide()
            }
        }
        window.setTimeout(() => {
            if (this.dismissHandler) {
                activeDocument.addEventListener('click', this.dismissHandler)
            }
        }, 0)
    }

    private renderItem(parent: HTMLElement, action: ContextMenuItem): void {
        const item = this.createRow(parent, action)
        if (action.disabled) return
        item.addEventListener('click', (e) => {
            e.stopPropagation()
            action.callback()
            this.hide()
        })
    }

    private renderSubmenu(
        parent: HTMLElement,
        group: Omit<ContextMenuItem, 'callback'> & { submenu: ContextMenuItem[] }
    ): void {
        const row = this.createRow(parent, group)
        row.addClass('ge-context-menu__item--group')
        row.createSpan({ cls: 'ge-context-menu__chevron', text: '\u203A' })
        const sub = row.createDiv({ cls: 'ge-context-menu ge-context-menu__submenu' })
        for (const item of group.submenu) this.renderItem(sub, item)

        // Opens to the left when there is no room on the right
        row.addEventListener('mouseenter', () => {
            sub.removeClass('ge-context-menu__submenu--left')
            const area = this.menuEl.parentElement?.getBoundingClientRect()
            if (area && sub.getBoundingClientRect().right > area.right) {
                sub.addClass('ge-context-menu__submenu--left')
            }
        })
        row.addEventListener('click', (e) => e.stopPropagation())
    }

    private createRow(parent: HTMLElement, action: Omit<ContextMenuItem, 'callback'>): HTMLElement {
        const row = parent.createDiv({
            cls: `ge-context-menu__item${action.disabled ? ' ge-context-menu__item--disabled' : ''}`
        })
        if (action.icon) row.createSpan({ cls: 'ge-context-menu__icon', text: action.icon })
        row.createSpan({ cls: 'ge-context-menu__label', text: action.label })
        return row
    }

    hide(): void {
        this.menuEl.addClass('ge-context-menu--hidden')
        this.removeDismissHandler()
    }

    isVisible(): boolean {
        return !this.menuEl.hasClass('ge-context-menu--hidden')
    }

    private removeDismissHandler(): void {
        if (this.dismissHandler) {
            activeDocument.removeEventListener('click', this.dismissHandler)
            this.dismissHandler = null
        }
    }
}
