---
title: Usage
nav_order: 2
---

# Usage

## Getting started

1. Open or create an **Obsidian Base** in your vault
2. In the Base view selector, choose **Graph Review**
3. The graph renders all notes matched by the Base query
4. Click a node to select it and open the side panel

## Interacting with the graph

### Mouse

| Action                 | Effect                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Click node             | Select node and fade everything except it and its linked notes; the side panel follows it only when already open |
| Ctrl/Cmd + hover       | Page preview of the note (also: hover, then press Ctrl/Cmd)                                                      |
| Double-click node      | Expand the note into an editable card on the graph (again to collapse)                                           |
| Right-click node       | Context menu (open in side panel, new linked note, expand card, explored toggle, set maturity ›, copy wikilink)  |
| Right-click background | **New note** at that spot                                                                                        |
| Drag node              | Reposition it in the graph (position is saved and restored on reopen)                                            |
| Shift+drag node        | Move the node and all its direct neighbors as a group                                                            |
| Shift+drag background  | Select the notes inside the rectangle (batch selection)                                                          |
| Scroll wheel           | Zoom in/out                                                                                                      |
| Click background       | Deselect node, close side panel                                                                                  |
| Reopen view            | Returns to the last zoom, position and selected note (with its side panel)                                       |
| Panel toggle           | Button beside the left panel hides/shows controls + minimap (remembered per view)                                |

On a Mac trackpad, right-click is a two-finger click (or Ctrl+click). On a phone or tablet, long-press (about half a second, without moving) instead. Both open the same menus.

### Keyboard

| Key             | Effect                                                |
| --------------- | ----------------------------------------------------- |
| Tab / Shift+Tab | Focus next / previous node                            |
| Arrow keys      | Navigate to an adjacent node in the pressed direction |
| Enter           | Select the focused node (opens side panel)            |
| Shift+Enter     | Add/remove focused node from batch selection          |
| Escape          | Clear focus, close side panel, clear batch selection  |

## Controls panel

The controls panel (top-left) provides:

- **Search** — real-time name search; matching nodes stay visible, others dim
- **Stats** — total nodes, links, explored count, frontier count
- **Progress bar** — exploration coverage percentage
- **Confidence distribution** — colored dots showing the breakdown of confidence levels
- **Maturity distribution** — colored dots showing the breakdown of maturity levels and graduated count
- **Sliders** — node spacing (200–5000), link pull (0–300%, how tightly linked notes cluster), node size and text size (20–300%, default 100%) and card text size, all saved per view; **Reset** puts them back to their defaults
- **Filter buttons** — show All, Explored only, or New (unexplored) only
- **Batch actions** — appears when nodes are batch-selected; toggle explored status, set maturity, or group them

Click the panel header to collapse/expand it.

## Note cards

Double-click a node (or right-click → **Expand as card**) to open the note as a card on the graph, with Obsidian's editor inside: live preview, properties and hotkeys work, edits save automatically.

- Cards scale with the zoom, like Canvas cards, and follow their node.
- Other nodes move out of the way of a card.
- Drag the card header to move it (the node is pinned there); drag the bottom-right corner to resize.
- **◨** moves the note to the side panel (the card collapses), **✕** collapses the card. To open the note in a tab, open it in the side panel and click its title.
- Expanded cards and their sizes are remembered per view.
- The **Card** slider in the left panel sets the text size inside cards (8–40 px, default 24 at zoom 1), saved per view.

## Side panel

The header shows the note's folder (click it to copy the full path) and badges such as tags, explored and maturity. Below are the **Edit / Preview** toggle (pencil / book icon) and the review buttons. **🔀** skips to another random note due for review without marking this one. **⋯** next to ✕ has Mark as explored, Maturity and Delete note.

Open it by clicking the selected node again (a separate click, not a double-click) or with right-click → **Open in side panel**. While it is open, clicking another node shows that note; close it with ✕ or by clicking the background. Whether it is open is remembered per view.

On a phone the panel covers the whole graph so the note is readable; tap ✕ to go back to the graph. It opens in Preview there, so the keyboard stays closed; tap the pencil icon and then the text to edit.

## Title boxes

Click the rectangle icon under the zoom buttons (or set **Show nodes as → Title boxes** in the view options) to draw each note as a box with its title instead of a dot. The Text size slider sets the box text size; long titles wrap to two lines and end with "…". The border follows the node color (green when explored). The layout stays the same as with dots: boxes go to the most important notes first (the one you hover or select, index notes, its neighbors, then the best linked), and notes with no room for a box stay dots. Zoom in to see more titles. Click **•** to go back to dots; the choice is saved per view.

## New notes from the graph

