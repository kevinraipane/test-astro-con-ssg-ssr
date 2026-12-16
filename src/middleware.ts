import { defineMiddleware } from 'astro:middleware';

const API_CSP = "default-src 'none'; frame-ancestors 'none'";
const STRICT_HTML_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const INLINE_SCRIPT_RE = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;

async function computeInlineScriptHashes(html: string): Promise<string[]> {
  const hashes = new Set<string>();
  const encoder = new TextEncoder();

  for (const match of html.matchAll(INLINE_SCRIPT_RE)) {
    const content = match[1];
    if (!content) continue;
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(content));
    const bytes = new Uint8Array(digest);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    hashes.add(`'sha256-${btoa(binary)}'`);
  }

  return [...hashes];
}

function buildPublicHtmlCsp(scriptHashes: string[]): string {
  const scriptSrc = scriptHashes.length > 0 ? `'self' ${scriptHashes.join(' ')}` : "'self'";
  return `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
}

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

function requiresNoStore(pathname: string): boolean {
  return (
    isAdminPath(pathname) ||
    pathname === '/api/auth' ||
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/')
  );
}

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  const headers = new Headers(response.headers);
  const { pathname } = context.url;
  const contentType = headers.get('Content-Type') ?? '';

  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  if (requiresNoStore(pathname)) {
    headers.set('Cache-Control', 'no-store');
  }

  if (isApiPath(pathname)) {
    headers.set('Content-Security-Policy', API_CSP);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  if (!isAdminPath(pathname) && contentType.includes('text/html')) {
    const html = await response.text();
    const hashes = await computeInlineScriptHashes(html);
    headers.set('Content-Security-Policy', buildPublicHtmlCsp(hashes));
    return new Response(html, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  headers.set('Content-Security-Policy', STRICT_HTML_CSP);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
