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
