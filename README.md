# Folio PDF — Free Offline PDF Editor, Signer, Merger & Converter

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-C83228?style=flat-square)](https://shayanejaz24.github.io/Folio-PDF/)

**Folio PDF** is a free, privacy-first PDF editor, signer, merger, splitter, and converter that runs **100% locally in your browser** as an installable Progressive Web App (PWA) on Android, iOS, Windows, and Mac.

Your documents stay on your device — nothing is uploaded to a server.

## Live App

**[https://shayanejaz24.github.io/Folio-PDF/](https://shayanejaz24.github.io/Folio-PDF/)**

## Features

- **Edit PDFs offline** — open existing PDFs or create a new blank PDF right in the browser.
- **Sign PDFs locally** — draw and save signatures in local browser storage.
- **Images to PDF** — convert images into PDF documents.
- **Merge PDFs** — combine multiple PDF files into one document.
- **Split & Extract** — split PDFs or extract selected pages.
- **PDF to Word / Text** — extract and convert PDF content locally.
- **Installable PWA** — works offline on desktop and mobile.

## Install as an App (PWA)

1. Open [https://shayanejaz24.github.io/Folio-PDF/](https://shayanejaz24.github.io/Folio-PDF/).
2. **Chrome / Edge (Desktop):** Click the **Install** icon in the address bar.
3. **iOS / Android:** Open the browser menu (or Share sheet) and tap **Add to Home Screen**.

## Local Development

This repository uses [Bun](https://bun.sh/) (`bun.lock`).

```bash
bun install
bun run dev
```

Build for production:

```bash
bun run build
```

## Deployment

Pushes to `main` automatically build and deploy to GitHub Pages via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
