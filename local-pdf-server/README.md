# Shalimar Local PDF Server

This small server stores guest PDFs on the Windows laptop. It does not use MongoDB or cloud storage for PDF bytes.

## One-time setup

1. Install Node.js LTS from https://nodejs.org.
2. Copy this `local-pdf-server` folder to the client laptop.
3. Double-click `Start Shalimar PDF Server.vbs`.
4. The server starts on `http://127.0.0.1:3123`.

PDFs are stored in:

```text
C:\ShalimarGuestPDFs\<guest-id>\guest-document.pdf
C:\ShalimarGuestPDFs\<guest-id>\id.pdf
```

MongoDB stores only a reference such as `82/guest-document.pdf`.

## Optional custom folder

Set `SHALIMAR_PDF_ROOT` to another drive or folder before starting the server.

Example in PowerShell:

```powershell
$env:SHALIMAR_PDF_ROOT="D:\ShalimarGuestPDFs"
node server.js
```

## Check the server

Open:

```text
http://127.0.0.1:3123/health
```

It should return:

```json
{"status":"ok","pdfRoot":"C:\\ShalimarGuestPDFs"}
