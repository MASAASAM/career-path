import type { PdfExportOptions } from './pdfExport.ts';

export type OfficeExportFormat = 'docx' | 'xlsx';

function extractFileName(res: Response, format: OfficeExportFormat): string {
  const custom = res.headers.get('X-Export-Filename');
  if (custom) {
    try {
      const decoded = decodeURIComponent(custom);
      if (decoded.trim()) return decoded;
    } catch {
      // ignore malformed header
    }
  }

  const disposition = res.headers.get('Content-Disposition') ?? '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim());
      if (decoded) return decoded;
    } catch {
      // ignore malformed filename*
    }
  }

  const asciiMatch = disposition.match(/filename="([^"]+)"/i);
  if (asciiMatch?.[1]) {
    return asciiMatch[1];
  }

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `CareerForge_report_${stamp}.${format}`;
}

export async function exportWorkspaceToOffice(
  format: OfficeExportFormat,
  options: PdfExportOptions
): Promise<{ fileName: string }> {
  const res = await fetch(`/api/export/${format}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });

  if (!res.ok) {
    let message =
      format === 'docx'
        ? 'MS Word (.docx) の出力に失敗しました。'
        : 'MS Excel (.xlsx) の出力に失敗しました。';
    try {
      const data = await res.json();
      if (typeof data?.error === 'string' && data.error.trim()) {
        message = data.error;
      }
    } catch {
      // ignore non-JSON error payload
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const fileName = extractFileName(res, format);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { fileName };
}
