import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { getGuestsCollection, uploadsDir } from '../db.js';

const router = Router();

const PHOTO_KINDS = {
  face: { file: 'guest-document.pdf', column: 'face_photo' },
  id: { file: 'id.pdf', column: 'id_photo' },
};

function badRequest(res, msg) {
  return res.status(400).json({ error: msg });
}

function toPaise(value, field, { required = false, allowNull = false } = {}) {
  if (value === null || value === undefined || value === '') {
    if (allowNull) return null;
    if (required) return { error: `${field} is required` };
    return 0;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return { error: `${field} must be a number` };
  if (num < 0) return { error: `${field} cannot be negative` };
  return Math.round(num * 100);
}

// Add computed bill breakdown to a DB row
function withBill(row) {
  const rate = row.gst_rate || 0;
  let base;
  let total;
  if (row.gst_included) {
    total = row.last_bill_amount;
    base = Math.round(total / (1 + rate / 100));
  } else {
    base = row.last_bill_amount;
    total = Math.round(base * (1 + rate / 100));
  }
  const autoDue = Math.max(0, total - row.rent_paid);
  const guest = { ...row };
  delete guest._id;
  if (process.env.SHALIMAR_LOCAL_PDFS === 'true') {
    for (const field of ['face_photo', 'id_photo']) {
      const value = guest[field];
      if (value) {
        const filePath = path.resolve(uploadsDir, value);
        if (!fs.existsSync(filePath)) guest[field] = null;
      }
    }
  }
  return {
    ...guest,
    base_amount: base,
    gst_amount: total - base,
    bill_total: total,
    bill_due: row.bill_due_manual !== null ? row.bill_due_manual : autoDue,
    bill_due_source: row.bill_due_manual !== null ? 'manual' : 'auto',
  };
}

async function getGuest(id) {
  const guests = await getGuestsCollection();
  const row = await guests.findOne({ id: Number(id) });
  return row ? withBill(row) : null;
}

async function checkRoomFree(roomNo, exceptId = 0) {
  const guests = await getGuestsCollection();
  const occ = await guests.findOne({
    room_no: { $regex: `^${String(roomNo).trim()}$`, $options: 'i' },
    status: 'checked-in',
    id: { $ne: exceptId },
  });
  return occ ? `Room ${roomNo} is occupied.` : null;
}

function parseGuestBody(body, { partial = false } = {}) {
  const out = {};
  const errors = [];

  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name) errors.push('Name is required');
    else out.name = name;
  }
  if (!partial || body.room_no !== undefined) {
    const room = String(body.room_no || '').trim();
    if (!room) errors.push('Room no. is required');
    else out.room_no = room;
  }
  if (!partial || body.phone !== undefined) {
    const phone = String(body.phone || '').trim();
    if (phone && !/^\d{10}$/.test(phone)) {
      errors.push(
        'Phone number must be exactly 10 digits without a country code',
      );
    } else {
      out.phone = phone || null;
    }
  }
  if (!partial || body.guardian_name !== undefined) {
    out.guardian_name = String(body.guardian_name || '').trim() || null;
  }
  if (!partial || body.address !== undefined) {
    out.address = String(body.address || '').trim() || null;
  }
  if (!partial || body.no_of_persons !== undefined) {
    const persons = Number(body.no_of_persons);
    if (!Number.isInteger(persons) || persons < 1 || persons > 50) {
      errors.push('No. of persons must be a whole number (1–50)');
    } else out.no_of_persons = persons;
  }
  if (!partial || body.checkin_at !== undefined) {
    const ci = String(body.checkin_at || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(ci))
      errors.push('Check-in date+time is required');
    else out.checkin_at = ci;
  }
  if (body.checkout_at !== undefined) {
    const co = String(body.checkout_at || '').trim();
    out.checkout_at = co || null;
  }
  for (const f of ['rent_paid', 'rate_per_night', 'last_bill_amount']) {
    if (body[f] !== undefined || !partial) {
      const p = toPaise(body[f], f, { required: false, allowNull: true });
      if (p && p.error) errors.push(p.error);
      else out[f] = p === null ? 0 : p;
    }
  }
  if (body.gst_included !== undefined || !partial) {
    out.gst_included = body.gst_included ? 1 : 0;
  }
  if (body.gst_rate !== undefined || !partial) {
    const rate = Number(body.gst_rate ?? 5);
    if (!Number.isFinite(rate) || rate < 0 || rate > 50)
      errors.push('GST rate must be 0–50');
    else out.gst_rate = rate;
  }
  if (body.bill_due_manual !== undefined || !partial) {
    const p = toPaise(body.bill_due_manual, 'Manual bill due', {
      allowNull: true,
    });
    if (p && p.error) errors.push(p.error);
    else out.bill_due_manual = p;
  }
  if (body.bill_due_note !== undefined || !partial) {
    out.bill_due_note = body.bill_due_note
      ? String(body.bill_due_note).trim()
      : null;
  }
  return { out, errors };
}

