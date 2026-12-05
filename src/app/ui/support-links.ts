import { Setting } from 'obsidian'

/**
 * Support and credit links shown in the settings tab and the "What's new" tab.
 * Keep in sync with `manifest.json`'s `fundingUrl` and `.github/FUNDING.yml`.
 */
export const GITHUB_SPONSORS_URL = 'https://github.com/sponsors/RayOct18'
/** The plugin this one grew from; MIT requires keeping its copyright, and it deserves the credit */
const ORIGINAL_PLUGIN_NAME = 'Graph Explorer Base View'
export const ORIGINAL_PLUGIN_URL = 'https://github.com/dsebastien/obsidian-graph-explorer-base-view'

/** Sponsoring, then credit to the original plugin */
export function renderSupportLinks(containerEl: HTMLElement): void {
    new Setting(containerEl)
        .setName('Support this plugin')
        .setDesc('Your support keeps development and maintenance going ❤️')
        .addButton((button) => {
            button
                .setCta()
                .setButtonText('GitHub Sponsors')
                .onClick(() => {
                    window.open(GITHUB_SPONSORS_URL)
                })
        })

    new Setting(containerEl)
        .setName('Original plugin')
        .setDesc(
            // A product name: the sentence-case lint would lowercase it in a plain string
            createFragment((f) => {
                f.appendText(`Built on ${ORIGINAL_PLUGIN_NAME} by Sébastien Dubois.`)
            })
        )
        .addButton((button) => {
            button.setButtonText('View on GitHub').onClick(() => {
                window.open(ORIGINAL_PLUGIN_URL)
            })
        })
}

/** The support section of the settings tab */
export function renderSupportSection(containerEl: HTMLElement): void {
    new Setting(containerEl).setName('Support').setHeading()
    renderSupportLinks(containerEl)
    const spacing = containerEl.createDiv()
    spacing.classList.add('support-header-margin')
}
