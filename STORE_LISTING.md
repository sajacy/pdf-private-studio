# Chrome Web Store Listing & Badge Readiness

This document aligns PDF Private Studio with:
- [Chrome Web Store Best Practices](https://developer.chrome.com/docs/webstore/best-practices)
- [Chrome Web Store Discovery & Badges](https://developer.chrome.com/docs/webstore/discovery/#badges)

## Store Listing Copy

**Name:** PDF Private Studio — Compare, Fill, Export & Reorder  
**Short Description (132 chars max):**  
Open PDFs from tabs, links, files, or Google Drive. Compare diffs, fill forms, export pages, reorder, and combine — 100% locally.

**Category:** Productivity

**Detailed Description:**
PDF Private Studio is a fast, private, 100% local PDF workspace built on Manifest V3. Open any PDF from your computer, an open browser tab, a `.pdf` link, or Google Drive—without uploading your files to external servers.

**Key Features:**
- **Open Anywhere:** Drag & drop local files, open the active `.pdf` tab, right-click any `.pdf` link, scan a webpage for `.pdf` links, or browse Google Drive.
- **Compare PDFs:** Highlight text additions/removals and visual pixel differences side-by-side, then export a styled HTML, Markdown, or JSON diff report.
- **Fill Forms:** Automatically detect interactive AcroForm fields (text, checkboxes, dropdowns, radio buttons) OR place text and checkmarks onto flat PDFs, with optional form flattening.
- **Export Pages:** Export specific pages or ranges (`1-3, 5`) as PNG, JPEG, a new extracted PDF, or plain text.
- **Reorder Pages:** Visually drag-and-drop pages, rotate 90°, duplicate, delete, or reverse page order.
- **Combine & Reorder:** Load multiple PDFs with color-coded page badges, rearrange pages across documents, and merge into one PDF.

## Permission Justifications (for Chrome Web Store Review)
- **Single Purpose:** Handling common PDF workflows (opening, comparing, filling, exporting, reordering, and combining PDFs).
- **`activeTab` + `scripting`:** Used only upon explicit user click in the popup to check if the active tab is a PDF or scan the current page for `.pdf` links.
- **`contextMenus`:** Adds "Start new / Add to current PDF Private Studio tab" on `.pdf` links and pages.
- **`storage`:** Stores local user preferences.
- **Optional `identity`:** Only requested when the user connects Google Drive (`drive.file`).
- **Narrow `host_permissions` (`docs.google.com`, `drive.google.com`, `*.googleusercontent.com`, `www.googleapis.com`):** Enables one-click opening and PDF export of Google Docs and Google Drive links without repeated prompts.
- **Optional host permissions (`https://*/*`, `http://*/*`):** Only requested on demand per-site if a third-party `.pdf` URL is blocked by CORS, or if the user explicitly opts in to "Allow All Websites" to skip future per-site prompts.
- **No Remote Code:** All scripts and `pdf.worker.min.mjs` are bundled inside `dist/`.

## Featured & Established Publisher Badge Checklist
1. **Manifest V3 & Modern APIs:** Uses MV3 service worker, `scripting.executeScript`, `optional_permissions`, and `offline_enabled: true`.
2. **Privacy & Transparency:** `PRIVACY.md` + in-app "Privacy & Permissions" modal; zero telemetry.
3. **Visual Polish:** Light/dark mode support, crisp 16/32/48/128px icons, responsive layout.
4. **Established Publisher Badge:** Verify developer identity in the Chrome Web Store Developer Dashboard and maintain a clean policy track record.
5. **Featured Badge Nomination:** Once published and policy-clean with English listing & screenshots, self-nominate via Chrome Web Store One-Stop Support.
