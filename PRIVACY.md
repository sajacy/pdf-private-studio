# Privacy Policy — PDF Private Studio

**Effective Date:** December 1, 2026

PDF Private Studio is designed with a **100% local-first architecture**.

## Data Collection & Processing
- **No Document Uploads:** All PDF rendering, comparison, form filling, page exporting, reordering, and combining occur exclusively in your browser's memory using bundled WebAssembly/JavaScript libraries (`pdfjs-dist` and `pdf-lib`).
- **No Analytics or Telemetry:** PDF Private Studio does not collect usage analytics, crash reports, browsing history, or personal identifiers.
- **No Third-Party Sharing:** We do not sell, transfer, or share any user data with third parties.

## Permissions Used
- `activeTab` & `scripting`: Activated only when you click the extension icon to detect whether the active tab is a PDF or to scan the current page for `.pdf` links at your request.
- `contextMenus`: Adds right-click menu options ("Start new / Add to current PDF Private Studio tab").
- `storage`: Saves local UI preferences in `chrome.storage`.
- `identity` (optional): Requested only if you choose to connect your Google Drive account via Chrome's `chrome.identity` API (`drive.file`). Access tokens are handled by Chrome's `chrome.identity` API and are never transmitted to any third-party server.
- Narrow host permissions (`docs.google.com`, `drive.google.com`, `*.googleusercontent.com`, `www.googleapis.com`): Allows immediate PDF export/loading for Google Docs & Drive links without repeated prompts.
- Optional host permissions (`https://*/*`, `http://*/*`): Requested on demand per-site when you open a third-party `.pdf` URL whose server requires cross-origin permission, or optionally granted once in Privacy & Permissions ("Allow All Websites").

## Google API Services User Data Policy (Limited Use)
If you connect Google Drive (`drive.file`), PDF Private Studio's use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## Data Retention & Deletion
Opened PDFs exist only in active tab memory and are discarded when the tab closes. Local preferences in `chrome.storage.local` are removed upon uninstall.

## Contact
For privacy questions or support, please open an issue at [github.com/sajacy/pdf-private-studio/issues](https://github.com/sajacy/pdf-private-studio/issues).
