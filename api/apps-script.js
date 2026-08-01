module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const target = process.env.APPS_SCRIPT_URL;
  if (!target) {
    return res.status(500).json({
      ok: false,
      error: 'APPS_SCRIPT_URL is not configured in Vercel Environment Variables.'
    });
  }

  try {
    let body = req.body || {};
    if (typeof body === 'string') {
      try { body = JSON.parse(body); }
      catch (error) { return res.status(400).json({ ok: false, error: 'Invalid JSON request.' }); }
    }
    const upstream = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'follow'
    });

    const text = await upstream.text();
    res.status(upstream.ok ? 200 : upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
    return res.send(text);
  } catch (error) {
    return res.status(502).json({
      ok: false,
      error: `Could not reach the Apps Script backend: ${error.message}`
    });
  }
};
