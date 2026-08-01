module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
  if (req.method !== 'GET') return res.status(405).send('Method not allowed');
  try {
    const raw = String(req.query.url || '');
    const url = new URL(raw);
    const allowed = ['drive.google.com', 'lh3.googleusercontent.com'];
    if (url.protocol !== 'https:' || !allowed.includes(url.hostname)) {
      return res.status(400).send('Unsupported image host');
    }
    const upstream = await fetch(url, { redirect: 'follow' });
    if (!upstream.ok) return res.status(upstream.status).send('Image could not be loaded');
    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) return res.status(400).send('Not an image');
    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (buffer.length > 6 * 1024 * 1024) return res.status(413).send('Image too large');
    res.setHeader('Content-Type', contentType);
    return res.status(200).send(buffer);
  } catch (error) {
    return res.status(400).send('Invalid image URL');
  }
};
