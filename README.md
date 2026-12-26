# Bookworm

[![Build and deploy Bookworm](https://github.com/resarytrew/bookworm/actions/workflows/pages.yml/badge.svg)](https://github.com/resarytrew/bookworm/actions/workflows/pages.yml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-417e38)](https://nodejs.org/)
[![Open Bookworm](https://img.shields.io/badge/Open_Bookworm-GitHub_Pages-895b34)](https://resarytrew.github.io/bookworm/)

Bookworm turns a PDF into a three-dimensional book you can open, leaf through, and annotate. The page bends where you pick it up, the stack shifts as you read, and a ribbon marks your place.

**[Open Bookworm in your browser](https://resarytrew.github.io/bookworm/)** · [Build history](https://github.com/resarytrew/bookworm/actions) · [Report an issue](https://github.com/resarytrew/bookworm/issues)

![Bookworm displaying a PDF on a wooden desk under warm lamplight](docs/reader.jpg)

## Your first book

1. Open the [live reader](https://resarytrew.github.io/bookworm/) in a browser with WebGL 2 enabled. The interface is currently in Russian.
2. Drop a PDF onto the shelf or choose **Выбрать PDF**. To explore without a file, choose **Поставить на полку демо-книгу**.
3. Select **Открыть книгу** to start reading. Drag an outer corner or use the arrow keys to turn a page.
4. Press **H** and move over a word to preview the selection. Click to highlight it or drag across several lines. Press **V** to return to the hand tool.

## Reading and annotation

- **Paper and light.** Choose a paper tone, change the desk surface, and adjust the angle and warmth of the light. The 3D view preserves the original PDF layout.
- **Two reading modes.** Switch to reflowed text for adjustable type, line spacing, and line length. Scans without a text layer retain their page images and support freehand marks.
- **Tools.** Highlight, underline, sketch, erase, or leave a note in the margin. The reader tracks the selected word as you zoom. Tool sounds and page sounds have separate controls.
- **Navigation.** Search the text, follow the PDF outline when available, and revisit bookmarks and annotations.

| Action | Shortcut |
| --- | --- |
| Turn a page | ← / → |
| Hand, highlighter, underline | V / H / U |
| Pen, pencil, eraser | P / G / E |
| Note, bookmark | N / B |
| Zoom in, zoom out, reset | + / − / 0 |
| Toggle text view | T |
| Search | Ctrl or Cmd + F |
| Undo / redo | Ctrl or Cmd + Z / Shift + Ctrl or Cmd + Z |

## Where your books live

| Edition | Storage | Scope |
| --- | --- | --- |
| [GitHub Pages](https://resarytrew.github.io/bookworm/) | IndexedDB for PDFs and annotations, local storage for preferences | Current browser profile |
| Local development | PGlite in `.folio-db/` by default | Local Next.js server |
| Self-hosted server | PostgreSQL via `DATABASE_URL` | Devices linked with the same library code |

The hosted reader processes your PDF in the browser. Keep the original file. Clearing site data, using a temporary profile, or browser storage eviction can remove the local library. The import limit is **120 MB per PDF**, subject to available browser storage.

## Development

Use Node.js 24 and npm. The install step copies the worker, fonts, character maps, and WebAssembly files from the locked PDF.js package.

```sh
git clone https://github.com/resarytrew/bookworm.git
cd bookworm
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The development server creates the embedded database on first use. To run the server edition in production, set `DATABASE_URL` to a PostgreSQL connection string, apply [the SQL migration](drizzle/0000_initial.sql) to an empty database, then run `npm run build` and `npm start`. Treat library codes as private access credentials.

| Command | Purpose |
| --- | --- |
| `npm test` | Run annotation geometry and word selection tests |
| `npm run typecheck` | Check TypeScript types |
| `npm run build:pages` | Export the static reader to `site/out/` |
| `npm run build` | Build the Next.js server edition |

## Deployment

The [Pages workflow](.github/workflows/pages.yml) runs tests, type checks, and a static build for pull requests and pushes to `main`. Successful pushes publish the build to GitHub Pages. Maintainers can also run the workflow manually from the Actions tab.

For a fork, choose **Settings → Pages → GitHub Actions**. The workflow derives the base path from the repository name. For a domain served at the root, set `BOOKWORM_BASE_PATH` to an empty string during the build.

## Architecture

[Three.js](https://threejs.org/) renders the [book and desk](src/lib/three/). [PDF.js](https://mozilla.github.io/pdf.js/) supplies page images and text coordinates. The [React reader](src/components/reader/) shares the same tools across both editions. The [static entry points](site/app/) use [IndexedDB](src/lib/client/browser.ts), while the [server routes](src/app/api/) use Drizzle and PostgreSQL.
