import { describe, expect, it } from 'vitest';
import { sanitizeRichHtml } from '../sanitizeHtml';
import { safeExternalUrl } from '../safeUrl';

describe('sanitizeRichHtml', () => {
  it('returns empty string for null, undefined, or non-string input', () => {
    expect(sanitizeRichHtml(null)).toBe('');
    expect(sanitizeRichHtml(undefined)).toBe('');
    expect(sanitizeRichHtml(123)).toBe('');
  });

  it('preserves safe formatting tags', () => {
    const html = '<p><strong>Senior</strong> <em>Engineer</em></p><ul><li>Python</li></ul>';
    expect(sanitizeRichHtml(html)).toBe(html);
  });

  it('strips script, style, iframe, and svg elements completely', () => {
    const dirty =
      '<p>Hello</p><script>alert(1)</script><style>body{display:none}</style>' +
      '<iframe src="https://evil.example"></iframe><svg onload="alert(2)"></svg>';
    const clean = sanitizeRichHtml(dirty);
    expect(clean).toBe('<p>Hello</p>');
    expect(clean).not.toMatch(/script|style|iframe|svg|onload|alert/i);
  });

  it('removes inline event handlers and neutralizes dangerous URI schemes', () => {
    const dirty =
      '<a href="javascript:alert(1)" onclick="steal()">Click</a>' +
      '<img src="x" onerror=alert(2) />' +
      '<a href="data:text/html,<script>alert(3)</script>">Bad</a>';
    const clean = sanitizeRichHtml(dirty);
    expect(clean).not.toMatch(/onclick|onerror|javascript:|data:text\/html/i);
    expect(clean).toContain('href="#"');
  });
});

describe('safeExternalUrl', () => {
  it('allows http and https URLs only', () => {
    expect(safeExternalUrl('https://github.com/example')).toBe('https://github.com/example');
    expect(safeExternalUrl('http://example.com/jobs')).toBe('http://example.com/jobs');
  });

  it('rejects javascript:, data:, vbscript:, relative, and invalid URLs', () => {
    expect(safeExternalUrl('javascript:alert(1)')).toBe('');
    expect(safeExternalUrl('data:text/html,hi')).toBe('');
    expect(safeExternalUrl('vbscript:msgbox(1)')).toBe('');
    expect(safeExternalUrl('/relative/path')).toBe('');
    expect(safeExternalUrl('')).toBe('');
    expect(safeExternalUrl(null)).toBe('');
  });
});
