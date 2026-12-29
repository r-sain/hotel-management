# Shalimar — Hotel Management

A guest-register app for a small hotel: check guests in/out, track room
occupancy, bill with GST, capture customer photos, and print a bill / invoice.

## Stack
- **Frontend:** React 19 + Vite, react-router-dom
- **Backend:** Express + MongoDB Atlas
- **Photos:** stored under `uploads/<guestId>/`, served at `/uploads`

## Getting started
```bash
npm install
npm run dev
```
`dev` runs both the Vite frontend (port 5173) and the API server
(port 3001) together. Vite proxies `/api` and `/uploads` to the server.

Guest records are stored in MongoDB. Configure `MONGODB_URI` and optionally
`MONGODB_DB_NAME` before starting the server. Photos are written to `uploads/`
or to `SHALIMAR_UPLOADS_DIR` when configured.

## Scripts
- `npm run dev` — frontend + API together
- `npm run dev:server` — API only (port 3001)
- `npm run build` — build the frontend to `dist/`
- `npm start` — run the API server (serves `dist/` if present)
- `npm run lint` — ESLint
- `npm run migrate:localstorage -- <guests.json>` — import browser-local guest data

## Pages
- `/` — guest register (search, filters, stats)
- `/guests/new` — check in a new guest
- `/guests/:id` — guest detail (checkout, re-open, delete)
- `/guests/:id/edit` — edit a guest
- `/guests/:id/bill` — editable bill + printable invoice (PDF via browser print)

## Notes
- All money is stored as integers in **paise**; dates are local strings in
  `YYYY-MM-DDTHH:mm`.
- Default GST rate is **5%**, overridable per guest.
