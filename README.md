[![Bookworm opens a physics textbook from the wooden shelf and turns its pages in 3D](docs/bookworm-preview.gif)](https://resarytrew.github.io/bookworm/)

# Bookworm

[![Build and deploy Bookworm](https://github.com/resarytrew/bookworm/actions/workflows/pages.yml/badge.svg)](https://github.com/resarytrew/bookworm/actions/workflows/pages.yml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-417e38)](https://nodejs.org/)
[![License MIT](https://img.shields.io/badge/License-MIT-d8bc7a)](LICENSE)
[![Open Bookworm](https://img.shields.io/badge/Open_Bookworm-GitHub_Pages-895b34)](https://resarytrew.github.io/bookworm/)

Bookworm turns a PDF, EPUB, FB2, TXT or CBZ file into a three-dimensional book you can open, leaf through, and annotate. The page bends where you pick it up, the stack shifts as you read, and a ribbon marks your place.

**Your book files stay on your devices.** Add the same file on another device to pick up where you left off with optional sync. [Why Bookworm keeps files local](#why-bookworm-keeps-files-local) · [Back up your library](#full-library-backup)

**[Open Bookworm in your browser](https://resarytrew.github.io/bookworm/)** · [Calibre, OPDS and collections](#sources-and-collections) · [Roadmap](#roadmap) · [Build history](https://github.com/resarytrew/bookworm/actions) · [Report an issue](https://github.com/resarytrew/bookworm/issues)

[Tom’s Hardware covered Bookworm](https://www.tomshardware.com/software/applications/open-source-web-app-turns-pdfs-and-epubs-into-3d-books-you-can-leaf-through-in-a-browser-bookworm-supports-annotations-bookmarks-and-encrypted-multi-device-sync) on December 27, 2026. Andrew Heinzman explores the page turns, lighting, reading shortcuts and options for syncing across devices.

## Watch the Bookworm demo

https://github.com/user-attachments/assets/a03b2edc-7f04-478e-ae2b-09d0d530532b

Follow a 189-page physics textbook from import to the next reading session. The demo uses the Russian interface and Russian captions. Unmute the player to hear the pages turn and the pen move across the paper.

| Time | In the demo |
| --- | --- |
| 0:00 | Import a PDF and adjust the library lamp |
| 0:16 | Turn pages and navigate by chapter |
| 0:29 | Highlight, underline and write a margin note |
| 0:48 | Bookmark a page and change the lighting |
| 1:09 | Export notes and switch to reading mode |
| 1:26 | Reopen the book at the saved spread |

## Your first book

1. Open the [live reader](https://resarytrew.github.io/bookworm/) in a browser with WebGL 2 enabled. Use the language menu on the shelf or in the reader settings to choose **English** (default), **Русский**, **Español**, **Deutsch**, **Italiano** or **Français**. Bookworm remembers the interface language in this browser. Your books, notes and reading position stay unchanged.
2. Drag [supported files](#supported-formats) onto the shelf or select **Choose books** (Выбрать книги). To explore without a file, choose **Add sample book** (Поставить на полку демо-книгу). The sample is in Russian when the interface is in Russian and in English otherwise.
3. Select **Open book** (Открыть книгу) to start reading. Drag a page sideways or use the arrow keys to turn it.
4. Press **H** and move over a word to preview the selection. Click to highlight it or drag across several lines. Press **V** to return to the hand tool.

## The classic library

![A physics textbook on the walnut shelf beside the brass lamp](docs/library.jpg)

- Browse the shelf with the arrow keys, scroll wheel or a swipe. Select a spine to bring the book forward, then click its cover or press **Enter** to open it. Switch to **List view** to scan titles and reading progress.
- Click the lamp or pull its brass chain to switch between warm light and a cool evening scene. On narrow screens, use the lamp button in the toolbar. The browser remembers your choice.
- Bookworm uses the original cover when available and creates a cloth binding with gold lettering otherwise.
- The shelf respects your system’s reduced motion preference and stops rendering when idle.

## Supported formats

Bookworm now opens EPUB, FB2, TXT and CBZ files alongside PDF. Existing PDFs, bookmarks and annotations stay in your library. You can open each format directly without converting the file first.

| Format | How it appears in the 3D reader |
| --- | --- |
| PDF | Pages retain their original layout, including diagrams, equations and scans. |
| EPUB | Chapters follow the reading order defined by the publisher. Bookworm typesets the text and places embedded illustrations on separate pages. |
| FB2 | Bookworm reads the title and author from the file, lays out the text and displays embedded illustrations on separate pages. |
| TXT | Bookworm paginates plain text and uses the filename as the title. Supported encodings include UTF-8, Windows-1251 and UTF-16 with a byte order mark. |
| CBZ | Each image becomes a page. Bookworm sorts filenames numerically, so `2.jpg` comes before `10.jpg`. |

The file size limit is **300 MB per book** (300 MiB, or 314,572,800 bytes). On phones and touch devices, Bookworm warns before importing files of 200 MiB or more because the browser may close the tab if memory runs low. Bookworm checks available browser storage when the browser supplies an estimate.

EPUB and CBZ archives can contain up to 12,000 entries and **1 GiB of uncompressed data**. Images are extracted one at a time on demand. Each image can be up to 64 MiB. The ZIP directory and each EPUB markup file can be up to 16 MiB each, with a 64 MiB total for markup read during pagination. Use DRM-free files. For password-protected PDFs, remove the password before importing.

### Import several books

Select multiple files with **Choose books** or **+**. You can also drop them together on the library. In browsers that support folder drops, drag a folder onto the shelf to include supported books from its subfolders. Select a shelf first to put the new books there.

Bookworm processes the queue one file at a time and shows progress for the batch and the current file. Identical files count as duplicates even after renaming. A match in the trash returns to the shelf. Two books with the same title but different contents can coexist.

An unreadable file leaves the rest of the queue running. **Stop queue** finishes the current book. **Retry skipped files** retries failed and canceled entries. Keep the tab open until the queue finishes.

## Sources and collections

Open **Sources** (Источники) in the library toolbar. On small screens, tap the tag icon and choose **Sources**. Choose a source below, select the books you want and press **Add**. Bookworm checks for duplicates in the [import queue](#import-several-books).

| Source | How to import books |
| --- | --- |
| **Folder** | Select a directory to check it and its subfolders for new and changed files. |
| **Calibre folder** | Select the root of your Calibre library. Bookworm imports titles, authors, series and tags from `metadata.opf`. **Read-only.** Bookworm never writes to Calibre. Later edits in Calibre do not update the title, tags or cover of an imported copy. |
| **Calibre server** | Enter the server address, such as `http://localhost:8080`, and choose **Connect**. Bookworm adds `/opds` to the address. This is a one-way import. Open the catalog again to browse changes. |
| **OPDS catalog** | Enter an OPDS 1.x (Atom) or 2.0 (JSON) feed URL and choose **Connect**. Browse sections and pages to find books. |

> **Network catalog limitations**
>
> | Requirement | What to check |
> | --- | --- |
> | Cross-origin access | When the server has a different origin, both the feed and book downloads need [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) headers that allow the Bookworm origin. Check `Access-Control-Allow-Origin` on your Calibre server or proxy. |
> | Access without signing in | Bookworm sends no credentials. A catalog or download that requires a password may return HTTP 401 or 403. |
> | HTTPS | An HTTPS page such as GitHub Pages can block an HTTP catalog or download as [mixed content](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Mixed_content). Use HTTPS for both, or run Bookworm locally on `http://localhost`. Browsers generally allow loopback addresses. |
>
> To diagnose a failure, open the browser console on the Bookworm page. Replace `YOUR_URL` in `fetch('YOUR_URL', { credentials: 'omit' }).then(r => console.log(r.status))` with the feed URL. Check the console for CORS or mixed content warnings. If the feed works but a book fails, check its direct download URL too.

**Linked folders** require a browser with a directory picker on HTTPS or localhost. Bookworm checks folders when the library opens, when you return to the tab and every minute while the library is visible. A badge shows how many files are waiting for review. Choose **Check now** to rescan or grant access again. Disconnecting a source keeps imported copies in your library.

Scans look for new paths or changes to a book file’s size or modification time. Editing only a separate `metadata.opf` does not trigger a new import. If you select a changed book for import, Bookworm checks its contents. Changed bytes create a separate book with its own progress and annotations. Keep the original file for sync.

When a Calibre book folder contains `metadata.opf` and multiple formats, Bookworm prefers EPUB, then FB2, PDF, CBZ and TXT. Choose **Folder** to see every supported file instead.

For each book selected from a network catalog, Bookworm downloads the first supported direct link.

### Organize your books

- **Edit one book.** Click the pencil on the shelf or in **List view**. Enter a series and volume number. Separate multiple collections, genres or tags with commas.
- **Edit several books.** In **Shelves**, click **Choose books**, select books or entire rows, then click **Collections** (Коллекции). You can also apply filters in **Collections** and choose **Edit books together** to update all matches.
- **Find a book.** Search by title, author, collection, series, genre or tag. Combine filters in **Collections** and click **Show books**. Selecting a series sorts its books by volume number.

Book details stay on the device and are included in [full library backups](#full-library-backup). Source addresses and folder permissions stay in the current browser profile. Reconnect sources after restoring to another device.

## Reading and annotation

![Bookworm displaying a PDF on a wooden desk under warm lamplight](docs/reader.jpg)

- **[The 3D book](#turning-pages-in-3d).** Lift a corner, drag a page across the binding or catch it mid-turn. Adjust the book’s tilt and lighting independently.
- **[Scans](#reading-scans).** Adjust the background and contrast of faded pages while retaining color in illustrations.
- **Two reading modes.** Switch to reflowed text for adjustable type, line spacing, and line length. Scans without a text layer retain their page images and support freehand marks.
- **Tools.** Highlight, underline, sketch, erase, or leave a note in the margin. Press **H** and move the mouse over the page to see the 3D highlighter in your chosen color.
- **[Note tabs](#note-tabs).** Click a colored tab on the edge of the book to jump straight to a note.
- **Sound.** Hover over the speaker to adjust the volume or click it to mute everything. [Customize individual sounds](#sound-controls) to keep the page rustle while silencing the pen.
- **Navigation.** Search selectable text, jump to chapters when available, and revisit bookmarks and annotations. For image-only pages, [recognize text locally](#reading-scans) or use the freehand tools.

| Action | Shortcut |
| --- | --- |
| Turn a page | ← / → |
| Hand, highlighter, underline | V / H / U |
| Pen, pencil, eraser | P / G / E |
| Note, bookmark | N / B |
| Toggle single-page focus | D |
| Fit the whole page to the screen in focus | W |
| Pin the current page, peek at the pinned page | F / hold Q |
| Return after a jump | R |
| Zoom in, zoom out, reset | + / − / 0 |
| Toggle text view | T |
| Open the book map | M |
| Search | Ctrl or Cmd + F |
| Undo / redo | Ctrl or Cmd + Z / Shift + Ctrl or Cmd + Z |

## Turning pages in 3D

Select the hand tool (**V**) and drag sideways from anywhere on a page, even when zoomed in. You can also click or tap the outer 30% of either page to turn it. Moving the pointer near an outer corner lifts it. You can catch a single page while it’s moving and pull it back. For instant turns, enable **Reduce motion**.

Each sheet has two sides. In a 34-page book, all 17 sheets start on the right, with just the inside cover on the left. Turn to pages 2–3 and one sheet rests on the left, leaving 16 on the right. For very thick books, Bookworm limits the total height of the stack while keeping both sides in proportion.

Open **Settings → Light & desk** to adjust **Book tilt** from 0° to 38°. The desk lamp stays centered over the spread by default. Enable **Follow the pointer** to aim it with your mouse. **Even lighting** keeps both pages evenly lit and ignores pointer movement.

Switch off **Flickering** to steady the candle and fireplace without changing page animations. **Reduce motion** automatically stops flickering. The reader remembers your choices for each book.

## Reading scans

Open **Search → Recognize scans → Recognition language**. Choose Spanish, German, Italian, French, Russian or English. The default **Russian and English** option processes both languages together and reuses scans from earlier versions. Bookworm remembers your choice for each book on this device, independently of the interface language.

Choose the visible pages or the entire book. Bookworm skips pages that already have text. Select **Minimize and read** or close Search to keep reading while recognition runs. The percentage on the Search button shows progress. To try a different language, stop the current job or wait for it to finish. Search, copying and PDF export use the selected language. Switch back to reuse earlier results.

Closing the book stops recognition. Each completed page is saved locally. After stopping or closing the book, reopen it in the same browser to search or copy saved text immediately. Choose **Entire book** again to process any remaining scans.

Use the highlighter or underline tool on the original page. For copying, open **Scanned text** in Search and drag over the words on the scan. **Copy** copies the selection or the full page if nothing is selected. Check the result against the image, especially for low contrast, handwriting and columns.

Tesseract.js uses up to three parallel browser workers, depending on device resources. The offline installation includes all six language models and the recognition engine (about 23 MB in total). Each worker loads only the selected models. Recognition leaves the file unchanged. Text layers are saved separately by language in IndexedDB on this device and removed when you delete the book or clear site data. They are excluded from sync and backups. If storage fills up, the reader warns you and keeps unsaved results in memory until you close the book.

Open **Settings → Reading → Enhance scans** (Настройки → Чтение → Улучшить сканы). Choose a paper swatch or use **Scan background** for a custom color. **Use paper color** returns to the selected swatch. Start at 120% contrast and raise it for faint print. A dark background switches to light ink.

**Preserve illustration colors** starts on. Bookworm estimates the paper tone and protects colorful regions. Pale artwork and strongly tinted paper can be hard to distinguish. Turn enhancement off to compare the original rendering. The filter applies to all rendered pages in this book, including covers, pages with OCR and image-only pages in text view. It runs before annotations and leaves the source file unchanged. The settings carry over to single-page focus.

### Export a searchable PDF

Open **Search → Download searchable PDF** (Поиск → Скачать PDF с текстовым слоем). Bookworm uses saved recognition results and processes any remaining scans before downloading the whole book. You can minimize Search and keep reading. Leave the book open until the download starts. **Stop** cancels the export and keeps completed OCR pages.

For PDFs, Bookworm adds invisible, selectable words over scans and leaves pages with existing text alone. For CBZ and other illustrated books, it renders each page as a JPEG and adds the text layer. Pages with no detected words remain visible. If the entire book has no readable text, there is no download. Open the downloaded file in a PDF viewer and use **Ctrl+F** or **⌘F** to check the result.

Export runs on this device and keeps the library original unchanged. The copy includes the page content and searchable text, excluding Bookworm notes and highlights. Treat the downloaded PDF as an unencrypted copy. Export assembles the complete PDF in memory, so large books may require more RAM than reading them.

## Note tabs

Press **N**, click a spot on the page, write a note and choose a color. When you save it, a matching tab with the page number appears on the edge of the book. Existing notes get tabs automatically, including separate tabs for notes on the same page.

Hover over a tab or focus it with **Tab** to preview the note. Click or tap it to open the page. The 3D reader briefly highlights the note. Press **R** to return to your previous page.

Tabs move from one edge to the other as you turn pages. On narrow screens, all tabs share the visible edge. Scroll along the tabs if they don't all fit. In single-page focus (**D**), use the tabs on the right to scroll directly to a note.

## Sound controls

The speaker in the upper-right corner works in both reading modes. Click or tap it to mute all sounds, including rain and fireplace ambience. Click again to restore your previous levels. Hover over the speaker or focus it with **Tab** to reveal the **Master volume** slider.

For individual controls, open **Lighting and settings → Sound and feedback** in the 3D book or **Font and color → Sound and feedback** in text view.

- **Book sounds** lets you adjust page turns and the sound of opening a book separately.
- **Tool sounds** gives the highlighter, underline tool, pen, pencil, eraser and notes their own volume sliders and mute buttons. Press the play button beside an effect to hear a sample.
- **Background sounds** lets you select rain, a fireplace or silence. Rain and fireplace each remember their own volume.

## Book map

Press **M** or tap the grid beside the progress slider. In text view the grid is beside the pin. The map keeps facing pages together and shows your marks. The filled page number identifies your reading position. The gold outline follows your selection.

Use **← / →** to select a page, **Page Up / Page Down** to browse groups of spreads, or **Home / End** to reach the first or last page. When available, the chapter and **My places** menus take you to a section or a marked page in the map.

Choose **Go here** or double-click a thumbnail to open that spread in the 3D book. To keep your current place, [pin a reference](#hold-a-page-with-a-virtual-finger) directly from the map or press **Esc** to close it.

## Hold a page with a virtual finger

Keep a map, glossary or figure close while reading another chapter. Press **F** on the reference page, then continue reading. **Hold Q** to see the reference and **release Q** to return. This works in both the 3D book and text view.

- **On a spread**, open **Contents and notes → Bookmarks** (Оглавление и заметки → Закладки) to choose the left or right page. Tap the pin beside any bookmark to hold it without jumping there.
- **On touchscreens**, tap the pin in the top bar to hold the current page. Tap the numbered pin to open it, then use **×** to close. **Esc** or leaving the window also closes the preview.
- **Inside the preview**, use **+**, **−** and the percentage button to zoom or reset. Scroll independently to inspect the page and its annotations. The zoom level stays with that pin until you change it or reload.
- **Go here** (Перейти сюда) moves your reading position. Use **R** to return after jumping to another spread. Simply peeking leaves progress, bookmarks and the return point alone.
- **F** replaces the pin. **Unpin** (Открепить) clears it. Each book has one temporary pin per browser tab. It survives a reload in that tab and stays out of cloud sync and JSON backups.

## Smart zoom

Select the hand tool (**V**) and double-click or double-tap inside a page, away from the outer edge. Bookworm uses nearby text and whitespace to find the column or figure under the pointer. On scans it looks for gaps in the page image. The original layout stays intact. Scroll, move two fingers together on the screen or drag an empty area of the desk to follow a column. Double-tap again or press **0** to reset. **Esc** resets zoom before leaving the reader when no panel or tool is active.

Dense layouts and low-contrast scans can fool the detector. Use **+**, **−** or pinch to adjust the view manually. Tap the outer edge of the sheet to turn pages.

### Focus mode

Choose **Single page** (Одна страница) or press **D** to read one page at a time with the original layout. Scroll with **↑ / ↓**, turn one page with **← / →**, zoom with **+ / −** (30% to 400%) and reset the scale with **0**. Press **W** or the **Fit the screen** button to show the whole page at once. The page stays fitted when the window size changes or the controls are hidden; **+**, **−** or **0** switch fitting off. **Esc** returns to the spread containing the current page. Each book remembers its zoom, fit and scroll position in this browser.

Press **N** and tap the page to write a note. Tap an existing note to edit or delete it. Highlights, underlines, drawings, the eraser and undo history are shared with the 3D book. Press **V** to return to the hand tool.

In either view, use **I** or the eye button to hide and restore the controls. The full-screen button appears in supported browsers. **Settings → Reduce motion** follows your system preference until you change it for the book. It switches the 3D reader to instant page turns and stops the corner lift and flickering light. Audio settings remain shared.

After jumping from a search result, contents entry or internal PDF link, use **Back to where I was reading** or **R**.

## Back up and restore reading progress

> | | [`.bookworm` archive](#full-library-backup) | [JSON export](#portable-backups) |
> | --- | --- | --- |
> | Book files | Included | Keep the original file separately |
> | Encryption | AES-256-GCM with a password | **Unencrypted.** Store privately. |
> | Password recovery | **None** | No password |
> | Scope | All shelves in the current profile on this device | One book’s progress and annotations |
> | Multiple devices | Back up each device with unique files or local details | Export each book on each device with unique changes |
>
> Keep the archive and its password separately. If you lose the password, Bookworm cannot recover the archive.

Open **All annotations** (Все пометки) on the shelf to search across books by title, author, quote or note. Click a result to open its page. **Trash** (Корзина) lets you restore deleted annotations and locally archived books.

### Note history and conflicts

Select the clock icon beside a note in **Notes**, **All annotations** or **Trash**. Review the text and color, then choose **Restore version**. The current version stays in history. If the note changes while you are reviewing it, refresh the history before trying again.

- Concurrent edits keep both texts as separate notes. The second copy is listed in **Notes** even when the page markers overlap.
- If a note changed while the editor was open, review its new text before confirming deletion. A deletion sent from a disconnected device cannot erase a newer revision.
- A late edit to a deleted note appears as a draft under **All annotations → Trash → Version history**. Restore it explicitly to put it back on the page.
- History follows the storage backend. Firestore history uses the existing encrypted revisions. Browser and SQL history start with the first saved change after this update. JSON exports contain current annotations including deleted ones. Earlier revisions and drafts stay in the source library.

### Install Bookworm and read offline

Open the production build on HTTPS or localhost. In **About** on the shelf, wait for **Bookworm is ready for offline use**. Choose **Install Bookworm** where offered, or use the browser’s install menu. In Safari on iPhone or iPad, choose **Share → Add to Home Screen**. Check readiness in the installed app before disconnecting.

Every imported book is stored on this device and opens offline. Reading progress and annotation edits sync when you reconnect with Bookworm open or next launch it online. Accessing synced version history needs a connection.

### Full library backup

The backup dialog shows estimated browser storage usage and remaining quota for the site. **Request persistent storage** asks the browser to protect local data from automatic removal under storage pressure. Browsers can decline. Clearing site data manually still deletes local content, including offline copies and pending edits.

The shelf reminds you to back up a nonempty library until you export an archive, then every 30 days. Dismiss a reminder to snooze it for seven days. The date records the last archive download started in this browser for this library. Confirm that the file was saved.

Use **Library backup** (Копия библиотеки) in the shelf toolbar on HTTPS or localhost. This includes every shelf on this device in the current profile, even when a filter is active. Back up each device that holds unique files.

1. Choose **Back up**, enter a password of at least eight characters twice and select **Download archive**. Keep the resulting `.bookworm` file and the password separately. There is no password recovery.
2. In the destination library choose **Restore**, select the archive and enter its password. **Verify archive** checks the complete file before any library changes. Review the book and annotation counts and decide whether to apply the saved settings.
3. Choose **Restore library**. New books recover their original files, shelves, titles, authors, binding colors, progress, bookmarks, drawings, notes, deleted marks and saved history. The settings option restores shared preferences, shelf lighting and new books’ reading and focus settings.

Matching files keep their current metadata, progress and edits. Restore adds missing annotations and history, counts conflicting marks and leaves the current versions in place. If storage or connectivity runs out, completed books remain available. Run restore again to finish. Allow space for the archive and keep the tab open. Each book can have up to 64 MiB of archive metadata, including its annotations and history.

New archives store book data in individually authenticated 4 MiB chunks. This version can restore older archives. Update Bookworm on the receiving device before opening a new archive. The browser encrypts the archive using Web Crypto with AES-256-GCM and a password-derived key (PBKDF2-HMAC-SHA-256, 600,000 iterations). Library access codes, temporary pins and device credentials stay out of the archive. Finish pending saves before exporting.

### Portable backups

For one open book, use **Contents and notes → Notes** (Оглавление и заметки → Заметки).

1. Choose **Save JSON** (Сохранить JSON). The versioned backup contains the current page, bookmarks, margin notes, highlights, underlines, pen and pencil strokes. Markdown remains available for a readable outline.
2. Keep the original book separately. **The JSON file is unencrypted**, even for a cloud library. It includes deleted annotations. Store it somewhere private.
3. Add the book on the destination device. Choose **Load JSON** (Загрузить JSON) under **All annotations** or in the open book. Bookworm checks the SHA-256 digest of the original bytes and the page count. A renamed file works. Only the shelf offers a manual exception when one different file has the same title, author and page count. Review it carefully because highlights can shift.
4. Review the counts and confirm. Existing marks with conflicting IDs are kept. Repeating an import from the same backup skips marks already present. Deleted entries cannot erase matching live notes. Schema 2 includes a checksum for accidental corruption, stable annotation IDs, timestamps and text around new selections. Older version 1 exports receive structural validation only.

Use HTTPS or localhost for JSON backups and encrypted recovery after a restart. Without Web Crypto the reader uses local browser storage only.

Pending changes are recorded in this browser's IndexedDB, separately for each book and library. Cloud and server journals are encrypted. Failed writes retry while the reader is open, when connectivity returns and when you reopen the book. Use **Retry save** for an immediate retry. If the warning persists, export JSON before leaving. Clearing site data also removes pending changes.

## Why Bookworm keeps files local

To put a bookmark back on page 42, Bookworm only needs to identify the file and remember the page. Your browser computes a SHA-256 fingerprint when you add the book. Two devices can match their copies without uploading the book.

> **Keep the original file.** If Calibre or an EPUB editor rewrites even one byte of internal metadata, the SHA-256 fingerprint changes. Bookworm treats the edited file as a separate book. Notes, highlights, bookmarks and reading progress do not transfer automatically. Import the same unmodified file on every device. Renaming it is fine.

- **Privacy.** A private manuscript, textbook or annotated PDF stays under your control. The sync service never needs a copy of its pages, cover or filename.
- **Offline access.** Once the app is ready for offline use, you can read an imported book even when the sync service is unreachable.
- **Less data to transfer and store.** Adding a large scan sends only a small reading record when sync is enabled. Bookworm avoids hosting and redistributing readers’ files.

**Keep a separate copy of each original.** If you lose a device or clear browser storage, the fingerprint cannot recreate the file. An encrypted [`.bookworm` archive](#full-library-backup) includes the books on that device. A [JSON export](#portable-backups) contains reading data only. If you used an older release, [check for previously uploaded copies](#move-files-from-an-older-installation).

## Sync across devices

Sync uses the SHA-256 fingerprint, reading position and timestamp, and annotations (including bookmarks, drawings and note history). Someone with a copy of a file can match its fingerprint. Anything you type or paste into a synced note travels with that note.

Bookworm does not sync titles, authors, filenames, covers, shelves, collections, series, genres, tags, settings, device names or automatically extracted excerpts. To transfer your books and organization to a new device, restore a [full library backup](#full-library-backup) before adding the same files there. Existing matches keep their local book details.

1. On GitHub Pages, open **Sync devices** and create a library. To include existing books, check **Link books in this browser**. It copies files into the linked profile on this device and syncs reading data. On the server edition, open **Sync devices** to see your code.
2. Enter the same private code on the other device. Keep the code safe. It grants access to reading data and cannot be recovered.
3. Add the same file there. Its name can be different. Bookworm matches the contents and restores marks and progress. Different file contents, even another edition with the same title, get a separate reading record.

Removing a book on one device leaves synced reading data intact. Add the file again to reconnect it. Disconnecting on GitHub Pages returns to the local profile. To reopen a linked profile you need its code. Keep your originals or encrypted backups outside browser storage.

### Change your sync code and link

1. Let pending changes sync on all your devices. Keep a [library backup](#full-library-backup) on a trusted device.
2. On that device, open **Sync devices → Change code and link → Confirm change**. Keep the tab open until Bookworm displays the new code. If the connection drops, retry the change in the same browser profile before clearing any site data.
3. Save the new code. Use **Copy code** or the link button to reconnect your other devices. Enter the new code while the previous profile is still selected to keep its local books and pending edits. On a fresh device, add the same book files as usual.

Once the change finishes, the service rejects the old code and every link containing it. Reading positions, annotations, bookmarks, deleted marks and revision history transfer together, including records for books missing from the current device. Previously downloaded copies remain on other devices. Anyone with the current code or link can also change it, so keep both private.

On GitHub Pages, the browser transfers any legacy cloud files to this device first. It then pauses writes to the old library and encrypts the reading records again under the new code. If interrupted, the write lock expires after one hour. The old code remains valid until the transfer completes.

### Move files from an older installation

> **Old cloud copies are not deleted automatically.** Transferring books leaves their files in Firestore or on your server until you explicitly remove them. On GitHub Pages, complete cleanup before changing the sync code while you still have access to the old library.

After updating the server or Firestore rules, open **Sync devices → Books from an earlier version**.

1. **Transfer.** Choose **Transfer to this device**. Bookworm downloads the files, verifies each copy by SHA-256 and links the existing reading data.
2. **Back up.** Save a [full library backup](#full-library-backup) and verify the archive before removing anything.
3. **Remove.** Return to **Books from an earlier version**. If you closed the dialog, choose **Transfer to this device** again to verify the local copies. Choose **Remove verified files from the cloud** and confirm. Other devices will need the original files locally.

## Where your books live

| Edition | Book files | Reading data |
| --- | --- | --- |
| GitHub Pages, default | IndexedDB | This browser only |
| GitHub Pages with sync | Encrypted IndexedDB on each device | SHA-256 keys in Firestore with AES-GCM encrypted progress and annotations |
| Local development | IndexedDB | PGlite in `.folio-db/` by default |
| Self-hosted server | IndexedDB | PostgreSQL via `DATABASE_URL` |

## Roadmap

See the [detailed roadmap in Russian](ROADMAP.md) for implementation status and planned usability tests.

### Available now

- [x] [Protect the library](#full-library-backup) with a storage meter, persistent storage requests, warnings about data loss, backup reminders and the last export date.
- [x] [Install Bookworm and read offline](#install-bookworm-and-read-offline) in all five formats. Every imported book is available locally.
- [x] [Sync reading data by SHA-256](#sync-across-devices) and retry pending changes on reconnect or the next online launch.
- [x] [Restore reading data from JSON](#portable-backups), [recover note versions](#note-history-and-conflicts) and resolve conflicting edits.
- [x] Navigate with the [book map](#book-map), [hold a reference page](#hold-a-page-with-a-virtual-finger) or [zoom into a column](#smart-zoom).
- [x] [Manage large collections](#sources-and-collections) with Calibre, OPDS catalogs, linked folders, collections, series, genres and tags.
- [x] [Recognize scans in six languages](#reading-scans) for search, selection and copying.
- [x] [Export a searchable PDF](#export-a-searchable-pdf) with selectable text over scanned pages.

### Planned

- [ ] Validate 300 MiB books on a low-memory laptop, Android phone and iPhone before release.

## Development

Use Node.js 24 and npm. The install step copies the worker, fonts, character maps, and WebAssembly files from the locked PDF.js package.

```sh
git clone https://github.com/resarytrew/bookworm.git
cd bookworm
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The development server creates the embedded database on first use. To run the server edition in production, set `DATABASE_URL` to a PostgreSQL connection string, back up the database and apply pending [SQL migrations](drizzle) in numeric order through [0004](drizzle/0004_sync_keys.sql), then run `npm run build` and `npm start`. Treat library codes as private access credentials.

| Command | Purpose |
| --- | --- |
| `npm test` | Check page geometry, sheet counts, drag gestures, annotations, JSON round trips, conflicts and translations |
| `firebase emulators:exec --only firestore --project demo-bookworm "node --import tsx tests/cloud.cts"` | Exercise encrypted sync with two clients, blocked file writes, concurrent changes and recovery on a local emulator |
| `npm run typecheck` | Check TypeScript types |
| `node --import tsx tests/history-sql.cts` | Test PostgreSQL-compatible routes, code rotation, revocation and note history in an isolated PGlite database |
| `npm run build:pages` | Export the static reader to `site/out/` |
| `node tests/offline.mjs` | After both builds, test Chrome offline startup, backups, persistence, device-only books and sync against a local test API |
| `firebase emulators:exec --only firestore --project demo-bookworm "node tests/offline-cloud.mjs"` | Verify SHA-256 matching, library isolation and offline replay in Chrome |
| `node tests/ocr.mjs` | After building Pages, check background recognition, language selection, search and copying with accents, cached pages after reload and searchable PDF downloads from CBZ and mixed PDF in Chromium |
| `node tests/offline.mjs` with `BOOKWORM_LARGE_DIR` set | Use a folder with `300.pdf`, `300.cbz`, `300.epub` and corresponding `500.*` files of exactly 300 and 500 MiB. Use a PDF scan and illustrated archives with at least five pages. Repeat with `BOOKWORM_ENCRYPTED=1` for encrypted device storage. Set `BOOKWORM_TOUCH=1` to check the mobile warning in Chrome with touch emulation. |
| `node tests/library.mjs` | After building Pages, check batch import, scan colors and an encrypted round trip between isolated Chrome profiles |
| `node tests/sha-mismatch.mjs` | Verify in Chrome with an isolated PGlite database that an EPUB metadata edit creates a separate reading record and re-importing the original restores its highlight and progress |
| `node tests/collections.mjs` | After building Pages, test Calibre and OPDS fixtures, folder rescans, bulk edits and filtering 1,003 records in Chrome |
| `node tests/history.mjs` | Check history and recovery in Chrome after building Pages. Use `firebase emulators:exec --only firestore --project demo-bookworm "node tests/history.mjs"` to include two isolated browsers with local Firestore. |
| `node tests/formats.mjs` | After building Pages, test the lamp controls, keyboard access, reduced motion, import, page turns and reading progress across all five formats in Chrome |
| `npm run build` | Build the Next.js server edition |

## Deployment

The [Pages workflow](.github/workflows/pages.yml) runs tests, type checks, and a static build for pull requests and pushes to `main`. Successful pushes publish the build to GitHub Pages. Maintainers can also run the workflow manually from the Actions tab.

For a fork, choose **Settings → Pages → GitHub Actions**. The workflow derives the base path from the repository name. For a domain served at the root, set `BOOKWORM_BASE_PATH` to an empty string during the build.

### Hosting your own sync service

Before enabling code changes on GitHub Pages, deploy the updated [Firestore rules](firestore.rules) to your Firebase project. These rules enforce the transfer lock and deny access to retired vaults. Keep the rules in place after migration, since the former encrypted records remain in Firestore. The Pages workflow does not publish Firebase rules.

For a separate deployment, register a Firebase web app, create a Firestore database and replace `src/lib/client/firebase-config.json` with your public web configuration. Never include service account credentials. Deploy the rules and index exemptions with `firebase deploy --only firestore --project YOUR_PROJECT_ID`. Deploy the new rules before updating clients. The rules block writes to legacy book and chunk paths and allow migration from old libraries. The new reading records use SHA-256 keys. Edits to existing marks require write access to encrypted history records. Concurrent edits keep both versions, and a stale deletion cannot overwrite a newer edit. The Pages workflow deploys the web app only. Monitor usage because code-based access does not restrict who can create a new library.

## Architecture

The [book loader](src/lib/client/books.ts) opens the original file on import and whenever you return to a book. [PDF.js](https://mozilla.github.io/pdf.js/) supplies PDF pages and text coordinates. The [page layout engine](src/lib/client/flow.ts) paginates EPUB, FB2 and TXT content and fits CBZ images to the page. All five formats share the [page store](src/lib/client/pageStore.ts) and [Three.js scene](src/lib/three/).

The [React reader](src/components/reader/) shares the same tools across both editions. The [static entry points](site/app/) use [IndexedDB](src/lib/client/browser.ts) or [encrypted device storage](src/lib/client/offlineBooks.ts) with [Firestore sync](src/lib/client/vault.ts), while the [server routes](src/app/api/) use Drizzle and PostgreSQL.

## License and credits

Bookworm’s original code and documentation are available under the [MIT License](LICENSE). Copyright © 2026 Resarytrew. Third-party software, fonts and books shown in the demo retain their own terms.

| Component | License |
| --- | --- |
| [Three.js](https://threejs.org/) · 3D rendering | MIT |
| [PDF.js](https://mozilla.github.io/pdf.js/) · PDF rendering and text extraction | Apache-2.0, with separate notices for bundled CMaps, fonts and WebAssembly components |
| Next.js, React, React DOM, fflate, node-postgres, @noble/hashes | MIT |
| @zip.js/zip.js | BSD-3-Clause |
| Firebase JavaScript SDK, Drizzle ORM, PGlite | Apache-2.0 |
| idb | ISC |
| Lucide React | ISC, with MIT for icons derived from Feather |
| dotenv | BSD-2-Clause |
| Caveat, Literata, Old Standard TT, Playfair Display, PT Sans and PT Serif via Fontsource | SIL Open Font License 1.1 |

See [third-party notices](public/third-party-notices.txt) for package versions, copyright notices and license texts. Run `npm run notices` after updating dependencies to refresh the copy included in both builds.
