import fs from 'node:fs';

const apiUrl = process.env.SHALIMAR_API_URL || 'http://localhost:3001';
const inputFile = process.argv[2];

if (!inputFile) {
  console.error('Usage: npm run migrate:localstorage -- <path-to-guests.json>');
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

for (const guest of guests) {
  const body = {
    name: guest.name,
    phone: guest.phone || null,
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

  const created = await request('/api/guests', {
    method: 'POST',
    body: JSON.stringify(body),
  });

  for (const kind of ['face', 'id']) {
    const dataUrl = kind === 'face' ? guest.face_photo : guest.id_photo;
    if (
      typeof dataUrl === 'string' &&
      dataUrl.startsWith('data:application/pdf;base64,')
    ) {
      await request(`/api/guests/${created.id}/photos/${kind}`, {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
    }
  }

  console.log(`Imported ${created.id}: ${created.name}`);
}

console.log(`Imported ${guests.length} guests`);
