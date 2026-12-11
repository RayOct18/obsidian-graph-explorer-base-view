# Business Rules

This document defines the core business rules. These rules MUST be respected in all implementations unless explicitly approved otherwise.

---

## Identity (Graph Review)

- Published by Ray as **Graph Review** (id `graph-review`, view type `graph-review`, CSS prefix `gr-`, settings event `graph-review:settings-changed`, device view state under `graph-review-view:`) since 2026-12-05, so it installs next to the original Graph Explorer Base View without clashing. Bases saved with `type: graph-explorer` belong to the original plugin and must be changed to `graph-review`
- Not in Obsidian's community directory: Obsidian's developer policy refuses forks without the original author's public written approval, so it ships through GitHub (BRAT or manual) until Sébastien Dubois approves
- The original author keeps his MIT copyright line and is credited in the README, `package.json` contributors, the settings Support section and release notes. His promotional links (Knowii, newsletter, YouTube, his sponsors, other plugins) were removed; sponsoring goes to `fundingUrl` / `.github/FUNDING.yml` (GitHub Sponsors RayOct18)

## Documentation Guidelines

When a new business rule is mentioned:

1. Add it to this document immediately
2. Use a concise format (single line or brief paragraph)
3. Maintain precision - do not lose important details for brevity
4. Include rationale where it adds clarity

---

## Explored Status

- The explored status of a note is determined by a boolean frontmatter property (default name: `explored`)
- If the property is missing from a note's frontmatter, the note is considered **unexplored** (value is `false`)
- The property name is configurable both globally (plugin settings) and per-view (view options)
- Toggling explored status writes the property to the note's frontmatter via `processFrontMatter()`
- The in-memory `GraphNode.explored` is updated optimistically for immediate UI feedback (green ring, side panel button)
- Explored nodes always display a green ring (innermost ring) regardless of the color-by mode

## Graph Data

- Connections between nodes are derived from Obsidian's `metadataCache.resolvedLinks`
- The "Draw edges from" option (`edgeSource`) restricts edges to frontmatter links or body links (links + embeds); default `all` keeps the `resolvedLinks` behavior unchanged. Frontier nodes follow the same restriction
- Bidirectional links are deduplicated (A→B and B→A produce one edge)
- External nodes (linked but not in the Base filter) are only shown when the "Show linked notes outside the base" option is enabled, except the selected note's neighbors below
- "Show linked notes outside the base for the selected note" (`revealSelectedNeighbors`, default on; unset counts as on): while a node is selected, its direct neighbors not in the graph are added as external nodes — outgoing and incoming links, restricted by `edgeSource`. They carry real frontmatter. Edges added: revealed node ↔ any node in the graph. If the selected node is itself outside the graph, it is added too. Clearing the selection removes them. Existing nodes' connection counts are not changed (sizes stay stable)
- Rebuilt node objects keep their current x/y/vx/vy; new nodes start on a 40px circle around their first positioned neighbor (`carryOverPositions`). Saved (pinned) positions win
- Frontier nodes (unresolved link targets) are only shown when the "Show frontier nodes" option is enabled
- Node size is proportional to connection count by default (configurable to uniform)

## Node Visualization

