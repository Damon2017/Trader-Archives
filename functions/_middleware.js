export async function onRequest(context) {
  const response = await context.next();
  try {
    if (!response || (response.status >= 300 && response.status < 400)) return response;
    const ct = response.headers.get('content-type') || '';
    if (!ct.toLowerCase().includes('text/html')) return response;
    if (typeof HTMLRewriter === 'undefined') return response;
    return new HTMLRewriter().on('body', {
      element(el) { el.append('<script src="/custom/enhance.js" defer></script>', { html: true }); }
    }).transform(response);
  } catch (_) { return response; }
}
