import { FuzzySuggestModal, Modal, Setting } from 'obsidian'
import type { App } from 'obsidian'

/** Asks for one line of text (a group name); Enter or the button submits. */
export class TextPromptModal extends Modal {
    private value: string

    constructor(
        app: App,
        private readonly heading: string,
        initial: string,
        private readonly onSubmit: (value: string) => void
    ) {
        super(app)
        this.value = initial
    }

    override onOpen(): void {
        this.setTitle(this.heading)
        new Setting(this.contentEl).setName('Name').addText((text) => {
            text.setValue(this.value).onChange((value) => {
                this.value = value
            })
            text.inputEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.isComposing) {
                    e.preventDefault()
                    this.submit()
                }
            })
            window.setTimeout(() => {
                text.inputEl.focus()
                text.inputEl.select()
            }, 0)
        })
        new Setting(this.contentEl).addButton((button) =>
            button
                .setButtonText('OK')
                .setCta()
                .onClick(() => this.submit())
        )
    }

    override onClose(): void {
        this.contentEl.empty()
    }

    private submit(): void {
        if (!this.value.trim()) return
        this.close()
        this.onSubmit(this.value.trim())
    }
}

/** Fuzzy picker over a list of strings (folders, tags, property names). */
export class StringSuggestModal extends FuzzySuggestModal<string> {
    constructor(
        app: App,
        private readonly items: string[],
        placeholder: string,
        private readonly onPick: (item: string) => void
    ) {
        super(app)
        this.setPlaceholder(placeholder)
    }

    override getItems(): string[] {
        return this.items
    }

    override getItemText(item: string): string {
        return item
    }

    override onChooseItem(item: string): void {
        this.onPick(item)
    }
}
