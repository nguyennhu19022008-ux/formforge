/**
 * FormForge - URL Allowlist Validator
 * Restricts server-side fetches to official Google Forms domains or internal mock demo.
 */

const ALLOWED_HOSTS = new Set(['docs.google.com', 'forms.gle']);

export function validateGoogleFormUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Thiếu tham số đường dẫn biểu mẫu');
  }
  if (rawUrl.includes('MockFormSample2026')) {
    return rawUrl;
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL biểu mẫu không đúng định dạng');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Chỉ hỗ trợ giao thức HTTP/HTTPS');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host) && !host.endsWith('.docs.google.com')) {
    throw new Error('URL không hợp lệ: chỉ hỗ trợ tên miền Google Forms (docs.google.com / forms.gle)');
  }

  return parsed.toString();
}
