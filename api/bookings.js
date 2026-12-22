const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ADMIN_USER = process.env.ADMIN_USER || 'ppattahhhh';
const ADMIN_PASS = process.env.ADMIN_PASS || 'jppj4everluv';

function getBangkokDateKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function isAuthorizedAdmin(req) {
  const authHeader = String(req.headers.authorization || '').trim();
  let token = '';
  if (authHeader.startsWith('Basic ')) {
    token = authHeader.slice(6).trim();
  } else if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) return false;
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return false;
    const u = decoded.slice(0, idx);
    const p = decoded.slice(idx + 1);
    return u === ADMIN_USER && p === ADMIN_PASS;
  } catch {
    return false;
  }
}

function toDbRow(b = {}) {
  const startHour = Number(b.startHour ?? b.start_hour ?? 11);
  const endHour = Number(b.endHour ?? b.end_hour ?? startHour + 1.5);
  const dateKey = String(b.dateKey || b.date_key || getBangkokDateKey());
  return {
    id: String(b.id || ('TF' + Date.now().toString().slice(-6))),
    date_key: dateKey,
    date_label: String(b.dateLabel || b.date_label || dateKey),
    start_hour: startHour,
    end_hour: endHour,
    duration_minutes: Number(b.durationMinutes ?? b.duration_minutes ?? Math.max(0, Math.round((endHour - startHour) * 60))),
    name: String(b.name || (b.isBlockedByAdmin ? 'ปิดคิว (แอดมิน)' : 'ลูกค้า')),
    phone: String(b.phone || ''),
    guest_count: Number(b.guestCount ?? b.guest_count ?? 1),
    service: String(b.service || 'บริการทำเล็บ'),
    breakdown: Array.isArray(b.breakdown) ? b.breakdown : [],
    deposit_paid: Number(b.depositPaid ?? b.deposit_paid ?? 0),
    remain: Number(b.remain ?? 0),
    status: String(b.status || 'ยืนยันแล้ว'),
    trans_ref: String(b.transRef ?? b.trans_ref ?? ''),
    is_blocked_by_admin: Boolean(b.isBlockedByAdmin ?? b.is_blocked_by_admin ?? false),
    admin_note: String(b.adminNote ?? b.admin_note ?? ''),
  };
}

function toClientBooking(row, includePrivate = false) {
  const base = {
    id: row.id,
    dateKey: row.date_key,
    dateLabel: row.date_label || row.date_key,
    startHour: Number(row.start_hour),
    endHour: Number(row.end_hour),
    durationMinutes: Number(row.duration_minutes || 0),
    guestCount: Number(row.guest_count || 0),
    status: row.status || 'ยืนยันแล้ว',
    isBlockedByAdmin: Boolean(row.is_blocked_by_admin),
    isMock: false,
  };
  if (!includePrivate) return base;
  return {
    ...base,
    name: row.name || 'ลูกค้า',
    phone: row.phone || '',
    service: row.service || 'บริการทำเล็บ',
    breakdown: Array.isArray(row.breakdown) ? row.breakdown : [],
    depositPaid: Number(row.deposit_paid || 0),
    remain: Number(row.remain || 0),
    transRef: row.trans_ref || '',
    adminNote: row.admin_note || '',
  };
}

async function sbRequest(path, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

export default async function handler(req, res) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: 'Missing Supabase env vars' });
  }

  const isAdmin = isAuthorizedAdmin(req);

  if (req.method === 'GET') {
    const requireAdmin = String(req.query?.admin || '').trim() === '1';
    if (requireAdmin && !isAdmin) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const dateKey = String(req.query?.date || '').trim();
    const qs = new URLSearchParams({ order: 'date_key.asc,start_hour.asc' });
    if (dateKey) qs.set('date_key', `eq.${dateKey}`);

    const r = await sbRequest(`/bookings?${qs.toString()}`);
    if (!r.ok) return res.status(r.status).json({ error: 'Failed to load bookings', details: r.data });

    const rows = Array.isArray(r.data) ? r.data : [];
    const activeRows = isAdmin ? rows : rows.filter((x) => x.status !== 'ยกเลิก');
    return res.status(200).json({ bookings: activeRows.map((row) => toClientBooking(row, isAdmin)) });
  }

  if (req.method === 'POST' || req.method === 'PATCH') {
    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    const mode = String(payload.mode || (req.method === 'PATCH' ? 'admin_upsert' : 'customer'));

    if (mode === 'admin_upsert') {
      if (!isAdmin) return res.status(401).json({ error: 'Unauthorized' });
      const row = toDbRow(payload.booking || payload);
      const r = await sbRequest('/bookings?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: [row],
      });
      if (!r.ok) return res.status(r.status).json({ error: 'Upsert failed', details: r.data });
      const saved = Array.isArray(r.data) ? r.data[0] : row;
      return res.status(200).json({ booking: toClientBooking(saved, true) });
    }

    if (mode === 'admin_import') {
      if (!isAdmin) return res.status(401).json({ error: 'Unauthorized' });
      const list = Array.isArray(payload.bookings) ? payload.bookings : [];
      const rows = list.map(toDbRow);
      if (!rows.length) return res.status(200).json({ bookings: [] });
      const r = await sbRequest('/bookings?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: rows,
      });
      if (!r.ok) return res.status(r.status).json({ error: 'Import failed', details: r.data });
      return res.status(200).json({ bookings: (r.data || []).map((row) => toClientBooking(row, true)) });
    }

    const row = toDbRow(payload.booking || payload);
    row.is_blocked_by_admin = false;
    row.admin_note = '';
    if (!row.status) row.status = 'ยืนยันแล้ว';

    if (row.trans_ref) {
      const dup = await sbRequest(`/bookings?trans_ref=eq.${encodeURIComponent(row.trans_ref)}&select=id`);
      if (dup.ok && Array.isArray(dup.data) && dup.data.length > 0) {
        return res.status(409).json({ error: 'Duplicate slip reference', bookingId: dup.data[0].id });
      }
    }

    const r = await sbRequest('/bookings', {
      method: 'POST',
      prefer: 'return=representation',
      body: row,
    });
    if (!r.ok) return res.status(r.status).json({ error: 'Create booking failed', details: r.data });
    const saved = Array.isArray(r.data) ? r.data[0] : row;
    return res.status(201).json({ booking: toClientBooking(saved, false) });
  }

  if (req.method === 'DELETE') {
    if (!isAdmin) return res.status(401).json({ error: 'Unauthorized' });
    const id = String(req.query?.id || req.body?.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Missing id' });
    const r = await sbRequest(`/bookings?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!r.ok) return res.status(r.status).json({ error: 'Delete failed', details: r.data });
    return res.status(200).json({ deleted: id });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
