# Plan: any Bases property drives color, size and a ring (done 2026-12-11, checked in Obsidian by Ray)

## Goal

One graph view shows several dimensions of a note at once, each driven by a Base property of the user's choice, formulas included. The plugin stays generic: what a value means (urgent, waiting, blocked) is decided by the Base's formulas, not by the plugin.

## Changes

- **Value reading**: nodes built from Base entries carry a reader for `BasesEntry.getValue(propertyId)`, memoized per node (paint runs every frame; formulas must not be re-evaluated each time). Snapshot per value: text (null when empty/null), number (when the text parses as a finite number), truthy (`Value.isTruthy()`). External and frontier nodes have no reader: no value.
- **Color**: `Color property name` also accepts a property id (`note.x`, `formula.x`, `file.x`); then the value's text colors the node, same palette and legend as today. A plain name keeps reading frontmatter.
- **Size**: `Size nodes by` gains `Property…` with a property picker (`sizeProperty`). Numbers scale between the graph's min and max like the existing frontmatter path; non-numbers get the default size. Text levels (P0–P3) are mapped to numbers by a formula in the Base.
- **Ring**: new `Ring nodes where` property picker (`ringProperty`). Nodes whose value is truthy get a solid ring in the outermost slot (after batch selection), dots and title boxes alike. Legend: a Node style row naming the property, with the count.
- **Docs**: Business Rules (ring slot order, property ids), `docs/configuration.md`, README feature list, history.

## Not doing

- Task-specific logic of any kind.
- Shapes, dashed "blocked" styling, user-chosen ring colors.

## Verification

- Specs for the value snapshot/reader and for size and ring resolution.
- `bun run tsc`, `bun run lint`, `bun test`, `bun run build`.
- Manual in Obsidian: a Base with a numeric formula for size and a boolean formula for the ring.