// GET /api/guests?search=&status=
router.get('/', async (req, res) => {
  try {
    const guests = await getGuestsCollection();
    const { search, status } = req.query;
    const filter = {};
    if (status === 'checked-in' || status === 'checked-out') {
      filter.status = status;
    }
    if (search) {
      const pattern = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { room_no: { $regex: pattern, $options: 'i' } },
      ];
    }
    const rows = await guests.find(filter).toArray();
    rows.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'checked-in' ? -1 : 1;
      return (
        String(a.room_no).localeCompare(String(b.room_no), undefined, {
          numeric: true,
          sensitivity: 'base',
        }) ||
        String(a.name).localeCompare(String(b.name), undefined, {
          sensitivity: 'base',
        })
      );
    });
    res.json(rows.map(withBill));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/guests/:id
router.get('/:id', async (req, res) => {
  try {
    const g = await getGuest(req.params.id);
    if (!g) return res.status(404).json({ error: 'Guest not found' });
    res.json(g);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/guests
router.post('/', async (req, res) => {
  try {
    const { out, errors } = parseGuestBody(req.body || {});
    if (errors.length) return badRequest(res, errors.join(' '));
    const status = out.checkout_at ? 'checked-out' : 'checked-in';
    if (status === 'checked-in') {
      const roomErr = await checkRoomFree(out.room_no);
      if (roomErr) return res.status(409).json({ error: roomErr });
    }
    const guests = await getGuestsCollection();
    const last = await guests.findOne(
      {},
      { sort: { id: -1 }, projection: { id: 1 } },
    );
    const now = new Date().toISOString();
    const id = (last?.id || 0) + 1;
    const document = {
      id,
      name: out.name,
      phone: out.phone ?? null,
      guardian_name: out.guardian_name ?? null,
      address: out.address ?? null,
      room_no: out.room_no,
      no_of_persons: out.no_of_persons,
      checkin_at: out.checkin_at,
      checkout_at: out.checkout_at || null,
      status,
      rent_paid: out.rent_paid ?? 0,
      rate_per_night: out.rate_per_night ?? 0,
      last_bill_amount: out.last_bill_amount ?? 0,
      gst_included: out.gst_included ?? 1,
      gst_rate: out.gst_rate ?? 5,
      bill_due_manual: out.bill_due_manual ?? null,
      bill_due_note: out.bill_due_note ?? null,
      face_photo: null,
      id_photo: null,
      created_at: now,
      updated_at: now,
    };
    await guests.insertOne(document);
    res.status(201).json(await getGuest(id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/guests/:id
router.put('/:id', async (req, res) => {
  try {
    const guests = await getGuestsCollection();
    const existing = await guests.findOne({ id: Number(req.params.id) });
    if (!existing) return res.status(404).json({ error: 'Guest not found' });
    const { out, errors } = parseGuestBody(req.body || {});
    if (errors.length) return badRequest(res, errors.join(' '));
    const next = { ...existing, ...out };
    const status = next.checkout_at ? 'checked-out' : 'checked-in';
    if (status === 'checked-in') {
      const roomErr = await checkRoomFree(next.room_no, existing.id);
      if (roomErr) return res.status(409).json({ error: roomErr });
    }
    await guests.updateOne(
      { id: existing.id },
      {
        $set: {
          ...out,
          checkout_at: next.checkout_at || null,
          status,
          updated_at: new Date().toISOString(),
        },
      },
    );
    res.json(await getGuest(existing.id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

function localNow() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// PATCH /api/guests/:id/checkout
router.patch('/:id/checkout', async (req, res) => {
  try {
    const guests = await getGuestsCollection();
    const g = await getGuest(req.params.id);
    if (!g) return res.status(404).json({ error: 'Guest not found' });
    const now = req.body?.checkout_at || localNow();
    await guests.updateOne(
      { id: g.id },
      {
        $set: {
          checkout_at: now,
          status: 'checked-out',
          updated_at: new Date().toISOString(),
        },
      },
    );
    res.json(await getGuest(g.id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/guests/:id/reopen
router.patch('/:id/reopen', async (req, res) => {
  try {
    const guests = await getGuestsCollection();
    const g = await getGuest(req.params.id);
    if (!g) return res.status(404).json({ error: 'Guest not found' });
    const roomErr = await checkRoomFree(g.room_no, g.id);
    if (roomErr) return res.status(409).json({ error: roomErr });
    await guests.updateOne(
      { id: g.id },
      {
        $set: {
          checkout_at: null,
          status: 'checked-in',
          updated_at: new Date().toISOString(),
        },
      },
    );
    res.json(await getGuest(g.id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/guests/:id
router.delete('/:id', async (req, res) => {
  try {
    const guests = await getGuestsCollection();
    const g = await getGuest(req.params.id);
    if (!g) return res.status(404).json({ error: 'Guest not found' });
    await guests.deleteOne({ id: g.id });
    try {
      fs.rmSync(path.join(uploadsDir, String(g.id)), {
        recursive: true,
        force: true,
      });
    } catch {
      /* ignore leftover files */
    }
    res.status(204).end();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/guests/:id/pdf/:kind   body: { reference: "82/guest-document.pdf" }
router.patch('/:id/pdf/:kind', async (req, res) => {
  try {
    const kind = req.params.kind;
    const photoKind = PHOTO_KINDS[kind];
    if (!photoKind) return badRequest(res, 'Kind must be "face" or "id"');
    const reference = String(req.body?.reference || '').trim();
    if (!/^[^/\\]+\/[^/\\]+\.pdf$/i.test(reference)) {
      return badRequest(res, 'Invalid local PDF reference');
    }

    const guests = await getGuestsCollection();
    const guestId = Number(req.params.id);
    const result = await guests.updateOne(
      { id: guestId },
      {
        $set: {
          [photoKind.column]: reference,
          updated_at: new Date().toISOString(),
        },
      },
    );
    if (!result.matchedCount) {
      return res.status(404).json({ error: 'Guest not found' });
    }
    res.json(await getGuest(guestId));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/guests/:id/photos/:kind   body: { dataUrl: "data:application/pdf;base64,..." }
router.post('/:id/photos/:kind', async (req, res) => {
  try {
    if (process.env.SHALIMAR_LOCAL_PDFS !== 'true') {
      return badRequest(res, 'PDF uploads are disabled on this server');
    }
    const g = await getGuest(req.params.id);
    if (!g) return res.status(404).json({ error: 'Guest not found' });
    const kind = req.params.kind;
    const photoKind = PHOTO_KINDS[kind];
    if (!photoKind) return badRequest(res, 'Photo kind must be "face" or "id"');
    const dataUrl = req.body?.dataUrl;
    if (
      typeof dataUrl !== 'string' ||
      !/^data:application\/pdf;base64,/.test(dataUrl)
    ) {
      return badRequest(res, 'Expected a base64 PDF data URL in "dataUrl"');
    }
    const bytes = Buffer.from(dataUrl.split(',')[1], 'base64');
    if (bytes.length > 8 * 1024 * 1024)
      return badRequest(res, 'PDF is larger than 8 MB');
    const dir = path.join(uploadsDir, String(g.id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, photoKind.file), bytes);
    const guests = await getGuestsCollection();
    await guests.updateOne(
      { id: g.id },
      {
        $set: {
          [photoKind.column]: `${g.id}/${photoKind.file}`,
          updated_at: new Date().toISOString(),
        },
      },
    );
    res.json(await getGuest(g.id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
