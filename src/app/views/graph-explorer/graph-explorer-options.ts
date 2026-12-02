import type { BasesAllOptions } from 'obsidian'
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

export function getGraphExplorerViewOptions(settings?: PluginSettings): BasesAllOptions[] {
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
                maturity: 'Maturity level'
            }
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
                uniform: 'Uniform size'
            }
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
