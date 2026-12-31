# mono

**mono** is a fast, keyboard-first utility app for everyday dev work — JSON inspection, API helpers, image tools, Expo assets, and more. Most tools run entirely in your browser; Mock API endpoints and one-time transfers use short-lived server storage.

<p align="center">
  <img src="public/logo.svg" alt="mono" width="48" height="48" />
</p>

[Open Mono in your browser](https://mono.monilmehta.com/) · [Try the JSON formatter](https://mono.monilmehta.com/?tool=json)

## Product tour

[![Watch the Mono product tour](docs/mono-product-tour-poster.png)](docs/mono-product-tour.mp4)

[Watch the 24-second product walkthrough →](docs/mono-product-tour.mp4)

## Why mono

- **24 tools, one place** — format JSON, edit Markdown, decode JWTs, convert CSV, transfer files and text, generate types and mock endpoints, inspect diagnostics, build deep links, and more
- **Keyboard-first** — jump anywhere with `⌘K`, cycle tools with `⌘]` / `⌘[`
- **Private by design** — no accounts; processing stays client-side except when you use Transfer or create a Mock API endpoint
- **Built for real payloads** — debounced parsing, paginated tree views, and drag-and-drop for large JSON and images

## Quick start

```bash
yarn install
yarn dev
```

Open [http://localhost:3000](http://localhost:3000). The task board opens on a fresh visit. Open [Toolbox](http://localhost:3000/?tool=toolbox) to paste text or drop a file into a matching tool. The [task board](http://localhost:3000/?tool=tasks) also has a direct link. Old links to `/?tool=paste` still open Toolbox.

```bash
yarn build    # production build
yarn start    # run production server
yarn test     # unit tests
```

### Workspace

Paste text or an image into the empty Toolbox input to open the matching tool. You can also drop a file, choose a destination for text, or type and press Enter. Pin a tool in Toolbox, its sidebar category or its toolbar. Pinned tools get shortcuts in the sidebar and command palette and remain in their categories. Mono follows your system theme until you click the sun or moon in the sidebar.

Mono opens on your Desk. A strip of pixel art across the top is new each day, with a sun that moves as the day passes. Below it are Today, the time (click to copy Unix seconds), your tasks and your recent work.

Colour means the same thing on every page. Red is Today, yellow is Next and periwinkle is Later. Lilac is data and text, sky is build and share, pink is design and mint is utilities. The shared colours are at the top of `app/globals.css`.

Paste text or drop a file on the Desk and it joins your recent work. Press Enter or click to open it in the matching tool. JSON you open or edit, comparisons and anything you send from the Toolbox are left there too. Edits go back to the card you opened. If you replace its text with something else, the card stays as it was. Mono keeps the latest 30 for a week. Pin one to keep it. Undo brings back what you just removed. Recent work stays in your browser. Text that looks like it holds a password, token or cookie is never written to storage and disappears on reload. Text over 256 KB opens in its tool without a card.

Type a task and press Enter, or Shift + Enter for a new line. Paste or drop an image to attach it. P0 puts a task in Today, which holds three. P1 is Next and P2 is Later. Click a task to edit it or send a copy to a matching tool. Finished tasks are stamped and filed, archived ones are folded away, and deleted ones go through the shredder. All three stay in the tray along the bottom, where you can restore them, and Undo takes back what you just did. With reduced motion turned on, tasks move without any of this. A task you are still writing is kept while you use another tool.

Open [GitHub inbox](http://localhost:3000/?tool=github) from the sidebar to pin your own open pull requests, review requests, assignments and issues. Choose a source, repository and priority, then pin one or several results. Mono keeps the optional personal access token in memory until you disconnect or reload. Pinning creates a local task with a link back to GitHub. While you are connected, a card on the Desk lists your review requests and open pull requests. After a reload, the same card is where you reconnect.

### Deep links

Switch tools via URL:

```
/?tool=jwt
/?tool=csv
/?tool=image
/?tool=qr
/?tool=text
```

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `⌘K` / `⌘/` | Open command palette |
| `⌘]` / `⌘[` | Next / previous tool |
| `⌘F` | Find text in JSON or search the tree |
| `⌘Enter` | Format or repair JSON in place in JSON Formatter |
| `↑` `↓` `Enter` | Navigate & select in palette |

## Tools

### Data & text
| Tool | Description |
|---|---|
| **JSON Formatter** | Paste to repair and format in place, undo, minify, query, transform, and explore JSON in a tree or table |
| **JSON Editor** | Edit multiple documents, search, fold, jump through an outline and undo changes per document |
| **Markdown** | Write, preview, and read with local autosave for your main draft |
| **Diff** | Compare two texts or JSON documents |
| **CSV** | Convert between CSV, TSV, JSON, and Markdown tables |
| **Text tools** | Convert case, trim, sort, remove duplicate lines, and count words and bytes |

### Build & share
| Tool | Description |
|---|---|
| **Schema & Mocks** | Generate TypeScript, Zod, mock data, factories, or MSW handlers |
| **cURL** | Convert cURL to code or run a request in the browser |
| **Mock API** | Generate a temporary endpoint with custom GET, POST, and PATCH responses |
| **Transfer** | Send text or files with an expiring code |
| **Deep Link** | Build Expo and universal links and send them to the QR generator |

### Design
| Tool | Description |
|---|---|
| **Image converter** | Resize, compress, trace, export, and extract palettes |
| **Fluid type** | Generate responsive CSS with `clamp()` |
| **SVG** | Preview, minify, and export React or React Native JSX |
| **BlurHash** | Generate BlurHash, ThumbHash, and Expo snippets |
| **App Assets** | Create an icon, adaptive icon, splash, and favicon from one logo |
| **Color** | Convert Hex, RGB, and HSL and generate tints and shades |

### Utilities
| Tool | Description |
|---|---|
| **File checksum** | Calculate and compare SHA digests |
| **Encode & Auth** | Convert Base64, decode JWTs, and generate UUIDs |
| **URL** | Encode, decode, parse, and send links to the QR generator |
| **Timestamp** | Convert Unix and ISO dates and view local time |
| **Regex** | Test patterns with live match highlighting |
| **Logs & Traces** | Inspect logs and clean up stack traces |
| **QR code** | Generate and download PNG or SVG codes for text and links locally |

## Tech stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Framer Motion

## Project layout

```
app/                  Next.js app router, layout, styles
components/
  app-shell.tsx       Sidebar, header, routing
  command-palette.tsx ⌘K search
  tools/              One file per tool
lib/
  tools-registry.ts   Tool metadata & categories
  json-utils.ts       JSON parse, stats, tree delete
  …                   Per-domain helpers (csv, curl, log, stack, etc.)
public/               Logo, favicons
```

## Adding a tool

1. Create `components/tools/my-tool.tsx` — use `ToolCard`, `ToolTextarea`, `ToolBar`, `EmptyState` from `components/tool-card.tsx`
2. Register in `lib/tools-registry.ts` (`ToolId` + `TOOLS` entry)
3. Wire in `components/app-shell.tsx` → `TOOL_COMPONENTS`
4. Add its Toolbox illustration in `components/tool-art.tsx`

The sidebar, palette, and shortcuts pick it up automatically.

## Privacy

Most processing runs in your browser. The Transfer tool uploads its selected text or file to private storage; its one-time code expires after 10 minutes, downloaded files are deleted immediately, and unclaimed files are removed by daily cleanup. Transfers are encrypted in transit but are not end-to-end encrypted. Mock API response bodies are stored in Redis for four hours, so they should not contain secrets. In production, [Vercel Analytics](https://vercel.com/analytics) records page views only.

## License

Private — see repository owner for usage terms.
