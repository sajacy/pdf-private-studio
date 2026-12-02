# PDF Private Studio (Chrome Extension — Manifest V3)

A 100% local-first Chrome extension for opening and working with PDFs from **Google Drive**, **`.pdf` links**, **existing `.pdf` tabs**, or **uploaded files**.

## Features
1. **Compare**: Line-by-line text diff + canvas pixel diff overlay, with exportable **HTML**, **Markdown**, and **JSON** diff reports.
2. **Fill Form**: Interactive AcroForm field editor (text, checkboxes, radio groups, dropdowns) + click-to-place text/checkmark stamps for flat PDFs, with optional flattening.
3. **Export Page**: Export selected pages or ranges (`1-3, 5`) as **PNG**, **JPEG**, **extracted PDF**, or **Plain Text**.
4. **Reorder Pages**: Visual drag-and-drop page organizer with rotate, duplicate, delete, and reverse actions.
5. **Combine & Reorder**: Load multiple PDFs with color-coded badges, drag pages across documents, and merge into a single PDF.

## Development & Reproducible Build

```bash
npm ci
npm run build
npm test
```

### Load Unpacked in Chrome
1. Run `npm run build` (outputs to `dist/`).
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the `dist/` folder.

### Optional: Google Drive OAuth Setup
Public/shared Google Drive links (`https://drive.google.com/file/d/<ID>/view`) work out of the box via **Open URL**.  
To enable browsing your private Google Drive PDFs via the **Google Drive** picker:
1. Create an OAuth 2.0 Client ID (type: **Chrome Extension**) in Google Cloud Console with the **Google Drive API** enabled (`https://www.googleapis.com/auth/drive.readonly`).
2. Add `"oauth2": { "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com", "scopes": ["https://www.googleapis.com/auth/drive.readonly"] }` to `public/manifest.json`.
3. Rebuild with `npm run build`.

## Documentation & GitHub Pages Site
The `docs/` directory contains a self-contained static site (Introductory Feature Guide, Privacy Policy, and Terms of Service) ready for **GitHub Pages**:
- In your GitHub repository: **Settings → Pages → Deploy from a branch → `main` / `/docs`**.
- Use `https://sajacy.github.io/pdf-private-studio/` as your Chrome Web Store Homepage URL and `https://sajacy.github.io/pdf-private-studio/privacy.html` as your Privacy Policy URL.

## License
Licensed under the [MIT License](./LICENSE).