- Device-only viewing state — `camera`, `selectedNode`, `sidePanelOpen`, `sidePanelCompare`, `leftPanelHidden` — is saved per view on this device (Obsidian local storage, key = base file path + view name), not in the Base file: these change on every pan or click, and each write let a device holding an outdated copy of the view overwrite the whole view config (groups, colors) for every device through Sync. Values an older version saved in the Base file are used until the device saves its own. A base embedded in a note has no file key and still saves them in its config
- When the Base file changes on disk (Sync, another device), an open view takes the file's shared settings (view options, groups, positions, cards; `utils/config-reload.ts`) into its config, so its next save does not write the outdated copy back. Changes within 5 s of the view's own writes are its own saves landing and are skipped
- Last viewing state per view: `camera` (JSON `{k, x, y}`, written 1 s after the last zoom/pan end, only when changed, flushed on unload) and `selectedNode` (path, null when cleared). Saved state (camera, selection, left panel) is read on the first render that has data, not in `onload` (config may not be available yet). On open the camera replaces zoom-to-fit; the selected note is re-selected (neighbors revealed) and its side panel reopened if it still exists in the graph
- Node layout is not saved (only dragged, pinned nodes keep positions), so a restored camera can frame a re-laid-out graph
- One button beside the left panel hides/shows the whole panel (controls + minimap); state saved per view on this device as `leftPanelHidden`
- Node spacing, node size (`nodeScale`) and text size (`textScale`) sliders are persisted per view in the Base config and restored on open; missing or invalid scale values fall back to 100%, out-of-range ones are clamped to 20–300%. Link pull (`linkPull`, 0–300 %, default 100) is persisted the same way. Reset clears all five slider keys

- Node rings must not overlap — each ring type has a distinct radius slot (explored innermost, then confidence, hover glow, selected, focused / batch, ring property outermost)
- Highlight transitions use smooth fade-in/fade-out (exponential convergence) rather than instant opacity changes
- Non-connected nodes dim to 15% opacity when a node is hovered or search is active
- A clicked (selected) note fades every node except itself and its neighbors to 0.15, and links not touching it to 0.12, until the selection clears (empty canvas click, Escape). Hovering another note shows that note's neighborhood instead while hovered
- While a node is hovered, only that node's label is drawn (neighbors still stay undimmed and their links highlighted). Without hover, labels show for the selected / focused node, neighbors of the selection, and index notes
- Labels are drawn after all nodes, in priority order (hovered / selected / focused, then index notes, then by link count); a label that would overlap one already drawn (3 screen px gap) is skipped (`utils/label-layout.ts`)
- Node shape is determined by wiki role and is not configurable by the user
- `Color nodes by` → Top-level folder (`top_folder`): first folder of the note's path, `/` for notes at the vault root
- `Color nodes by` → Property… shows `Color property name` (`colorProperty`); the typed frontmatter name is used, `explored` while empty. A list value colors by its first item. A Bases property id (`note.x`, `formula.x`, `file.x`) reads the Base's value instead, formulas included (its text; a list colors by its whole text)
- Base values (`GraphNode.values`) are read through `BasesEntry.getValue`, memoized per node and property (paint runs every frame; a formula must not be evaluated that often). Only notes in the Base have values; external and frontier nodes read as empty. A throwing or invalid formula reads as empty
- `Size nodes by` → Property… shows `Size property` (`sizeProperty`, a property picker, formulas included): numbers scale between the graph's smallest and largest like the frontmatter path; anything else gets the default size. Text levels are turned into numbers by a formula in the Base, never by the plugin
- `Ring nodes where` (`ringProperty`, property picker, empty = off): notes whose value is truthy (`Value.isTruthy()`) get a solid pink ring (`RING_COLOR`) in the outermost slot, on dots and title boxes. The legend's Node style section names the property and counts the ringed notes
- `Label prefix` (`labelProperty`, property picker, empty = off): the value's text goes before the note's name as `<value> · <name>` in dot labels and title boxes (box size and wrapping follow the longer text). Notes without a value, and notes outside the Base, show the plain name
- What a value means (urgent, waiting, blocked) belongs in the Base's formulas: the plugin stays generic
- Coloring by a generic property (any `Color nodes by` value other than explored / confidence / wiki_role / maturity / created): each distinct value gets a palette color by its place in the sorted list of values (not the order notes come in), so colors stay put when notes are added or removed; only a new or vanished value can shift the others
- The legend lists each value with its color and note count. Colors are not user-adjustable (Ray did not want that)

## Note Cards

