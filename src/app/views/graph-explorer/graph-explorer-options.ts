import type { BasesAllOptions, BasesViewConfig } from 'obsidian'
import { NODE_SPACING_MAX, NODE_SPACING_MIN, NODE_SPACING_STEP } from '../../types/graph-types'
import type { PluginSettings } from '../../types/plugin-settings.intf'
import { DEFAULT_SETTINGS } from '../../types/plugin-settings.intf'

/** Group pull in percent; 30 keeps links, not groups, the main shape of the layout */
export const GROUP_STRENGTH_DEFAULT = 30

/** Saved group pull as a force multiplier (0–2); anything invalid gives the default. */
export function parseGroupStrength(raw: unknown): number {
    const pct = typeof raw === 'number' && Number.isFinite(raw) ? raw : GROUP_STRENGTH_DEFAULT
    return Math.max(0, Math.min(200, pct)) / 100
}

/** The `colorBy` value that colors by the frontmatter property typed in `colorProperty` */
export const COLOR_BY_PROPERTY = 'property'

/** The `sizeBy` value that sizes by the property picked in `sizeProperty` */
export const SIZE_BY_PROPERTY = 'property'

/** What to size by: a built-in choice, or the picked property id (`connections` while none is picked). */
export function resolveSizeBy(sizeBy: unknown, sizeProperty: unknown): string {
    const choice = typeof sizeBy === 'string' && sizeBy ? sizeBy : 'connections'
    if (choice !== SIZE_BY_PROPERTY) return choice
    const id = typeof sizeProperty === 'string' ? sizeProperty.trim() : ''
    return id || 'connections'
}

/** A picked property id, or null when the option is empty (ring, label prefix) */
export function resolveOptionalProperty(raw: unknown): string | null {
    const id = typeof raw === 'string' ? raw.trim() : ''
    return id || null
}

/** What to color by: a built-in choice, or the typed property name (`explored` while it is empty). */
export function resolveColorBy(colorBy: unknown, colorProperty: unknown): string {
    const choice = typeof colorBy === 'string' && colorBy ? colorBy : 'explored'
    if (choice !== COLOR_BY_PROPERTY) return choice
    const name = typeof colorProperty === 'string' ? colorProperty.trim() : ''
    return name || 'explored'
}

export function getGraphExplorerViewOptions(
    settings?: PluginSettings,
    config?: Pick<BasesViewConfig, 'get'>
): BasesAllOptions[] {
    const s = settings ?? DEFAULT_SETTINGS
    return [
        {
            type: 'text',
            key: 'exploredProperty',
            displayName: 'Explored property name',
            default: s.exploredPropertyName
        },
        {
            type: 'text',
            key: 'maturityProperty',
            displayName: 'Maturity property name',
            default: s.maturityPropertyName
        },
        {
            type: 'text',
            key: 'graduatedNotesProperty',
            displayName: 'Graduated notes property name',
            default: s.graduatedNotesPropertyName
        },
        {
            type: 'toggle',
            key: 'showExternalNodes',
            displayName: 'Show linked notes outside the base',
            default: s.showExternalNodesDefault
        },
        {
            type: 'toggle',
            key: 'revealSelectedNeighbors',
            displayName: 'Show linked notes outside the base for the selected note',
            default: true
        },
        {
            type: 'toggle',
            key: 'showFrontier',
            displayName: 'Show frontier nodes (unresolved links)',
            default: s.showFrontierDefault
        },
        {
            type: 'dropdown',
            key: 'edgeSource',
            displayName: 'Draw edges from',
            default: s.defaultEdgeSource,
            options: {
                all: 'All links',
                frontmatter: 'Frontmatter links only',
                body: 'Body links only'
            }
        },
        {
            type: 'dropdown',
            key: 'exploredFilter',
            displayName: 'Filter by explored status',
            default: s.defaultExploredFilter,
            options: {
                all: 'All',
                explored: 'Explored only',
                unexplored: 'Unexplored only'
            }
        },
        {
            type: 'dropdown',
            key: 'colorBy',
            displayName: 'Color nodes by',
            default: s.defaultColorBy,
            options: {
                explored: 'Explored status',
                confidence: 'Confidence level',
                wiki_role: 'Wiki role',
                created: 'Creation date',
                tags: 'First tag',
                top_folder: 'Top-level folder',
                maturity: 'Maturity level',
                [COLOR_BY_PROPERTY]: 'Property…'
            }
        },
        {
            type: 'text',
            key: 'colorProperty',
            displayName: 'Color property name',
            placeholder: 'e.g. status or formula.stage',
            shouldHide: () => config?.get('colorBy') !== COLOR_BY_PROPERTY
        },
        {
            type: 'dropdown',
            key: 'nodeDisplay',
            displayName: 'Show nodes as',
            default: 'dot',
            options: {
                dot: 'Dots',
                title: 'Title boxes'
            }
        },
        {
            type: 'dropdown',
            key: 'sizeBy',
            displayName: 'Size nodes by',
            default: s.defaultSizeBy,
            options: {
                connections: 'Connection count',
                uniform: 'Uniform size',
                [SIZE_BY_PROPERTY]: 'Property…'
            }
        },
        {
            type: 'property',
            key: 'sizeProperty',
            displayName: 'Size property',
            placeholder: 'A number or a formula giving one',
            shouldHide: () => config?.get('sizeBy') !== SIZE_BY_PROPERTY
        },
        {
            type: 'property',
            key: 'ringProperty',
            displayName: 'Ring nodes where',
            placeholder: 'None'
        },
        {
            type: 'property',
            key: 'labelProperty',
            displayName: 'Label prefix',
            placeholder: 'None'
        },
        {
            type: 'slider',
            key: 'nodeSpacing',
            displayName: 'Node spacing',
            default: s.nodeSpacing,
            min: NODE_SPACING_MIN,
            max: NODE_SPACING_MAX,
            step: NODE_SPACING_STEP
        },
        {
            type: 'toggle',
            key: 'showGroups',
            displayName: 'Show groups',
            default: true
        },
        {
            type: 'slider',
            key: 'groupStrength',
            displayName: 'Group pull (%)',
            default: GROUP_STRENGTH_DEFAULT,
            min: 0,
            max: 200,
            step: 10
        },
        {
            type: 'dropdown',
            key: 'preset',
            displayName: 'View preset',
            default: s.defaultPreset,
            options: {
                '': 'Custom',
                'wiki-explorer': 'Wiki Explorer — quality & gaps',
                'exploration-progress': 'Exploration — reviewed vs new',
                'role-overview': 'Roles — article types & structure',
                'maturity-pipeline': 'Maturity — writing depth pipeline'
            }
        }
    ]
}
