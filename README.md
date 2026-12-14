# Grid Overlay

A Chrome extension (Manifest V3) that draws layout guides, rulers and spacing measurements on top of any web page, so you can check a design against its grid without leaving the browser.

## Purpose

Built for day-to-day web and email QA: checking that a landing page or email template sits on its column grid, that spacing between elements is consistent, and that edges line up — directly on the live page, without screenshots or a design tool.

- **Layouts:** None, Center line only, Email 600 / 660 (and 660 two-column), Mobile 375, Web 1200 / 1440, or a custom width
- **Rulers and guides:** drag guides out of the top or left ruler, Photoshop-style; guides snap to text, images and color edges
- **Distances:** the gap between every pair of neighboring guides is shown automatically
- **Measure tool:** drag to measure any distance on the page
- **Spacing scan:** measures the space above, below and beside the element under the mouse
- **Baseline grid:** 4 or 8 px
- **Saved guides:** save, load, export and import named sets of guides

It only draws inside the page itself (not the tabs or address bar).

## Inspiration

The rulers and draggable guides were inspired by [tgohn/chrome-ruler](https://github.com/tgohn/chrome-ruler), and by the guides in Photoshop and Figma. Grid Overlay adds layout presets, snapping to what is actually drawn on screen, and automatic distances between guides.

## Install

**Download:** [github.com/kestradacitem/grid-overlay](https://github.com/kestradacitem/grid-overlay) · [direct ZIP](https://github.com/kestradacitem/grid-overlay/archive/refs/heads/main.zip)

1. Download the ZIP above (or clone this repository) and unzip it somewhere permanent.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository folder.
4. Pin Grid Overlay from the puzzle icon, then reload any open tabs.

## Shortcuts

`⌃` = Control, `⇧` = Shift (click the page first)

| Keys | Action |
|---|---|
| ⌃⇧G | Show / hide |
| ⌃⇧L | Next layout |
| ⌃⇧R | Rulers on / off |
| ⌃⇧M | Measure tool (⇧ = straight line, Esc = exit) |
| ⌃⇧S | Measure spacing at the mouse |
| ⌃⇧[ / ⌃⇧] | Narrower / wider measuring band |
| ⌃⇧H | Horizontal line follows the mouse |
| ⌃⇧E | Edge lines across the page |
| ⌃⇧P / ⌃⇧V | Guide at the mouse, horizontal / vertical |
| ⌃⇧Z / ⌃⇧K | Undo last guide / clear all |
| ⌃⇧B | Baseline grid off / 4 / 8 |
| ⌃⇧ arrows | Nudge the grid 1 px / 10 px; ⌃⇧0 resets |

Hold ⌥ (Option) while dragging a guide to turn snapping off; drag a guide back onto a ruler to delete it. The toolbar icon opens settings for layout, custom widths, color and opacity.

## Saved guides

From the toolbar icon, under **Saved guides**:

- **Save:** stores the current ruler guides and layout under a name.
- **Load:** restores a saved set on any page, even after a reload.
- **Delete:** click twice to confirm.
- **Export… / Import…:** move sets between browsers or share them with a team as a `.json` file. Imported sets with the same name are renamed, never overwritten.

Vertical guides are saved relative to the layout's center line, so guides for a centered email line up again at a different window width.

Does not run on `chrome://` pages or the Chrome Web Store (browser restriction). If ⌃⇧G does nothing, set it at `chrome://extensions/shortcuts`.
