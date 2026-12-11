# Graph Review

A **custom Bases view** that draws your notes as an interactive graph, with editable note cards, a side panel, groups, and a built-in **random note review**: pick a note due for review, then mark it reviewed, done (never again) or move it to an archive folder.

> [!NOTE]
> Graph Review is built on [Graph Explorer Base View](https://github.com/dsebastien/obsidian-graph-explorer-base-view) by **Sébastien Dubois**, used under the MIT license. The original plugin's graph, Bases integration, explored and maturity tracking and settings are his work; Graph Review is maintained by [Ray Xie](https://github.com/RayOct18). Please report problems with Graph Review here, not to the original project.
>
> **Added in Graph Review**
>
> - **Note review** — a random pick of notes due for review (on the graph or from the whole vault), with Reviewed / Done / Archive buttons in the side panel, in the file menu and as commands, and review badges on the graph.
> - **Note cards on the graph** — double-click a node to expand it into an editable card that scales with the zoom and pushes other nodes aside. Cards are remembered per view; a **Card** slider sets their text size, and properties start collapsed.
> - **Click to select, click again for the side panel** — the first click only selects a node; a second click on the selected node opens the side panel. A card's button moves its note into the side panel.
> - **Two notes in the side panel** — open a second note below the first to compare and edit both.
> - **Groups** — outline notes by folder, tag, property value or by hand; groups pull their notes together.
> - **Phone and touch** — long-press menus, and a full-screen side panel that opens for reading on a phone.
> - **Remembered view state** — slider values and other settings are saved per view; camera, selected node, side panel and left panel are remembered per view on each device.
> - **Legend lists property values** — when coloring by a property such as `status`, the legend shows each value with its color and note count.

The view renders notes as an interactive force-directed graph — purpose-built for exploring, tracking and growing a knowledge base note by note.

Where Obsidian's built-in graph shows the whole vault, Graph Review works on top of a **Base**: you define the filter, the graph shows only the notes that match, and the view stays scoped to that slice.

## What makes it different

- **Driven by a Base** — the set of notes displayed is whatever your Base query returns. Works naturally with Bases filters, tags, folders and properties.
- **Explored / unexplored tracking** — every note has an "explored" flag stored in its frontmatter. The graph makes it visually obvious what you've already processed and what is still new territory.
- **Maturity tracking** — track the evolution of each note through maturity levels, with a "graduated notes" concept for notes that have matured into dedicated standalone notes.
- **Rich visual language** — node shape encodes the note's role (article, index, log, source summary); borders, rings and a small indicator dot encode explored state, maturity, confidence and whether the note has graduated children.
- **Per-view configuration** — every Base using this view has its own independent settings: explored property name, color mode, size mode, filters, external/frontier toggles, edge source (all links, frontmatter links only, body links only), preset.
- **What's new after updates.** After a plugin update, a one-time dialog shows the release notes you just received (including skipped versions) with ways to support development. Never shown on fresh installs or regular restarts.

## Main features

### Interactive graph canvas

- Force-directed layout via `force-graph` on a 2D canvas.
- Color nodes by: explored status, confidence, wiki role, maturity, creation date, tags, top-level folder or any frontmatter property (Property…, then type its name).
- Size nodes by connection count, uniform, or any Base property giving a number (formulas included).
- Ring nodes where a Base property or formula is true, to mark a condition while color and size show others.
- Put a property's value before each label (Label prefix), e.g. a priority.
- Drag a node to pin it; **Shift+drag** moves the node together with its direct neighbors as a cluster.
- Node positions are persisted per view.
- Smooth fade transitions on hover and selection — unconnected nodes dim to keep focus on what matters.
- Keyboard navigation: Tab, arrow keys, Enter, Escape.

### Side panel

- Click a node to select it; click the selected node again to open its rendered content in a resizable right-side panel.
- Header badges surface key metadata (external, frontier, wiki role, confidence, graduated count, tags).
- Toggle explored and change maturity level directly from the panel.
- Edit the note in place with Obsidian's own editor (pencil / book icon toggles Edit and Preview).
- Ctrl/Cmd + hover a node for Obsidian's page preview (toggle the Ctrl requirement under Settings → Page preview → Graph Review).
- Double-click a node to expand it into an editable card on the graph; cards scale with the zoom, push other nodes aside and are remembered per view.
- Selecting a note reveals its linked notes that the Base filter excludes (e.g. finished tasks), so you can see the full context of one note without widening the filter.
- Internal links navigate in-panel when the target is in the graph, or open in a new tab otherwise.

### Controls overlay

- Debounced search with live filtering.
- Stats: total nodes, links, explored count, frontier count, coverage %.
- Confidence and maturity distribution indicators.
- Spacing (saved per view), node size and text size sliders.
- Filter by explored / unexplored / all.
- Batch actions: select multiple nodes and toggle explored or set maturity in one go.

### Minimap, zoom & legend

- Bird's-eye **minimap** with viewport rectangle; click or drag to pan the main graph.
- Zoom controls: in, out, fit, reset, and 🔀 random note review.

### Note review

- Pick a random note due for review (in the graph or from the whole vault), then mark it reviewed, done (never again) or move it to an archive folder; folders, interval and properties are in the settings (see docs/usage.md).
- Toggleable legend that adapts to the current color mode.

### Context menu

- Right-click a node for quick actions: open in side panel, new linked note, expand as card, toggle explored, set maturity (submenu), copy wikilink.
- Right-click empty canvas to create a new note at that spot; click + under the selected note to add a linked note. New notes (also from any base's New button) go to the base's `newNoteFolder` or its only `file.inFolder()` folder.
- Show nodes as title boxes instead of dots (view option).

### Groups

- Outline notes by folder, tag, property value, or by hand; nested and overlapping groups are fine.
- Drag a group by its label; the legend lists groups and zooms to them.

## How it works

1. Create a Base that filters the notes you want to explore.
2. Add a view and pick **Graph Review** as the view type.
3. Configure the view's options (explored property, color mode, filters, …).
4. Explore: click nodes to read them, toggle explored as you process them, drag to arrange, set maturity as notes evolve.

Explored and maturity state live in the note's frontmatter, so the data is portable and plays nicely with the rest of your workflow.

## Requirements

- Obsidian `1.13.0` or later (Bases API and the declarative settings API).
- Desktop and mobile compatible.

## Installation

> **Requires Obsidian 1.13.0 or later.** The settings pane uses the declarative
> settings API introduced in 1.13. On an older version the plugin will not load,
> and the community catalog will not offer it to you — but a manual or BRAT
> install can still put an incompatible build in your vault, so check
> **Settings → About** first.

Graph Review is not in Obsidian's community plugin catalog. Install it with BRAT or by hand.

### BRAT

[BRAT](https://github.com/TfTHacker/obsidian42-brat) installs plugins straight from a GitHub repo and keeps them updated.

1. Install **BRAT** from **Settings → Community plugins → Browse** and enable it.
2. Run **BRAT: Add a beta plugin for testing** from the command palette.
3. Paste `https://github.com/RayOct18/obsidian-graph-explorer-base-view`.
4. Select the latest version and confirm, then enable **Graph Review** in **Settings → Community plugins**.

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/RayOct18/obsidian-graph-explorer-base-view/releases), or build them with `bun run build` (output in `dist/`).
2. Copy them into `<Vault>/.obsidian/plugins/graph-review/`.
3. Reload Obsidian and enable **Graph Review** in **Settings → Community plugins**.

Graph Review has its own plugin id and view type, so it can be installed next to the original Graph Explorer Base View.

## Development

See [DEVELOPMENT.md](./DEVELOPMENT.md) and [CONTRIBUTING.md](./CONTRIBUTING.md).

Common commands:

| Command             | Description                       |
| ------------------- | --------------------------------- |
| `bun install`       | Install dependencies              |
| `bun run dev`       | Development build with watch mode |
| `bun run build`     | Production build                  |
| `bun run tsc:watch` | Type check in watch mode          |
| `bun run lint`      | Run ESLint                        |
| `bun run format`    | Format with Prettier              |
| `bun test`          | Run tests                         |

## License

MIT — see [LICENSE](./LICENSE). The original plugin is © Sébastien Dubois; the changes in Graph Review are © Ray Xie, under the same license.

## Support

If Graph Review helps you, you can [sponsor me on GitHub](https://github.com/sponsors/RayOct18).

Found a bug or have an idea? [Open an issue](https://github.com/RayOct18/obsidian-graph-explorer-base-view/issues).
