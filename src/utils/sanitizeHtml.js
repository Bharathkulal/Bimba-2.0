/**
 * src/utils/sanitizeHtml.js
 * -------------------------
 * Defense-in-depth client-side HTML sanitizer for rich-text previews
 * (AI suggestions, resume preview blocks, and announcements).
 * Strips executable tags, inline event handlers, and unsafe URI schemes.
 */
export function sanitizeRichHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  return rawHtml
    // Remove dangerous paired elements and their contents
    .replace(
      /<\s*(script|style|iframe|object|embed|applet|form|svg|math|template)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      ''
    )
    // Remove any remaining standalone dangerous opening/closing tags
    .replace(
      /<\s*\/?\s*(script|style|iframe|object|embed|applet|form|input|button|textarea|select|svg|math|meta|link|base)[^>]*>/gi,
      ''
    )
    // Strip inline event handlers (quoted and unquoted)
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Neutralize javascript:, vbscript:, and data:text/html URIs in href/src/action
    .replace(
      /(href|src|action|formaction)\s*=\s*(['"])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^'"]*\2/gi,
      '$1="#"'
    )
    .replace(
      /(href|src|action|formaction)\s*=\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^\s>]+/gi,
      '$1="#"'
    );
}
