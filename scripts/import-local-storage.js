import fs from 'node:fs';

const apiUrl = process.env.SHALIMAR_API_URL || 'http://localhost:3001';
const inputFile = process.argv[2];
const dryRun = process.argv.includes('--dry-run');

if (!inputFile) {
  console.error('Usage: npm run migrate:localstorage -- <path-to-guests.json> [--dry-run]');
  process.exit(1);
}

const guests = JSON.parse(fs.readFileSync(inputFile, 'utf8'));

async function request(path, options = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || `${response.status} ${response.statusText}`);
  }
  return body;
}

const existingGuests = await request('/api/guests');
const existingKeys = new Set(
  existingGuests.map(guest =>
    `${String(guest.name).trim().toLowerCase()}|${String(guest.room_no).trim()}|${guest.checkin_at}`,
  ),
);

let imported = 0;
let skipped = 0;

for (const guest of guests) {
  const key = `${String(guest.name).trim().toLowerCase()}|${String(guest.room_no).trim()}|${guest.checkin_at}`;
  if (existingKeys.has(key)) {
    skipped += 1;
    continue;
  }

  const phoneDigits = String(guest.phone || '').replace(/\D/g, '');
  const body = {
    name: guest.name,
    phone: /^\d{10}$/.test(phoneDigits) ? phoneDigits : null,
    guardian_name: guest.guardian_name || null,
    address: guest.address || null,
    room_no: guest.room_no,
    no_of_persons: guest.no_of_persons,
    checkin_at: guest.checkin_at,
    checkout_at: guest.checkout_at || null,
    rent_paid: (guest.rent_paid || 0) / 100,
    rate_per_night: (guest.rate_per_night || 0) / 100,
    last_bill_amount: (guest.last_bill_amount || 0) / 100,
    gst_included: guest.gst_included ? true : false,
    gst_rate: guest.gst_rate ?? 5,
    bill_due_manual:
      guest.bill_due_manual == null ? null : guest.bill_due_manual / 100,
    bill_due_note: guest.bill_due_note || null,
  };

  if (dryRun) {
    imported += 1;
    console.log(`Would import: ${guest.name} - Room ${guest.room_no}`);
    existingKeys.add(key);
    continue;
  }

  const created = await request('/api/guests', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  imported += 1;
  existingKeys.add(key);

  console.log(`Imported ${created.id}: ${created.name}`);
}

console.log(`Imported ${imported} guests; skipped ${skipped} duplicates`);