- Double-click a node toggles it as an expanded card (right-click → Expand as card / Collapse card does the same). Open in a tab: side panel title (no context menu entry). Frontier nodes cannot expand
- Cards are HTML overlays (`GraphCardLayer`) above the canvas, repositioned after every frame (`onRenderFramePost`): graph-space rectangle centered on the node → screen via `graph2ScreenCoords`, `scale(zoom)`. Size is in graph units, so cards scale with the zoom
- Card content is the same markdown embed editor as the side panel; pending edits are flushed before a card is removed
- Card header ◨ button: flushes the card's edits, collapses the card, selects the note and opens it in the side panel (replaces the earlier ↗ open-in-tab button)
- Properties start collapsed in cards (embed's shared fold state, like Canvas cards: expanding them in one card expands them in all cards); the side panel keeps the note's own fold state
- Card text size comes from the left panel's Card slider (8–40 px, default 24; cards scale with the zoom, so this is the size at zoom 1), saved per view as `cardFontSize`; applied as `--ge-card-font-size` on the card layer, properties 1 px smaller; `font-size: … !important` is set on every editor level inside the card body (embed, source view, cm-editor, scroller, preview), because the variables alone and a plain `font-size` on the card body did not reach the editor text under the Minimal theme. `--font-text-size` / `--font-adaptive-normal` are overridden too. Tables get 0.875 × the card size the same way (`--table-text-size` is also resolved on body)
- Other nodes are kept out of cards by the `cardAvoid` d3 force (rectangle + 16 px padding, push along the shorter axis; cards push each other apart; pinned nodes do not move)
- Header drag moves and pins the node (saved like a node drag); bottom-right handle resizes symmetrically around the node, clamped to 160×100 – 2000×2000
- Expanded cards are saved per view as `expandedCards` (JSON path → `{w, h}`) and restored with the other view state; a card is hidden while its note is not in the graph and kept in the config
- View keyboard shortcuts ignore events from inside cards

## Side Panel Opening

- Clicking a node selects it (highlight, reveal neighbors) but does not open the side panel; while the panel is open it follows the clicked node
- The panel opens when the already selected node is clicked again (500 ms later, cancelled by a double-click so expanding a card does not also open it), from right-click → Open in side panel (and from navigating links inside the panel); ✕ or a background click closes it and deselects
- Open/closed is saved per view on this device as `sidePanelOpen`; on reopen the saved selection comes back, with the panel only if it was open
- Lower note (compare): right-click → Open below in side panel shows a second note with its own editor under the first (`SidePanelCompare`). When the panel is closed, the same entry opens the note as the panel's main note instead. Clicking a node switches the note that last had the cursor (focusin on the upper content or the lower pane; resets to upper when the lower note closes); that note's header gets an accent bar while split
- A splitter between the notes sets the lower height (min 80 px each side, default half); ✕ on the lower note closes it; closing the panel closes it too. Pending edits are flushed before its editor goes away
- Saved per view on this device as `sidePanelCompare` (path, empty when none) and restored with the panel
- Double-click uses the native `dblclick` event (OS double-click speed), not a timer around force-graph clicks: the first click selects, reveals neighbors and re-lays out the graph, which delayed the second click past the old 400 ms window. The node is the one under the first click (it may have moved by the second). A click within 500 ms of a node click is treated as the second half of a double-click: it does not reselect, and on the background it does not deselect

## New Notes

- Context menus open on the `contextmenu` event (mouse right button, Mac two-finger click, Ctrl+click on macOS); on macOS a Ctrl+click is not also a left click (no select, open, group drag or marquee)
- Touch: one finger held still 500 ms (drift ≤ 10 px, no second finger) opens the same menu, since iOS fires no `contextmenu` on a long press. The lift that ends it is not a click (dropped for 500 ms on the canvas); Android's own `contextmenu` within 1 s of it is ignored. The canvas has no iOS callout or text selection
- Right-click background → New note (pinned at the click point); right-click node → New linked note; the selected node shows a + button under its dot / title box that does the same (hidden for frontier nodes and nodes open as cards) (link appended on a new line at the end of the clicked note, via `generateMarkdownLink`, so Obsidian's link format settings apply). Frontier nodes get no New linked note
- Folder: base file `newNoteFolder` → only `file.inFolder()` filter (base-wide, then views; negated ones ignored) → Obsidian's default new-note location
- Notes made with any base's own New button (any view type, not only Graph Review) follow the same folder rule (`services/base-new-note-folder.ts`, merged in from Ray's separate base-new-note-folder plugin, which must be turned off so a note is not moved twice): a Markdown note Obsidian creates in its default new-note folder within 3 s of a pointer-down inside a base tab is moved to that base's folder, if the folder exists (numbered name when taken). Only base tabs (`.base` files) count, not bases embedded in notes. The 3 s window keeps notes from Sync or other plugins in place
- Name is asked in a modal; names with `\ / : * ? " < > | # ^ [ ]` are rejected; taken names get ` 1`, ` 2`, …
- The new note is selected and opened in the side panel once Bases includes it in the graph

## Title Boxes

- View option "Show nodes as" (`nodeDisplay`): `dot` (default, unset counts as dot) or `title` — each node drawn as a rounded box holding its title instead of a dot + label. A button under the zoom buttons (▭ / •) switches it and saves the choice per view
- Box text follows the Text size slider; font 22 screen px × text scale (13 px at the default 60 %), the same size at any zoom, like labels; wraps at any character (Chinese titles have no spaces) to at most 2 lines of 12 × font size, last line cut with "…". Size by connections does not apply to boxes
- Box: theme background tinted with the node color; border in the node color, green when explored, dashed and faded for external / frontier nodes. Hover / selected / focus / batch outlines follow the box shape
- Title mode keeps the dot layout: same forces, nothing re-laid out or reheated when switching. Each frame the on-screen notes get boxes by priority (hovered / selected / focused, then index notes, then the neighborhood in focus, then by link count; faded notes last), each only where it covers no box already drawn (4 px apart); the rest stay dots, with no labels. Zooming in leaves room for more boxes. Pushing ~2000 boxes apart instead packed them into one wall of overlapping boxes that kept jostling and hid the links

## Side Panel Header

- Rows: title with 🔀, ⋯ and ✕; the note's folder (click copies the vault-relative path, with a notice); badges (explored and maturity shown as badges when set); Edit/Preview, with the review buttons pushed to the right. Real files only for ⋯, folder and Edit, not frontier
- Buttons use Obsidian's Lucide icons through `setIcon` (`utils/icon-button.ts`), not emoji or text glyphs, so they match Obsidian and the theme (Ray found the mix of emoji and symbols ugly). Header and zoom buttons are icon-only with a tooltip, and the three header buttons sit together at the right end of the title row (they were spread across it); the review buttons keep a short label (Reviewed, Done, Archive); Edit/Preview is an icon (pencil / book). In these docs 🔀 means the shuffle icon and ⋯ the more icon
- ⋯ menu (Obsidian `Menu`): Mark as explored / unexplored and Maturity (checked level) for non-external notes, then Delete note. These were buttons until 2026-12-05; Ray uses neither maturity (no note has it) nor explored outside a few task notes, so they moved out of the row. Right-click on the node still has them
- 🔀 in the title row does what the toolbar's 🔀 does (a random note on this graph due for review), skipping the note shown, without marking it. Added because the full-screen panel on a phone hides the toolbar
- On a phone (Obsidian's `is-phone` body class) the panel covers the whole view instead of sitting beside the graph, and the resize handle is hidden: at half the screen the note was too narrow to read. ✕ returns to the graph. Tablets keep the side-by-side layout
- On a phone the panel opens in Preview, not Edit, and mounting the editor never leaves it focused: the focused editor opened the keyboard over the note as soon as a node was tapped. The keyboard appears only when the text is tapped

## Delete

- ⋯ → Delete note Uses `fileManager.promptForDeletion` (Obsidian's confirm, follows the "Confirm file deletion" setting), then `trashFile` if the file still exists. Deleting the selected note closes the panel and clears the selection

## Layout Forces

- Tuned by simulating Ray's 所有筆記 graph (2049 notes, 1893 links), measuring linked ÷ unlinked distance, nearest-neighbour-is-linked rate and overlaps. Weakening the charge made it worse; range, link length, link strength and collision are what help
- Charge `-spacing` (unlinked notes `-spacing × 0.3`, so they gather in a ring close around the graph instead of a wide one), `distanceMax` `spacing × 8`; link distance edge to edge: `spacing × 0.15` plus both dot radii (cards count `spacing × 0.075` each). A link shorter than its two dots made collision and link fight and flung a big hub's cluster (Readwise Highlights 彙整, 178 leaves) far off the graph; link strength = min(1, d3 default (1 / smaller degree) × linkPull multiplier), multiplier 2 at 100 %
- Gravity (`services/gravity-force.ts`): every unpinned node pulled toward the origin at 0.02 × alpha, so clusters with few links between them don't drift apart (force-graph's `center` force only shifts the whole graph)
- Collision (`services/collide-force.ts`): dots kept apart by radius + 8; off for cards (cardAvoid handles those). Pinned nodes do not move
- Links drawn 1 px on screen (2.2 px for the hovered / selected node's links); dots never smaller than 3 px radius on screen (hit area too)
- Default 所有筆記 results: linked ÷ unlinked distance 0.183 → 0.079, nearest neighbour linked 4 % → 15.5 %

## Layout Stability

- A rebuild with the same notes and links (same topology key) must not call `graphData()` (force-graph restarts the layout on every call); properties are copied onto the existing objects (`refreshInPlace`). Only topology changes, spacing changes, drags, cards, groups reheat

## Groups

- Saved per view as JSON under `canvasGroups`: `{ id, name, rule, include, exclude, color, center? }`. Earlier format `{name, folder}` / `{name, members}` is still read (→ folder / manual rule)
- Rule kinds: `folder` (subfolders included), `tag` (nested tags included; body and frontmatter `tags`/`tag`), `property` (one value; list properties match any item), `manual` (members = `include`). `include` adds notes, `exclude` removes rule matches. Frontier nodes are never members
- A note can be in several groups (nested folders, overlapping tags). No exclusive assignment
- Outline: convex hull of the members' shapes (dot circle / title box / expanded card) plus padding, rounded corners; bigger groups drawn first so nested ones sit on top. Label pill at the hull's top: `name · count`, text size fixed on screen × Text scale
- Forces (velocity, scaled by alpha × Group pull option; pinned nodes never move): members pulled to `center` if set, else to their centroid; non-members pushed out of the group circle (radius = 1.2 × members' RMS distance from their centroid + 40, not the farthest member: a few far members made the circle cover the graph and the layout blew up); groups sharing no member push apart. No teleporting
- Handles: the label pill, or within 8 screen px of the outline (inside stays empty canvas). Drag moves all members; on release members pinned before keep their new place (saved to `nodePositions`), the rest go back to the simulation, and `center` becomes the new spot. "Release position" clears `center`; right-click on empty canvas → "Release all fixed positions (n)" (shown when any note is pinned or any group has a center) clears all `nodePositions` and every group `center` at once; "Unpin members (n)" (shown when members have saved positions) drops their `nodePositions` entries so the forces place them again
- Click (no drag) on a label focuses the group: non-members fade to 0.15 (hovered node still shows), edges not inside the group fade, other outlines fade. Same label again, empty canvas click, or Escape clears it. Not saved
- Shift+drag on empty canvas = marquee batch selection (replaces it). Shift+drag on a node is still neighbor drag
- Rename / delete of notes and folders updates `include` / `exclude` and folder rules
- Creating a rule-based group that already exists is refused (Notice). By property creates one group per value present, skipping values that have one
- `showGroups` off hides outlines and turns the forces off; `groupStrength` 0–200 % (30 default, so links shape the layout more than groups)

## Note Review

- Built in since 2026-12-05; until then it was the separate Note Review plugin (`note-review`), reached through its `api`. Ray asked to merge it once the graph had become the main place to review. Rules live in this plugin's settings (Note review group): reviewed property, done property, interval in days, archive folder, included and excluded folders
- Candidate: inside an included folder (none set = whole vault), outside the excluded folders and the archive folder, not done (`<done property>: done`, case and spaces ignored), and the latest `reviewed` date (`YYYY-MM-DD…`, or a list) at least the interval ago, or none
- Settings carry over once: when this plugin's saved data has no review settings, `.obsidian/plugins/note-review/data.json` is read (old keys mapped) and saved here. Malformed values keep the defaults
- Outside the graph, kept from the old plugin with the same command ids under this plugin's id (hotkeys were moved): ribbon and command Open random note to review (whole vault, current tab); commands Mark reviewed / Done / Resume / Move to archive folder, each with an "and open next" variant except Resume; note header buttons only in the mobile app, and only 🔀 (opens another random note, skipping this one): the old 📦 / ✓✓ / 📅✓ header buttons were easy to tap by mistake and Ray did not use them on desktop either; file menu Mark reviewed, Mark as done ↔ Resume reviewing, Move to archive (hidden inside the archive)
- Archive: creates the folder when missing, keeps the file name and numbers it (`name 1.md`) when taken; a note already there is left with a notice
- 🔀 picks uniformly among this graph's nodes that are candidates, never frontier or external nodes; it selects the node, centers on it and opens the side panel, and remembers it as the note under review
- Done: the side panel's Done marks the note done; done notes are never candidates
- Side panel Reviewed / Done / Archive: on the note under review, the next random note opens (skipping the one just handled); otherwise only the action runs, and an archived selected note closes the panel
- Badge (dot mode only): gray for done nodes, otherwise blue for nodes reviewed within the interval; recomputed on every data update and on metadata changes of notes on the graph

## Context Menu

- Node menu kept short (Ray): no Open in new tab, no batch selection entry (Shift+Enter remains); the 4 maturity levels sit in a Set maturity › submenu that opens on hover, to the left when there is no room on the right

## Hover Preview

- The plugin registers hover link source `graph-review` ("Graph Review", `defaultMod: true`); Page preview settings decide whether Ctrl/Cmd is required
- Hovering a node triggers `hover-link` with `targetEl: null`, `linktext` = node path — same flow as the core graph. Leaving the node sets the popover off-target (`onTarget = false; transition()`); re-hovering the same node while its popover is shown keeps it
- Page preview ignores a Mod press after hover when `targetEl` is null, so the view re-triggers on a Ctrl/Cmd keydown (not auto-repeat) while a node is hovered, with a copy of the last pointer event carrying the modifier
- Frontier nodes have no preview

## Side Panel

- The "explored" badge pill is not shown in the side panel — the toggle button alone indicates explored state
- Internal links navigate in-panel when the target is a node in the current graph; otherwise they open in a new tab
- Middle-click on links always opens in a new tab
- Edit mode mounts Obsidian's internal markdown embed (`app.embedRegistry.getEmbedCreator`, same editor as Canvas file cards). Internal API: guarded at runtime; when missing, the Edit button is hidden and the panel stays read-only
- The editor sets `useLocalPropertiesFoldState = true` so properties follow the note's own fold state (expanded unless folded in the note), not Obsidian's shared embed state that starts collapsed
- The panel opens in edit mode by default; edit/preview mode is sticky across node selections until toggled
- Pending edits are flushed (`save(text, true)`, debounce cancelled) before the editor is unloaded on node switch, close, or view unload — no edits lost to the embed's 2 s save debounce
- View keyboard shortcuts are ignored when the event target is inside the side panel

## Link Visibility

- Links are drawn stronger than upstream so relations read at a glance: normal 1.2 px at 35% (dark) / 30% (light) opacity, external 0.8 px, highlighted (hovered/selected node) 2.5 px at 85% / 70%, role-colored links 45–50%, frontier dashes 1 px at 40–45%
