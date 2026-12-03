import type { JobApplication } from '../types.ts';

const CSV_HEADERS = [
  '企業名',
  'ポジション',
  'プラットフォーム',
  'ステータス',
  '応募日',
  '次回アクション期限',
  '優先度',
  '求人URL',
  'メモ',
];

function sanitizeSpreadsheetCell(value: string): string {
  const str = value ?? '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: string): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function applicationsToCsv(apps: JobApplication[]): string {
  const rows = [
    CSV_HEADERS.join(','),
    ...apps.map((a) =>
      [
        a.company,
        a.role,
        a.platform,
        a.status,
        a.appliedDate,
        a.nextActionDate,
        a.priority,
        a.url,
        a.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return '\uFEFF' + rows.join('\r\n');
}

export function applicationsToTsv(apps: JobApplication[]): string {
  const cleanTab = (v: string) => sanitizeSpreadsheetCell(v).replace(/[\t\r\n]+/g, ' ');
  const rows = [
    CSV_HEADERS.join('\t'),
    ...apps.map((a) =>
      [
        a.company,
        a.role,
        a.platform,
        a.status,
        a.appliedDate,
        a.nextActionDate,
        a.priority,
        a.url,
        a.notes,
      ]
        .map(cleanTab)
        .join('\t')
    ),
  ];
  return rows.join('\n');
}

export function parseCsvApplications(csvText: string): Array<Partial<JobApplication>> {
  const normalized = csvText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && normalized[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((c) => c.trim() !== '')) records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) records.push(row);
  }

  if (records.length <= 1) return [];

  return records.slice(1).map((cols) => ({
    company: (cols[0] ?? '').trim(),
    role: (cols[1] ?? '').trim(),
    platform: (cols[2] ?? '').trim(),
    status: (cols[3] ?? '検討中').trim() as JobApplication['status'],
    appliedDate: (cols[4] ?? '').trim(),
    nextActionDate: (cols[5] ?? '').trim(),
    priority: (cols[6] ?? '中').trim() as JobApplication['priority'],
    url: (cols[7] ?? '').trim(),
    notes: (cols[8] ?? '').trim(),
  }));
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