- Right-click empty canvas → **New note**: asks for a name, creates the note where you clicked (its position is pinned) and opens it in the side panel.
- Select a note and click the **+** under it, or right-click a node → **New linked note**: same, and adds a link to the new note on a new line at the end of the clicked note.
- Folder: the base file's `newNoteFolder` key, else the folder of its only `file.inFolder("…")` filter, else Obsidian's default location for new notes. A base embedded in a note uses the default location.
- The same folder rule applies to the **New** button of any base (tables, cards and other views too): the new note is moved into the base's folder right after it is created.
- A note the base filters out is created but does not appear in the graph.

To compare two notes, right-click another node → **Open below in side panel**: it opens with its own editor in the lower half of the panel. Drag the bar between them to change the split; ✕ on the lower note closes it. The lower note is remembered with the panel. Clicking a node switches the note that last had the cursor (marked with an accent bar on its header), so click into the lower note first to switch it.

When a node is selected, the right-side panel shows:

- **Title** (click to open note in a new tab)
- **Badges** for wiki role, confidence level, graduated notes count, tags, and external/frontier status
- **Action buttons**: toggle explored status, set maturity level (color-coded dropdown), edit/preview toggle, copy path (vault-relative), delete (asks first if Obsidian's "Confirm file deletion" is on; goes to your trash setting)
- **Full rendered note content** with working links

### Editing in the panel

The panel opens in edit mode: the content area is Obsidian's own editor (the same one Canvas uses for file cards): live preview, properties, inline title, hotkeys and commands all work. Edits save automatically. Click the book icon (Preview) for the rendered, read-only view (in-panel link navigation works there), and the pencil icon (Edit) to return.

The mode sticks while you click through nodes, so you can edit several notes in a row. Pending edits are written before the panel switches to another note or closes. Graph keyboard shortcuts (Tab, Enter, arrows, Escape) are ignored while the cursor is in the panel.

The editor relies on an internal Obsidian API. If a future Obsidian version removes it, the Edit button disappears and the panel stays read-only.

The maturity dropdown is color-coded to match the current level (green=mature, blue=substantial, yellow=draft, orange=stub). Changes are applied immediately to the note's frontmatter.

Internal links within the side panel navigate in-panel if the target is in the graph, or open in a new tab otherwise. Middle-click always opens in a new tab.

The panel is resizable by dragging its left border.

## Zoom controls and legend

The vertical button stack on the right provides:

- **+** Zoom in
- **−** Zoom out
- **Fit** Zoom to fit all nodes on screen
- **Reset** Reset view and zoom

Below the zoom controls, a **legend toggle button** (◣) shows/hides the color legend. The legend displays:

- **Color section** — what the node fill color means in the current color-by mode
    - When coloring by another property (for example `status`), it lists every value with its color and note count. Colors follow the sorted values, so they do not change when notes are added or removed
- **Node style section** — green border = explored, hollow = unexplored, purple dot = graduated notes

## Node visualization

### Shapes

Nodes have different shapes based on their wiki role:

| Shape   | Wiki role         |
| ------- | ----------------- |
| Circle  | Article (default) |
| Diamond | Index             |
| Square  | Log               |
| Hexagon | Source summary    |

### Node style

Nodes use a combination of fill and border to convey explored status:

| Style                         | Meaning                                        |
| ----------------------------- | ---------------------------------------------- |
| Solid fill + green border     | Explored — note has been reviewed              |
| Hollow (faint fill + outline) | Unexplored — not yet reviewed                  |
| Purple dot (top-right)        | Has graduated permanent notes                  |
| Dashed outline (red, faint)   | Frontier — unresolved link, note doesn't exist |
| Dashed outline (gray, faint)  | External — linked but outside the Base filter  |

### Color modes

Nodes can be colored by different properties (configurable in view options):

| Mode             | Description                                                         |
| ---------------- | ------------------------------------------------------------------- |
| Explored status  | Green (explored) vs gray (unexplored)                               |
| Confidence level | Green (high), yellow (medium), orange (low), red (uncertain)        |
| Maturity level   | Green (mature), blue (substantial), yellow (draft), orange (stub)   |
| Wiki role        | Blue (article), purple (index), teal (log), yellow (source summary) |
| Creation date    | Green (recent) to gray (older)                                      |
| First tag        | Cycling color palette                                               |
| Custom property  | Any frontmatter property, auto-colored                              |

### Size modes

| Mode             | Description                            |
| ---------------- | -------------------------------------- |
| Connection count | Larger nodes have more links (default) |
| Uniform          | All nodes the same size                |

## Node position persistence

When you drag a node to reposition it, the position is saved in the view's configuration. Reopening the view restores all dragged nodes to their saved positions. Nodes you haven't dragged are positioned by the force simulation as usual.

**Shift+drag** moves a node and all its direct neighbors as a group, maintaining their relative positions. On release, the main node stays pinned. Neighbors that were already pinned update their saved positions; unpinned neighbors are released back to the force simulation.

Saved positions are keyed by file path. If a note is renamed, moved, or deleted, its stale position entry is automatically cleaned up on the next graph load.

## Note review

The graph can walk you through notes due for review:

- **🔀** in the zoom controls picks a random note on this graph that is due for review, selects it, moves the camera to it and opens it in the side panel.
- In the side panel, **Reviewed** writes today's date to the note, **Done** keeps the note where it is but takes it out of the review for good, and **Archive** moves it to the archive folder. For a note the 🔀 button picked, the next note opens right after; for any other note only the action runs.
- Notes reviewed within the interval show a small blue check badge at the bottom right of their dot, done notes a gray one; notes without a badge are due.

Which notes are due is set in **Settings → Graph Review → Note review**: the reviewed and done properties, the interval in days, the archive folder, and the folders to include (empty = whole vault) and exclude. The archive folder is never reviewed.

Review also works outside the graph:

- **Open random note to review** (ribbon 🔀 and command) opens a due note from the whole vault.
- Commands to mark the current note reviewed, done, resumed or archived, each with an "and open next" variant.
- Buttons at the top right of every note (📦 archive, ✓✓ done, 📅✓ reviewed) and the same actions in a note's file menu. On a note the random review opened, the header buttons also open the next one. In the mobile app the top right shows only 🔀 (open another random note), so the state buttons can't be tapped by mistake; use the file menu or commands there.

This replaces the separate Note Review plugin; its settings are imported the first time.

## Frontier nodes

Frontier nodes represent unresolved links — references to notes that don't exist yet. They appear as dashed, semi-transparent red nodes. Enable them via the view option **Show frontier nodes (unresolved links)**.

## External nodes

External nodes are notes linked from within the Base but not matching the Base query themselves. Enable them via **Show linked notes outside the base**. They appear with a dashed outline in muted colors.

**Selected note's neighbors.** With **Show linked notes outside the base for the selected note** (on by default), clicking a node also reveals the notes it links to or is linked from that the Base filter excludes — for example the finished tasks of an open epic. They appear as external nodes, keep their frontmatter (so color-by-property applies), and start next to the selected node. Click one to walk further; click the background to hide them again. Edges follow **Draw edges from**.

## Edge source

The view option **Draw edges from** picks which links become edges:

- **All links** (default) — every link, as in the core graph.
- **Frontmatter links only** — links declared in properties (e.g. `grounds: "[[Target]]"`). Use it when properties are your typed relations and body links are prose citations.
- **Body links only** — links and embeds in the note body.

Frontier nodes follow the same choice. External nodes appear only if a kept edge reaches them.

## Groups

Draw an outline around related notes. A note can be in several groups, so a subfolder group sits inside its parent folder's group.

- **Right-click empty canvas → New group**: _From folder…_, _From tag…_ (nested tags included), or _By property value…_ (one group per value, e.g. one per `status`).
- **Manual groups**: Shift+drag on empty canvas to select notes, then _Group…_ in the batch bar (or right-click → _Group N selected…_).
- **Right-click a node → Groups**: add it to a group or take it out (a folder or tag group remembers the exception).
- **Click a group label or its outline** to fade every note outside the group; click it again, click empty canvas, or press Escape to show all.
- **Drag a group by its label or outline** to move it. Notes you had pinned stay where you drop them; the rest settle around the new spot.
- **Right-click a group label**: rename, color, select members, zoom to group, unpin members (lets pinned notes move again), release position, remove group (notes are kept).
- **Right-click empty canvas → Release all fixed positions**: unpins every note and releases every group's position at once, so the layout starts fresh.
- The legend lists the groups; click one to zoom to it.
- View options: _Show groups_, _Group pull (%)_ (how strongly members stay together; default 30, 0 = off).

## Batch operations

1. Press **Shift+Enter** on a focused node
2. Repeat to select multiple nodes
3. Use the **Toggle explored** button to flip all their explored statuses at once
4. Use the **Set maturity** dropdown to assign a maturity level to all selected nodes
5. Press **Escape** to clear the batch selection

## Exploration tracking

The plugin tracks which notes you've explored via a frontmatter property (default: `explored`). Notes without this property are considered unexplored.

- Toggle a note's explored status via the side panel button or context menu
- The progress bar and stats update in real-time
- Filter the graph to show only explored or unexplored notes
- Explored nodes display a green border in the graph; unexplored nodes appear hollow

## Maturity tracking

The plugin reads and writes a maturity level frontmatter property (default: `maturity`). Set maturity via:

- **Side panel dropdown** — color-coded selector in the action buttons row
- **Context menu** — right-click a node → **Set maturity ›** and pick a level
- **Batch actions** — set maturity on all selected nodes at once

Maturity levels: `stub`, `draft`, `substantial`, `mature`. Setting "No maturity" removes the property from frontmatter.
