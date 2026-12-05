import { jsPDF } from 'jspdf';
import { STEPS } from '../constants/steps.ts';
import type { StepDefinition, StepId, TailoredDocument, WorkspaceData } from '../types.ts';

export type PdfExportScope = 'all' | 'current' | 'selected' | 'document';

export interface PdfExportOptions {
  scope: PdfExportScope;
  activeStep?: StepId;
  selectedSteps?: StepId[];
  documentId?: string;
  skipEmptySteps?: boolean;
  includeTranscripts?: boolean;
  includeAdvisorChat?: boolean;
}

const PAGE_W = 794;
const PAGE_H = 1123;
const SCALE = 2.5; // ~240 DPI on A4 (210mm x 297mm)
const MARGIN_X = 50;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 694px
const PAGE1_TOP_Y = 48;
const BODY_TOP_Y = 66;
const BODY_BOTTOM_Y = 1052;
const USABLE_H = BODY_BOTTOM_Y - BODY_TOP_Y;

const FONT_SANS = '"Noto Sans JP", "Plus Jakarta Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

const COLORS = {
  ink: '#0f172a',
  body: '#334155',
  muted: '#64748b',
  subtle: '#94a3b8',
  accent: '#1d4ed8',
  accentSoft: '#eff6ff',
  emerald: '#047857',
  border: '#cbd5e1',
  hairline: '#e2e8f0',
  surface: '#f8fafc',
  white: '#ffffff',
};

const KINSOKU_NO_START = new Set([
  '、', '。', '，', '．', '・', '！', '？', '）', '」', '』', '】', '》', '〕', '〉', '：', '；',
  ',', '.', '!', '?', ')', ']', '}', ';', ':',
]);

function makeFont(size: number, weight: 400 | 500 | 600 | 700 = 400, mono = false): string {
  return `${weight} ${size}px ${mono ? FONT_MONO : FONT_SANS}`;
}

function sanitizeFileName(raw: string): string {
  return raw.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'careerforge';
}

function formatDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)');
}

export function hasStepData(workspace: WorkspaceData, stepId: StepId): boolean {
  switch (stepId) {
    case 1:
      return workspace.experiences.length > 0 || workspace.skills.length > 0;
    case 2:
      return Boolean(
        workspace.identity.selectedStatement.trim() ||
          workspace.identity.elevatorPitch.trim() ||
          workspace.identity.targetRole.trim() ||
          workspace.identity.targetIndustry.trim()
      );
    case 3:
      return (
        workspace.careerPaths.length > 0 ||
        Boolean(workspace.careerExplorerPrefs.interests.trim() || workspace.careerExplorerPrefs.priorities.trim())
      );
    case 4:
      return Boolean(workspace.jobPlan.strategySummary.trim()) || workspace.jobPlan.tasks.length > 0;
    case 5:
      return workspace.documents.length > 0;
    case 6:
      return Object.keys(workspace.onlinePresence).length > 0;
    case 7:
      return workspace.applications.length > 0;
    case 8:
      return workspace.contacts.length > 0;
    case 9:
      return Boolean(
        workspace.strategicApproach.strategyOverview.trim() ||
          workspace.strategicApproach.channels.length > 0 ||
          workspace.strategicApproach.actionItems.length > 0
      );
    case 10:
      return Boolean(
        workspace.interviewPrep.pitch1Min.trim() ||
          workspace.interviewPrep.pitch3Min.trim() ||
          workspace.interviewPrep.presentationOutline.trim() ||
          workspace.interviewPrep.formatChecklist.length > 0
      );
    case 11:
      return workspace.starStories.length > 0 || workspace.companyNotebooks.length > 0;
    case 12:
      return (
        workspace.mockSessions.length > 0 ||
        Boolean(
          workspace.followUp.thankYouEmail.trim() ||
            workspace.followUp.checkInEmail.trim() ||
            workspace.followUp.reflectionNotes.trim() ||
            workspace.followUp.company.trim()
        )
      );
  }
}

export function getStepDataSummary(workspace: WorkspaceData, stepId: StepId): string {
  switch (stepId) {
    case 1:
      return `経歴 ${workspace.experiences.length}件 · スキル ${workspace.skills.length}件`;
    case 2:
      return workspace.identity.selectedStatement.trim() ? 'ステートメント作成済' : '未入力';
    case 3:
      return `キャリア候補 ${workspace.careerPaths.length}件`;
    case 4:
      return `タスク ${workspace.jobPlan.tasks.length}件`;
    case 5:
      return `応募書類 ${workspace.documents.length}社`;
    case 6:
      return `設計済 ${Object.keys(workspace.onlinePresence).length}媒体`;
    case 7:
      return `応募案件 ${workspace.applications.length}件`;
    case 8:
      return `連絡先 ${workspace.contacts.length}件`;
    case 9:
      return workspace.strategicApproach.strategyOverview.trim()
        ? `チャネル ${workspace.strategicApproach.channels.length}件`
        : '未入力';
    case 10:
      return workspace.interviewPrep.pitch1Min.trim() ? 'ピッチ・構成案あり' : '未入力';
    case 11:
      return `STAR ${workspace.starStories.length}件 · 企業ノート ${workspace.companyNotebooks.length}件`;
    case 12:
      return `模擬面接 ${workspace.mockSessions.length}件${workspace.followUp.thankYouEmail.trim() ? ' · お礼メールあり' : ''}`;
  }
}

interface CardSection {
  label?: string;
  text?: string;
  bullets?: string[];
  markdown?: string;
}

interface CardSpec {
  title: string;
  subtitle?: string;
  meta?: string;
  sections: CardSection[];
}

interface TableColumn {
  header: string;
  width: number;
  mono?: boolean;
}

interface ParsedMdBlock {
  kind: 'h1' | 'h2' | 'h3' | 'bullet' | 'paragraph';
  text: string;
}

function parseMarkdownBlocks(raw: string): ParsedMdBlock[] {
  const blocks: ParsedMdBlock[] = [];
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let paragraphBuf: string[] = [];

  const flushParagraph = () => {
    const joined = paragraphBuf.join('\n').trim();
    if (joined) {
      blocks.push({ kind: 'paragraph', text: stripInlineMarkdown(joined) });
    }
    paragraphBuf = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }
    if (line.startsWith('### ')) {
      flushParagraph();
      blocks.push({ kind: 'h3', text: stripInlineMarkdown(line.slice(4).trim()) });
    } else if (line.startsWith('## ')) {
      flushParagraph();
      blocks.push({ kind: 'h2', text: stripInlineMarkdown(line.slice(3).trim()) });
    } else if (line.startsWith('# ')) {
      flushParagraph();
      blocks.push({ kind: 'h1', text: stripInlineMarkdown(line.slice(2).trim()) });
    } else if (/^[-*•・]\s+/.test(line)) {
      flushParagraph();
      blocks.push({ kind: 'bullet', text: stripInlineMarkdown(line.replace(/^[-*•・]\s+/, '').trim()) });
    } else if (/^\d+[.)]\s+/.test(line)) {
      flushParagraph();
      blocks.push({ kind: 'bullet', text: stripInlineMarkdown(line) });
    } else {
      paragraphBuf.push(line);
    }
  }
  flushParagraph();
  return blocks;
}

class PaginatedPdfBuilder {
  private pages: HTMLCanvasElement[] = [];
  private ctx!: CanvasRenderingContext2D;
  private cursorY = PAGE1_TOP_Y;
  private readonly runningTitle: string;
  private readonly dateLabel: string;

  constructor(runningTitle: string, dateLabel: string) {
    this.runningTitle = runningTitle;
    this.dateLabel = dateLabel;
    this.createPage(true);
  }

  private createPage(isFirst = false): void {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(PAGE_W * SCALE);
    canvas.height = Math.round(PAGE_H * SCALE);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('PDF描画用のCanvasコンテキストを初期化できませんでした。');
    }
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = COLORS.white;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'top';
    this.pages.push(canvas);
    this.ctx = ctx;
    this.cursorY = isFirst ? PAGE1_TOP_Y : BODY_TOP_Y;
  }

  public addNewPage(): void {
    this.createPage(false);
  }

  public getRemainingHeight(): number {
    return BODY_BOTTOM_Y - this.cursorY;
  }

  public ensureSpace(neededHeight: number): boolean {
    if (this.cursorY + neededHeight > BODY_BOTTOM_Y && this.cursorY > BODY_TOP_Y + 2) {
      this.addNewPage();
      return true;
    }
    return false;
  }

  public addSpace(px: number): void {
    if (this.cursorY + px <= BODY_BOTTOM_Y) {
      this.cursorY += px;
    }
  }

  public wrapText(text: string, maxWidth: number, font: string): string[] {
    if (!text) return [];
    this.ctx.font = font;
    const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
    const result: string[] = [];

    for (const para of paragraphs) {
      if (para.length === 0) {
        result.push('');
        continue;
      }

      let current = '';
      const chars = Array.from(para);
      let i = 0;

      while (i < chars.length) {
        const ch = chars[i];
        const candidate = current + ch;
        if (this.ctx.measureText(candidate).width <= maxWidth || current.length === 0) {
          current = candidate;
          i++;
          continue;
        }

        // Try cleaner break for ASCII words (space, slash, hyphen) when near end
        let breakIndex = -1;
        if (/[A-Za-z0-9_@.%+=-]/.test(ch)) {
          for (let j = current.length - 1; j >= Math.max(1, current.length - 22); j--) {
            const c = current[j];
            if (c === ' ' || c === '/' || c === '-' || c === '?' || c === '&') {
              breakIndex = j + 1;
              break;
            }
          }
        }

        if (breakIndex > 0) {
          const left = current.slice(0, breakIndex).trimEnd();
          const right = current.slice(breakIndex).trimStart();
          if (left.length > 0) {
            result.push(left);
            current = right + ch;
            i++;
            continue;
          }
        }

        // Basic Japanese Kinsoku: avoid starting next line with closing punctuation when possible
        if (KINSOKU_NO_START.has(ch) && current.length > 2) {
          const prevChar = current[current.length - 1];
          const trimmed = current.slice(0, -1);
          if (!KINSOKU_NO_START.has(prevChar) && this.ctx.measureText(prevChar + ch).width <= maxWidth) {
            result.push(trimmed);
            current = prevChar + ch;
            i++;
            continue;
          }
        }

        result.push(current);
        current = ch === ' ' ? '' : ch;
        i++;
      }

      if (current.length > 0) {
        result.push(current);
      }
    }

    return result;
  }

  public drawCoverBanner(params: {
    title: string;
    subtitle: string;
    metaLines: Array<{ label: string; value: string }>;
  }): void {
    const titleFont = makeFont(20, 700);
    const subFont = makeFont(11, 400);
    const titleLines = this.wrapText(params.title, CONTENT_W - 36, titleFont);
    const subLines = this.wrapText(params.subtitle, CONTENT_W - 36, subFont);

    const metaRows: Array<{ label: string; valueLines: string[] }> = [];
    const valFont = makeFont(10.5, 500);
    for (const m of params.metaLines) {
      metaRows.push({
        label: m.label,
        valueLines: this.wrapText(m.value, CONTENT_W - 150, valFont),
      });
    }

    const headerPadY = 18;
    const titleH = titleLines.length * 28;
    const subH = subLines.length > 0 ? subLines.length * 17 + 6 : 0;
    const metaH =
      metaRows.length > 0
        ? 14 + metaRows.reduce((acc, r) => acc + Math.max(1, r.valueLines.length) * 16 + 4, 0)
        : 0;
    const boxH = headerPadY * 2 + titleH + subH + metaH;

    this.ensureSpace(boxH);
    const x = MARGIN_X;
    const y = this.cursorY;

    // Clean single-elevation container
    this.drawRoundedRect(x, y, CONTENT_W, boxH, 8, COLORS.surface, COLORS.border);

    let ty = y + headerPadY;
    this.ctx.font = titleFont;
    this.ctx.fillStyle = COLORS.ink;
    for (const line of titleLines) {
      this.ctx.fillText(line, x + 18, ty);
      ty += 28;
    }

    if (subLines.length > 0) {
      ty += 4;
      this.ctx.font = subFont;
      this.ctx.fillStyle = COLORS.muted;
      for (const line of subLines) {
        this.ctx.fillText(line, x + 18, ty);
        ty += 17;
      }
    }

    if (metaRows.length > 0) {
      ty += 8;
      this.ctx.strokeStyle = COLORS.hairline;
      this.ctx.lineWidth = 1;
      this.ctx.beginPath();
      this.ctx.moveTo(x + 18, ty);
      this.ctx.lineTo(x + CONTENT_W - 18, ty);
      this.ctx.stroke();
      ty += 10;

      for (const row of metaRows) {
        this.ctx.font = makeFont(10, 600);
        this.ctx.fillStyle = COLORS.muted;
        this.ctx.fillText(row.label, x + 18, ty);

        this.ctx.font = valFont;
        this.ctx.fillStyle = COLORS.ink;
        for (let idx = 0; idx < row.valueLines.length; idx++) {
          this.ctx.fillText(row.valueLines[idx], x + 132, ty + idx * 16);
        }
        ty += Math.max(1, row.valueLines.length) * 16 + 4;
      }
    }

    this.cursorY = y + boxH + 18;
  }

  public drawStepHeader(step: StepDefinition, completed: boolean, isFirstSection: boolean): void {
    const titleFont = makeFont(15, 700);
    const objFont = makeFont(10, 400);
    const titleText = `${String(step.id).padStart(2, '0')}. ${step.title}`;
    const titleLines = this.wrapText(titleText, CONTENT_W - 10, titleFont);
    const objLines = this.wrapText(step.objective, CONTENT_W - 10, objFont);
    const headerH = 18 + titleLines.length * 22 + objLines.length * 15 + 14;

    // Keep step header attached to at least ~110px of following content so headings never orphan
    if (!isFirstSection) {
      this.ensureSpace(headerH + 110);
    } else {
      this.ensureSpace(headerH + 80);
    }

    const x = MARGIN_X;
    let y = this.cursorY;

    // Top rule
    this.ctx.strokeStyle = COLORS.accent;
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.moveTo(x, y);
    this.ctx.lineTo(x + CONTENT_W, y);
    this.ctx.stroke();
    y += 8;

    // Phase & completion metadata (clean unboxed text)
    this.ctx.font = makeFont(9.5, 600);
    this.ctx.fillStyle = COLORS.accent;
    this.ctx.fillText(step.phaseTitle, x, y);

    const statusText = completed ? '完了済み' : '進行中';
    this.ctx.font = makeFont(9.5, 600);
    this.ctx.fillStyle = completed ? COLORS.emerald : COLORS.muted;
    const statusW = this.ctx.measureText(statusText).width;
    this.ctx.fillText(statusText, x + CONTENT_W - statusW, y);
    y += 16;

    this.ctx.font = titleFont;
    this.ctx.fillStyle = COLORS.ink;
    for (const line of titleLines) {
      this.ctx.fillText(line, x, y);
      y += 22;
    }

    this.ctx.font = objFont;
    this.ctx.fillStyle = COLORS.muted;
    for (const line of objLines) {
      this.ctx.fillText(line, x, y);
      y += 15;
    }

    this.cursorY = y + 10;
  }

  public drawSubHeading(text: string): void {
    const font = makeFont(12, 700);
    const lines = this.wrapText(text, CONTENT_W, font);
    const h = lines.length * 18 + 8;
    // Keep-with-next so subheadings never sit orphaned at the bottom of a page
    this.ensureSpace(h + 52);

    this.ctx.font = font;
    this.ctx.fillStyle = COLORS.ink;
    for (const line of lines) {
      this.ctx.fillText(line, MARGIN_X, this.cursorY);
      this.cursorY += 18;
    }
    this.cursorY += 4;
  }

  public drawMutedNote(text: string): void {
    const font = makeFont(10.5, 400);
    const lines = this.wrapText(text, CONTENT_W, font);
    const lineH = 16;
    for (const line of lines) {
      this.ensureSpace(lineH);
      this.ctx.font = font;
      this.ctx.fillStyle = COLORS.muted;
      this.ctx.fillText(line, MARGIN_X, this.cursorY);
      this.cursorY += lineH;
    }
    this.cursorY += 8;
  }

  public drawParagraph(text: string, options?: { x?: number; width?: number; size?: number; color?: string; weight?: 400 | 500 | 600 | 700; afterSpace?: number }): void {
    const clean = text.trim();
    if (!clean) return;
    const x = options?.x ?? MARGIN_X;
    const width = options?.width ?? CONTENT_W;
    const size = options?.size ?? 10.5;
    const lineH = Math.round(size * 1.62);
    const font = makeFont(size, options?.weight ?? 400);
    const lines = this.wrapText(clean, width, font);

    for (const line of lines) {
      this.ensureSpace(lineH);
      if (line.length > 0) {
        this.ctx.font = font;
        this.ctx.fillStyle = options?.color ?? COLORS.body;
        this.ctx.fillText(line, x, this.cursorY);
      }
      this.cursorY += lineH;
    }
    this.cursorY += options?.afterSpace ?? 8;
  }

  public drawBulletList(items: string[], options?: { x?: number; width?: number; size?: number; afterSpace?: number }): void {
    const filtered = items.map((s) => s.trim()).filter(Boolean);
    if (filtered.length === 0) return;

    const x = options?.x ?? MARGIN_X;
    const width = options?.width ?? CONTENT_W;
    const size = options?.size ?? 10.5;
    const lineH = Math.round(size * 1.58);
    const font = makeFont(size, 400);
    const indent = 14;

    for (const item of filtered) {
      const lines = this.wrapText(item, width - indent, font);
      // Keep short bullets intact; paginate only if a single bullet is very long
      if (lines.length <= 6) {
        this.ensureSpace(lines.length * lineH + 3);
      } else {
        this.ensureSpace(lineH * 2);
      }
      for (let i = 0; i < lines.length; i++) {
        this.ensureSpace(lineH);
        this.ctx.font = font;
        this.ctx.fillStyle = COLORS.body;
        if (i === 0) {
          this.ctx.fillText('・', x, this.cursorY);
        }
        this.ctx.fillText(lines[i], x + indent, this.cursorY);
        this.cursorY += lineH;
      }
      this.cursorY += 3;
    }
    this.cursorY += options?.afterSpace ?? 6;
  }

  public drawKeyValueBox(rows: Array<{ label: string; value: string }>): void {
    const cleanRows = rows.filter((r) => r.value.trim().length > 0);
    if (cleanRows.length === 0) return;

    const padX = 14;
    const padY = 12;
    const labelW = 128;
    const valueW = CONTENT_W - padX * 2 - labelW - 10;
    const labelFont = makeFont(10, 600);
    const valFont = makeFont(10.5, 400);
    const lineH = 16.5;

    const measured = cleanRows.map((r) => ({
      labelLines: this.wrapText(r.label, labelW, labelFont),
      valueLines: this.wrapText(r.value.trim(), valueW, valFont),
    }));

    const rowHeights = measured.map(
      (m) => Math.max(m.labelLines.length, m.valueLines.length) * lineH + 6
    );
    const totalH = padY * 2 + rowHeights.reduce((a, b) => a + b, 0);

    if (totalH <= USABLE_H) {
      this.ensureSpace(totalH);
      const startY = this.cursorY;
      this.drawRoundedRect(MARGIN_X, startY, CONTENT_W, totalH, 6, COLORS.surface, COLORS.hairline);
      let y = startY + padY;
      for (let i = 0; i < measured.length; i++) {
        const m = measured[i];
        this.ctx.font = labelFont;
        this.ctx.fillStyle = COLORS.muted;
        m.labelLines.forEach((line, idx) => this.ctx.fillText(line, MARGIN_X + padX, y + idx * lineH));

        this.ctx.font = valFont;
        this.ctx.fillStyle = COLORS.ink;
        m.valueLines.forEach((line, idx) =>
          this.ctx.fillText(line, MARGIN_X + padX + labelW + 10, y + idx * lineH)
        );

        y += rowHeights[i];
      }
      this.cursorY = startY + totalH + 10;
      return;
    }

    // Fallback for extra-tall key-value sets: render row by row with page breaks
    for (let i = 0; i < cleanRows.length; i++) {
      this.drawSubHeading(cleanRows[i].label);
      this.drawParagraph(cleanRows[i].value);
    }
  }

  public drawMarkdown(rawMarkdown: string, options?: { x?: number; width?: number; continuationTitle?: string }): void {
    const blocks = parseMarkdownBlocks(rawMarkdown);
    if (blocks.length === 0) return;
    const x = options?.x ?? MARGIN_X;
    const width = options?.width ?? CONTENT_W;

    for (const block of blocks) {
      if (block.kind === 'h1' || block.kind === 'h2' || block.kind === 'h3') {
        const size = block.kind === 'h1' ? 12.5 : block.kind === 'h2' ? 11.5 : 10.5;
        const lineH = Math.round(size * 1.5);
        const font = makeFont(size, 700);
        const lines = this.wrapText(block.text, width, font);
        const broke = this.ensureSpace(lines.length * lineH + 38);
        if (broke && options?.continuationTitle) {
          this.drawContinuationBar(options.continuationTitle);
        }
        this.cursorY += 4;
        this.ctx.font = font;
        this.ctx.fillStyle = COLORS.ink;
        for (const line of lines) {
          this.ctx.fillText(line, x, this.cursorY);
          this.cursorY += lineH;
        }
        this.cursorY += 3;
      } else if (block.kind === 'bullet') {
        const font = makeFont(10.5, 400);
        const lineH = 16.5;
        const indent = 14;
        const lines = this.wrapText(block.text, width - indent, font);
        for (let i = 0; i < lines.length; i++) {
          const broke = this.ensureSpace(lineH);
          if (broke && options?.continuationTitle) {
            this.drawContinuationBar(options.continuationTitle);
          }
          this.ctx.font = font;
          this.ctx.fillStyle = COLORS.body;
          if (i === 0) this.ctx.fillText('・', x, this.cursorY);
          this.ctx.fillText(lines[i], x + indent, this.cursorY);
          this.cursorY += lineH;
        }
        this.cursorY += 2;
      } else {
        const font = makeFont(10.5, 400);
        const lineH = 17;
        const lines = this.wrapText(block.text, width, font);
        for (const line of lines) {
          const broke = this.ensureSpace(lineH);
          if (broke && options?.continuationTitle) {
            this.drawContinuationBar(options.continuationTitle);
          }
          if (line.length > 0) {
            this.ctx.font = font;
            this.ctx.fillStyle = COLORS.body;
            this.ctx.fillText(line, x, this.cursorY);
          }
          this.cursorY += lineH;
        }
        this.cursorY += 6;
      }
    }
  }

  private drawContinuationBar(title: string): void {
    const font = makeFont(9.5, 600);
    const lines = this.wrapText(`${title}（前ページからの続き）`, CONTENT_W, font);
    this.ctx.font = font;
    this.ctx.fillStyle = COLORS.muted;
    for (const line of lines) {
      this.ctx.fillText(line, MARGIN_X, this.cursorY);
      this.cursorY += 14;
    }
    this.ctx.strokeStyle = COLORS.hairline;
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(MARGIN_X, this.cursorY);
    this.ctx.lineTo(MARGIN_X + CONTENT_W, this.cursorY);
    this.ctx.stroke();
    this.cursorY += 8;
  }

  private measureCardHeight(card: CardSpec): number {
    const padX = 16;
    const innerW = CONTENT_W - padX * 2;
    let h = 14; // top pad

    const titleLines = this.wrapText(card.title, innerW, makeFont(11.5, 700));
    h += titleLines.length * 17.5;

    if (card.subtitle) {
      const subLines = this.wrapText(card.subtitle, innerW, makeFont(9.5, 500));
      h += 2 + subLines.length * 14;
    }
    if (card.meta) {
      const metaLines = this.wrapText(card.meta, innerW, makeFont(9.5, 400));
      h += 2 + metaLines.length * 14;
    }

    const nonEmptySections = card.sections.filter(
      (s) =>
        (s.text && s.text.trim()) ||
        (s.markdown && s.markdown.trim()) ||
        (s.bullets && s.bullets.some((b) => b.trim()))
    );

    if (nonEmptySections.length > 0) {
      h += 10; // divider + gap
      for (const sec of nonEmptySections) {
        if (sec.label) {
          const lLines = this.wrapText(sec.label, innerW, makeFont(9.5, 600));
          h += lLines.length * 14 + 2;
        }
        if (sec.text && sec.text.trim()) {
          const lines = this.wrapText(sec.text.trim(), innerW, makeFont(10, 400));
          h += lines.length * 16 + 6;
        }
        if (sec.bullets && sec.bullets.length > 0) {
          for (const b of sec.bullets) {
            if (!b.trim()) continue;
            const lines = this.wrapText(b.trim(), innerW - 14, makeFont(10, 400));
            h += lines.length * 15.5 + 2;
          }
          h += 4;
        }
        if (sec.markdown && sec.markdown.trim()) {
          const mdBlocks = parseMarkdownBlocks(sec.markdown);
          for (const mb of mdBlocks) {
            const font =
              mb.kind === 'h1' || mb.kind === 'h2' || mb.kind === 'h3'
                ? makeFont(10.5, 700)
                : makeFont(10, 400);
            const w = mb.kind === 'bullet' ? innerW - 14 : innerW;
            const lines = this.wrapText(mb.text, w, font);
            h += lines.length * 16 + (mb.kind === 'bullet' ? 2 : 6);
          }
        }
      }
    }

    h += 10; // bottom pad
    return h;
  }

  /**
   * Draws an item card atomically (never split across pages) if it fits on one page,
   * or falls back to clean paragraph-paginated flow with continuation headers if it exceeds 1 page.
   */
  public drawCard(card: CardSpec): void {
    const totalH = this.measureCardHeight(card);

    if (totalH <= USABLE_H) {
      this.ensureSpace(totalH);
      const x = MARGIN_X;
      const startY = this.cursorY;
      const padX = 16;
      const innerW = CONTENT_W - padX * 2;

      this.drawRoundedRect(x, startY, CONTENT_W, totalH, 6, COLORS.white, COLORS.hairline);

      let y = startY + 14;
      const titleFont = makeFont(11.5, 700);
      this.ctx.font = titleFont;
      this.ctx.fillStyle = COLORS.ink;
      for (const line of this.wrapText(card.title, innerW, titleFont)) {
        this.ctx.fillText(line, x + padX, y);
        y += 17.5;
      }

      if (card.subtitle) {
        y += 2;
        const subFont = makeFont(9.5, 500);
        this.ctx.font = subFont;
        this.ctx.fillStyle = COLORS.accent;
        for (const line of this.wrapText(card.subtitle, innerW, subFont)) {
          this.ctx.fillText(line, x + padX, y);
          y += 14;
        }
      }

      if (card.meta) {
        y += 2;
        const metaFont = makeFont(9.5, 400);
        this.ctx.font = metaFont;
        this.ctx.fillStyle = COLORS.muted;
        for (const line of this.wrapText(card.meta, innerW, metaFont)) {
          this.ctx.fillText(line, x + padX, y);
          y += 14;
        }
      }

      const nonEmptySections = card.sections.filter(
        (s) =>
          (s.text && s.text.trim()) ||
          (s.markdown && s.markdown.trim()) ||
          (s.bullets && s.bullets.some((b) => b.trim()))
      );

      if (nonEmptySections.length > 0) {
        y += 4;
        this.ctx.strokeStyle = COLORS.hairline;
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();
        this.ctx.moveTo(x + padX, y);
        this.ctx.lineTo(x + CONTENT_W - padX, y);
        this.ctx.stroke();
        y += 6;

        for (const sec of nonEmptySections) {
          if (sec.label) {
            const labelFont = makeFont(9.5, 600);
            this.ctx.font = labelFont;
            this.ctx.fillStyle = COLORS.muted;
            for (const line of this.wrapText(sec.label, innerW, labelFont)) {
              this.ctx.fillText(line, x + padX, y);
              y += 14;
            }
            y += 2;
          }
          if (sec.text && sec.text.trim()) {
            const bodyFont = makeFont(10, 400);
            this.ctx.font = bodyFont;
            this.ctx.fillStyle = COLORS.body;
            for (const line of this.wrapText(sec.text.trim(), innerW, bodyFont)) {
              if (line.length > 0) this.ctx.fillText(line, x + padX, y);
              y += 16;
            }
            y += 6;
          }
          if (sec.bullets && sec.bullets.length > 0) {
            const bodyFont = makeFont(10, 400);
            this.ctx.font = bodyFont;
            this.ctx.fillStyle = COLORS.body;
            for (const b of sec.bullets) {
              if (!b.trim()) continue;
              const bLines = this.wrapText(b.trim(), innerW - 14, bodyFont);
              bLines.forEach((line, idx) => {
                if (idx === 0) this.ctx.fillText('・', x + padX, y);
                this.ctx.fillText(line, x + padX + 14, y);
                y += 15.5;
              });
              y += 2;
            }
            y += 4;
          }
          if (sec.markdown && sec.markdown.trim()) {
            const mdBlocks = parseMarkdownBlocks(sec.markdown);
            for (const mb of mdBlocks) {
              const isHead = mb.kind === 'h1' || mb.kind === 'h2' || mb.kind === 'h3';
              const font = isHead ? makeFont(10.5, 700) : makeFont(10, 400);
              const w = mb.kind === 'bullet' ? innerW - 14 : innerW;
              this.ctx.font = font;
              this.ctx.fillStyle = isHead ? COLORS.ink : COLORS.body;
              const lines = this.wrapText(mb.text, w, font);
              lines.forEach((line, idx) => {
                if (mb.kind === 'bullet' && idx === 0) this.ctx.fillText('・', x + padX, y);
                this.ctx.fillText(line, x + padX + (mb.kind === 'bullet' ? 14 : 0), y);
                y += 16;
              });
              y += mb.kind === 'bullet' ? 2 : 6;
            }
          }
        }
      }

      this.cursorY = startY + totalH + 10;
      return;
    }

    // Long card (> 1 page): flow smoothly across pages without clipping a single line
    this.drawFlowingItem(card);
  }

  public drawFlowingItem(card: CardSpec): void {
    const titleFont = makeFont(12, 700);
    const titleLines = this.wrapText(card.title, CONTENT_W - 24, titleFont);
    const subLines = card.subtitle ? this.wrapText(card.subtitle, CONTENT_W - 24, makeFont(9.5, 500)) : [];
    const metaLines = card.meta ? this.wrapText(card.meta, CONTENT_W - 24, makeFont(9.5, 400)) : [];
    const headH =
      20 +
      titleLines.length * 18 +
      (subLines.length > 0 ? subLines.length * 14 + 2 : 0) +
      (metaLines.length > 0 ? metaLines.length * 14 + 2 : 0);

    // Ensure header + initial body lines stay together
    this.ensureSpace(headH + 68);

    const x = MARGIN_X;
    this.drawRoundedRect(x, this.cursorY, CONTENT_W, headH, 6, COLORS.surface, COLORS.border);
    let y = this.cursorY + 10;

    this.ctx.font = titleFont;
    this.ctx.fillStyle = COLORS.ink;
    for (const line of titleLines) {
      this.ctx.fillText(line, x + 12, y);
      y += 18;
    }
    if (subLines.length > 0) {
      y += 2;
      this.ctx.font = makeFont(9.5, 500);
      this.ctx.fillStyle = COLORS.accent;
      for (const line of subLines) {
        this.ctx.fillText(line, x + 12, y);
        y += 14;
      }
    }
    if (metaLines.length > 0) {
      y += 2;
      this.ctx.font = makeFont(9.5, 400);
      this.ctx.fillStyle = COLORS.muted;
      for (const line of metaLines) {
        this.ctx.fillText(line, x + 12, y);
        y += 14;
      }
    }

    this.cursorY += headH + 10;

    for (const sec of card.sections) {
      const hasText = Boolean(sec.text && sec.text.trim());
      const hasMd = Boolean(sec.markdown && sec.markdown.trim());
      const hasBullets = Boolean(sec.bullets && sec.bullets.some((b) => b.trim()));
      if (!hasText && !hasMd && !hasBullets) continue;

      if (sec.label) {
        const labelFont = makeFont(10, 700);
        const lLines = this.wrapText(sec.label, CONTENT_W - 8, labelFont);
        const broke = this.ensureSpace(lLines.length * 15 + 36);
        if (broke) this.drawContinuationBar(card.title);
        this.ctx.font = labelFont;
        this.ctx.fillStyle = COLORS.ink;
        for (const line of lLines) {
          this.ctx.fillText(line, MARGIN_X + 4, this.cursorY);
          this.cursorY += 15;
        }
        this.cursorY += 3;
      }

      if (hasText && sec.text) {
        const bodyFont = makeFont(10.2, 400);
        const lineH = 16.5;
        const lines = this.wrapText(sec.text.trim(), CONTENT_W - 8, bodyFont);
        for (const line of lines) {
          const broke = this.ensureSpace(lineH);
          if (broke) this.drawContinuationBar(card.title);
          if (line.length > 0) {
            this.ctx.font = bodyFont;
            this.ctx.fillStyle = COLORS.body;
            this.ctx.fillText(line, MARGIN_X + 4, this.cursorY);
          }
          this.cursorY += lineH;
        }
        this.cursorY += 8;
      }

      if (hasBullets && sec.bullets) {
        const bodyFont = makeFont(10.2, 400);
        const lineH = 16;
        for (const b of sec.bullets) {
          if (!b.trim()) continue;
          const lines = this.wrapText(b.trim(), CONTENT_W - 22, bodyFont);
          for (let i = 0; i < lines.length; i++) {
            const broke = this.ensureSpace(lineH);
            if (broke) this.drawContinuationBar(card.title);
            this.ctx.font = bodyFont;
            this.ctx.fillStyle = COLORS.body;
            if (i === 0) this.ctx.fillText('・', MARGIN_X + 4, this.cursorY);
            this.ctx.fillText(lines[i], MARGIN_X + 18, this.cursorY);
            this.cursorY += lineH;
          }
          this.cursorY += 2;
        }
        this.cursorY += 6;
      }

      if (hasMd && sec.markdown) {
        this.drawMarkdown(sec.markdown, {
          x: MARGIN_X + 4,
          width: CONTENT_W - 8,
          continuationTitle: card.title,
        });
        this.cursorY += 4;
      }
    }

    // Subtle closing divider
    this.ctx.strokeStyle = COLORS.hairline;
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(MARGIN_X, this.cursorY);
    this.ctx.lineTo(MARGIN_X + CONTENT_W, this.cursorY);
    this.ctx.stroke();
    this.cursorY += 14;
  }

  public drawTable(columns: TableColumn[], rows: string[][]): void {
    if (rows.length === 0) return;
    const headFont = makeFont(9.5, 600);
    const cellPadX = 7;
    const cellPadY = 7;
    const lineH = 14.5;

    const measureRow = (cells: string[], isHeader: boolean) => {
      const wrapped = columns.map((col, idx) => {
        const font = isHeader ? headFont : makeFont(9.5, 400, col.mono);
        const text = cells[idx] ?? '';
        return {
          font,
          lines: this.wrapText(text, Math.max(24, col.width - cellPadX * 2), font),
        };
      });
      const maxLines = Math.max(1, ...wrapped.map((w) => w.lines.length));
      return { wrapped, height: maxLines * lineH + cellPadY * 2 };
    };

    const headerMeasured = measureRow(
      columns.map((c) => c.header),
      true
    );

    const drawHeaderRow = () => {
      const y = this.cursorY;
      this.ctx.fillStyle = COLORS.surface;
      this.ctx.fillRect(MARGIN_X, y, CONTENT_W, headerMeasured.height);
      this.ctx.strokeStyle = COLORS.border;
      this.ctx.lineWidth = 1;
      this.ctx.strokeRect(MARGIN_X, y, CONTENT_W, headerMeasured.height);

      let cx = MARGIN_X;
      columns.forEach((col, idx) => {
        if (idx > 0) {
          this.ctx.beginPath();
          this.ctx.moveTo(cx, y);
          this.ctx.lineTo(cx, y + headerMeasured.height);
          this.ctx.stroke();
        }
        const cell = headerMeasured.wrapped[idx];
        this.ctx.font = cell.font;
        this.ctx.fillStyle = COLORS.ink;
        cell.lines.forEach((line, lIdx) => {
          this.ctx.fillText(line, cx + cellPadX, y + cellPadY + lIdx * lineH);
        });
        cx += col.width;
      });
      this.cursorY = y + headerMeasured.height;
    };

    // Ensure header + first data row fit together
    const firstRow = measureRow(rows[0], false);
    this.ensureSpace(headerMeasured.height + Math.min(firstRow.height, 140));
    drawHeaderRow();

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const rowData = rows[rIdx];
      const measured = measureRow(rowData, false);

      // If a single row is unusually huge (> usable space), render cleanly as a flowing card instead of clipping
      if (measured.height > USABLE_H - headerMeasured.height - 10) {
        this.cursorY += 8;
        this.drawFlowingItem({
          title: rowData[0] || `項目 ${rIdx + 1}`,
          sections: columns.slice(1).map((col, idx) => ({
            label: col.header,
            text: rowData[idx + 1] ?? '',
          })),
        });
        if (rIdx + 1 < rows.length) {
          this.ensureSpace(headerMeasured.height + 60);
          drawHeaderRow();
        }
        continue;
      }

      if (this.cursorY + measured.height > BODY_BOTTOM_Y) {
        this.addNewPage();
        drawHeaderRow();
      }

      const y = this.cursorY;
      this.ctx.fillStyle = rIdx % 2 === 1 ? '#fcfdff' : COLORS.white;
      this.ctx.fillRect(MARGIN_X, y, CONTENT_W, measured.height);
      this.ctx.strokeStyle = COLORS.hairline;
      this.ctx.lineWidth = 1;
      this.ctx.strokeRect(MARGIN_X, y, CONTENT_W, measured.height);

      let cx = MARGIN_X;
      columns.forEach((col, idx) => {
        if (idx > 0) {
          this.ctx.beginPath();
          this.ctx.moveTo(cx, y);
          this.ctx.lineTo(cx, y + measured.height);
          this.ctx.stroke();
        }
        const cell = measured.wrapped[idx];
        this.ctx.font = cell.font;
        this.ctx.fillStyle = COLORS.body;
        cell.lines.forEach((line, lIdx) => {
          this.ctx.fillText(line, cx + cellPadX, y + cellPadY + lIdx * lineH);
        });
        cx += col.width;
      });

      this.cursorY = y + measured.height;
    }

    this.cursorY += 12;
  }

  private drawRoundedRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: string,
    stroke: string
  ): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  public finalizeToPdf(fileName: string): { fileName: string; pageCount: number } {
    const total = this.pages.length;

    // Stamp crisp running headers (pages 2+) and footers (all pages)
    this.pages.forEach((canvas, index) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const pageNum = index + 1;

      if (pageNum > 1) {
        ctx.font = makeFont(9, 500);
        ctx.fillStyle = COLORS.subtle;
        ctx.fillText(this.runningTitle, MARGIN_X, 26);

        const dateW = ctx.measureText(this.dateLabel).width;
        ctx.fillText(this.dateLabel, PAGE_W - MARGIN_X - dateW, 26);

        ctx.strokeStyle = COLORS.hairline;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN_X, 44);
        ctx.lineTo(PAGE_W - MARGIN_X, 44);
        ctx.stroke();
      }

      // Bottom footer
      ctx.strokeStyle = COLORS.hairline;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, 1072);
      ctx.lineTo(PAGE_W - MARGIN_X, 1072);
      ctx.stroke();

      ctx.font = makeFont(9, 400);
      ctx.fillStyle = COLORS.subtle;
      ctx.fillText(`CareerForge AI · 作成日 ${this.dateLabel}`, MARGIN_X, 1082);

      const pageLabel = `${pageNum} / ${total}`;
      ctx.font = makeFont(9, 500, true);
      ctx.fillStyle = COLORS.muted;
      const labelW = ctx.measureText(pageLabel).width;
      ctx.fillText(pageLabel, PAGE_W - MARGIN_X - labelW, 1082);
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    this.pages.forEach((canvas, idx) => {
      if (idx > 0) pdf.addPage('a4', 'portrait');
      const dataUrl = canvas.toDataURL('image/png');
      pdf.addImage(dataUrl, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
    });

    pdf.save(fileName);
    return { fileName, pageCount: total };
  }
}

function renderStepToBuilder(
  builder: PaginatedPdfBuilder,
  workspace: WorkspaceData,
  stepId: StepId,
  options: { includeTranscripts: boolean; isFirstSection: boolean }
): void {
  const stepDef = STEPS.find((s) => s.id === stepId);
  if (!stepDef) return;
  const completed = workspace.completedSteps.includes(stepId);
  builder.drawStepHeader(stepDef, completed, options.isFirstSection);

  switch (stepId) {
    case 1: {
      if (workspace.experiences.length === 0 && workspace.skills.length === 0) {
        builder.drawMutedNote('登録された経歴・汎用スキルはまだありません。');
        return;
      }
      if (workspace.experiences.length > 0) {
        builder.drawSubHeading(`過去の業務・プロジェクト経験（${workspace.experiences.length}件）`);
        for (const exp of workspace.experiences) {
          builder.drawCard({
            title: exp.title,
            subtitle: [exp.organization, exp.period].filter(Boolean).join(' · ') || undefined,
            sections: [
              { label: '担当業務・役割', text: exp.description },
              { label: '主な成果・工夫', text: exp.achievements },
            ],
          });
        }
      }
      if (workspace.skills.length > 0) {
        builder.drawSubHeading(`特定された汎用スキル（${workspace.skills.length}件）`);
        for (const sk of workspace.skills) {
          builder.drawCard({
            title: sk.name,
            subtitle: sk.category,
            sections: [
              { label: '裏付けとなる経験・根拠', text: sk.evidence },
              { label: '将来のキャリアへの応用', text: sk.futureApplication },
              { label: '履歴書・面接でのアピール表現', text: sk.phrasing },
            ],
          });
        }
      }
      break;
    }

    case 2: {
      const id = workspace.identity;
      builder.drawKeyValueBox([
        { label: '目指す職種・役割', value: id.targetRole },
        { label: '志望業界・領域', value: id.targetIndustry },
        { label: '大切にする価値観', value: id.coreValues },
        { label: '届けたい価値', value: id.desiredImpact },
        { label: '文章トーン', value: id.tone },
      ]);
      if (id.selectedStatement.trim()) {
        builder.drawCard({
          title: 'キャリアアイデンティティステートメント（最終版）',
          sections: [
            { text: id.selectedStatement },
            { label: '30秒エレベーターピッチ', text: id.elevatorPitch },
            { label: '独自の価値提案（UVP）', bullets: id.valueProps },
          ],
        });
      }
      if (id.alternatives.length > 0) {
        builder.drawSubHeading('用途別バリエーション案');
        for (const alt of id.alternatives) {
          builder.drawCard({
            title: alt.label,
            subtitle: alt.useCase,
            sections: [{ text: alt.statement }],
          });
        }
      }
      break;
    }

    case 3: {
      const prefs = workspace.careerExplorerPrefs;
      builder.drawKeyValueBox([
        { label: '興味・関心領域', value: prefs.interests },
        { label: '理想の働き方', value: prefs.workStyle },
        { label: '重視する優先条件', value: prefs.priorities },
      ]);
      if (workspace.careerPaths.length === 0) {
        builder.drawMutedNote('キャリア候補はまだ生成されていません。');
        return;
      }
      builder.drawSubHeading(`探索したキャリア可能性（${workspace.careerPaths.length}件）`);
      for (const pathItem of workspace.careerPaths) {
        builder.drawCard({
          title: `${pathItem.bookmarked ? '★ ' : ''}${pathItem.title}`,
          subtitle: `${pathItem.industry}${pathItem.bookmarked ? ' · ターゲット登録済み' : ''}`,
          sections: [
            { label: '適合理由', text: pathItem.fitReason },
            { label: '活かせる汎用スキル', bullets: pathItem.leveragedSkills },
            { label: '補完すべきスキルギャップ', bullets: pathItem.skillGaps },
            { label: '90日間の移行・準備プラン', text: pathItem.transitionPlan },
          ],
        });
      }
      break;
    }

    case 4: {
      const plan = workspace.jobPlan;
      builder.drawKeyValueBox([
        { label: '活動期間 / 週稼働', value: `${plan.timelineWeeks}週間 · 週 ${plan.weeklyHours}時間` },
        { label: '希望入社時期', value: plan.targetStartDate },
        { label: '現在の状況', value: plan.currentStatus },
      ]);
      if (plan.strategySummary.trim()) {
        builder.drawCard({
          title: '求職活動の全体戦略',
          sections: [
            { text: plan.strategySummary },
            { label: '活動KPI目標', bullets: plan.kpis },
          ],
        });
      }
      if (plan.tasks.length > 0) {
        const done = plan.tasks.filter((t) => t.completed).length;
        builder.drawSubHeading(`週次マイルストーン・タスクリスト（完了 ${done}/${plan.tasks.length}件）`);
        builder.drawTable(
          [
            { header: '状態', width: 46, mono: true },
            { header: '時期', width: 78, mono: true },
            { header: '区分', width: 96 },
            { header: 'タスク内容・詳細', width: 474 },
          ],
          plan.tasks.map((t) => [
            t.completed ? '[済]' : '[未]',
            t.week || '-',
            t.category || '-',
            t.detail ? `${t.title}\n${t.detail}` : t.title,
          ])
        );
      }
      break;
    }

    case 5: {
      if (workspace.documents.length === 0) {
        builder.drawMutedNote('企業別のカスタマイズ書類はまだ作成されていません。');
        return;
      }
      for (const doc of workspace.documents) {
        renderTailoredDocument(builder, doc);
      }
      break;
    }

    case 6: {
      const entries = Object.values(workspace.onlinePresence);
      if (entries.length === 0) {
        builder.drawMutedNote('オンラインプレゼンス設計はまだ作成されていません。');
        return;
      }
      for (const p of entries) {
        builder.drawCard({
          title: p.platform,
          meta: p.updatedAt ? `更新日: ${p.updatedAt.slice(0, 10)}` : undefined,
          sections: [
            { label: 'ヘッドライン / 見出し', text: p.headline },
            { label: '自己紹介文（Bio）', text: p.bio },
            { label: '注目実績・プロジェクト紹介', text: p.featuredProjects },
            { label: '4週間の発信テーマカレンダー', bullets: p.contentCalendar },
            {
              label: 'プロフィール点検チェックリスト',
              bullets: p.auditChecklist.map((c) => `${c.done ? '[済] ' : '[未] '}${c.item}`),
            },
          ],
        });
      }
      break;
    }

    case 7: {
      if (workspace.applications.length === 0) {
        builder.drawMutedNote('登録された応募案件はまだありません。');
        return;
      }
      builder.drawSubHeading(`応募状況一覧（全${workspace.applications.length}件）`);
      builder.drawTable(
        [
          { header: '企業名 / ポジション', width: 204 },
          { header: 'ステータス / 優先度 / 経路', width: 136 },
          { header: '応募日 / 次回期限', width: 112, mono: true },
          { header: 'メモ・求人URL', width: 242 },
        ],
        workspace.applications.map((a) => [
          `${a.company}\n${a.role}`,
          `${a.status}（優先:${a.priority}）\n${a.platform}`,
          `応募: ${a.appliedDate || '-'}\n次回: ${a.nextActionDate || '-'}`,
          [a.notes, a.url].filter(Boolean).join('\n') || '-',
        ])
      );
      break;
    }

    case 8: {
      if (workspace.contacts.length === 0) {
        builder.drawMutedNote('ネットワーキング連絡先はまだ登録されていません。');
        return;
      }
      builder.drawSubHeading(`ネットワーキング連絡先・アウトリーチ下書き（${workspace.contacts.length}件）`);
      for (const c of workspace.contacts) {
        builder.drawCard({
          title: `${c.name}${c.company ? `（${c.company}）` : ''}`,
          subtitle: [c.role, c.relationship, c.channel].filter(Boolean).join(' · '),
          meta: `ステータス: ${c.status}${c.lastContactDate ? ` · 最終連絡日: ${c.lastContactDate}` : ''}`,
          sections: [
            { label: 'メモ・共通点', text: c.notes },
            { label: 'アウトリーチ下書き', text: c.outreachDraft },
          ],
        });
      }
      break;
    }

    case 9: {
      const sa = workspace.strategicApproach;
      builder.drawKeyValueBox([
        { label: '関心企業・領域', value: sa.targetCompaniesNote },
        { label: 'ネットワーキング目標', value: sa.networkingGoal },
      ]);
      if (sa.strategyOverview.trim()) {
        builder.drawCard({
          title: 'ネットワーク主導の求職戦略',
          sections: [{ text: sa.strategyOverview }],
        });
      }
      if (sa.channels.length > 0) {
        builder.drawSubHeading('チャネル別アプローチ戦術');
        builder.drawTable(
          [
            { header: 'チャネル', width: 148 },
            { header: '推奨ペース', width: 96 },
            { header: '具体的な戦術・動き方', width: 450 },
          ],
          sa.channels.map((ch) => [ch.name, ch.frequency, ch.tactics])
        );
      }
      if (sa.informationalQuestions.length > 0) {
        builder.drawSubHeading('情報収集面談（カジュアル面談）の質問リスト');
        builder.drawBulletList(sa.informationalQuestions);
      }
      if (sa.actionItems.length > 0) {
        builder.drawSubHeading('実行チェックリスト');
        builder.drawBulletList(sa.actionItems.map((a) => `${a.done ? '[済] ' : '[未] '}${a.text}`));
      }
      break;
    }

    case 10: {
      const ip = workspace.interviewPrep;
      builder.drawKeyValueBox([
        { label: '想定する面接形式', value: ip.selectedFormat },
        { label: '対象ポジション・企業', value: ip.targetRoleContext },
      ]);
      if (ip.pitch1Min.trim()) {
        builder.drawCard({
          title: '1分自己紹介スクリプト',
          sections: [{ text: ip.pitch1Min }],
        });
      }
      if (ip.pitch3Min.trim()) {
        builder.drawCard({
          title: '3分キャリアプレゼンスクリプト',
          sections: [{ text: ip.pitch3Min }],
        });
      }
      if (ip.presentationOutline.trim()) {
        builder.drawCard({
          title: '5分プレゼンテーション構成案',
          sections: [{ markdown: ip.presentationOutline }],
        });
      }
      if (ip.firstImpressionTips.length > 0) {
        builder.drawSubHeading('開始3分で強い第一印象を与えるポイント');
        builder.drawBulletList(ip.firstImpressionTips);
      }
      if (ip.formatChecklist.length > 0) {
        builder.drawSubHeading('面接形式別 事前チェックリスト');
        builder.drawBulletList(ip.formatChecklist.map((c) => `${c.done ? '[済] ' : '[未] '}${c.item}`));
      }
      break;
    }

    case 11: {
      if (workspace.starStories.length > 0) {
        builder.drawSubHeading(`STARメソッド回答ライブラリ（${workspace.starStories.length}件）`);
        for (const s of workspace.starStories) {
          builder.drawCard({
            title: `Q. ${s.question}`,
            subtitle: s.tags || undefined,
            sections: [
              { label: 'S（状況）', text: s.situation },
              { label: 'T（課題・役割）', text: s.task },
              { label: 'A（行動）', text: s.action },
              { label: 'R（成果）', text: s.result },
              { label: '完成版STAR回答', text: s.polishedAnswer },
              { label: '想定される深掘り質問', bullets: s.followUpQuestions },
            ],
          });
        }
      }
      if (workspace.companyNotebooks.length > 0) {
        builder.drawSubHeading(`企業調査ノート（${workspace.companyNotebooks.length}社）`);
        for (const nb of workspace.companyNotebooks) {
          builder.drawCard({
            title: `${nb.company} — ${nb.role}`,
            meta: nb.updatedAt ? `作成日: ${nb.updatedAt.slice(0, 10)}` : undefined,
            sections: [
              { label: '企業調査ブリーフィング', markdown: nb.researchMarkdown },
              { label: '面接で使える逆質問リスト', bullets: nb.reverseQuestions },
              { label: '自分のメモ', text: nb.userNotes },
              {
                label: '参照ソースURL',
                bullets: nb.sources.map((src) => `${src.title || '参照リンク'}: ${src.uri}`),
              },
            ],
          });
        }
      }
      if (workspace.starStories.length === 0 && workspace.companyNotebooks.length === 0) {
        builder.drawMutedNote('STARエピソード・企業調査ノートはまだ登録されていません。');
      }
      break;
    }

    case 12: {
      if (workspace.mockSessions.length > 0) {
        builder.drawSubHeading(`模擬面接の履歴・AI講評（${workspace.mockSessions.length}件）`);
        for (const ms of workspace.mockSessions) {
          const modeLabel = ms.mode === 'live-voice' ? 'Gemini Live 音声模擬面接' : 'テキスト模擬面接';
          const sections: CardSection[] = [
            { label: 'AI面接コーチ講評', markdown: ms.feedbackMarkdown },
          ];
          if (options.includeTranscripts && ms.transcript.length > 0) {
            sections.push({
              label: `対話ログ（全${ms.transcript.length}発話）`,
              bullets: ms.transcript.map(
                (t) => `${t.role === 'interviewer' ? '【面接官】' : '【候補者】'} ${t.text}`
              ),
            });
          }
          builder.drawCard({
            title: `${ms.company} — ${ms.role}`,
            subtitle: `${modeLabel} · ${ms.persona}`,
            meta: ms.createdAt ? `実施日: ${ms.createdAt.slice(0, 10)}` : undefined,
            sections,
          });
        }
      }

      const fu = workspace.followUp;
      const hasFollowUp = Boolean(
        fu.company.trim() ||
          fu.thankYouEmail.trim() ||
          fu.checkInEmail.trim() ||
          fu.reflectionNotes.trim() ||
          fu.followUpChecklist.length > 0
      );
      if (hasFollowUp) {
        builder.drawSubHeading('面接後フォローアップ戦略・メール文案');
        builder.drawKeyValueBox([
          { label: '対象企業 / 職種', value: [fu.company, fu.role].filter(Boolean).join(' · ') },
          { label: '面接官氏名・役職', value: fu.interviewerName },
          { label: '面接で印象に残った点', value: fu.interviewHighlights },
        ]);
        if (fu.thankYouEmail.trim()) {
          builder.drawCard({
            title: '24時間以内のお礼メール文案',
            sections: [{ text: fu.thankYouEmail }],
          });
        }
        if (fu.checkInEmail.trim()) {
          builder.drawCard({
            title: '1週間後の状況確認メール文案',
            sections: [{ text: fu.checkInEmail }],
          });
        }
        if (fu.reflectionNotes.trim()) {
          builder.drawCard({
            title: '面接振り返りメモ',
            sections: [{ text: fu.reflectionNotes }],
          });
        }
        if (fu.followUpChecklist.length > 0) {
          builder.drawSubHeading('面接後フォローアップチェックリスト');
          builder.drawBulletList(fu.followUpChecklist.map((c) => `${c.done ? '[済] ' : '[未] '}${c.item}`));
        }
      }

      if (workspace.mockSessions.length === 0 && !hasFollowUp) {
        builder.drawMutedNote('模擬面接ログ・フォローアップ情報はまだありません。');
      }
      break;
    }
  }
}

function renderTailoredDocument(builder: PaginatedPdfBuilder, doc: TailoredDocument): void {
  builder.drawCard({
    title: `${doc.company} — ${doc.role}`,
    meta: doc.createdAt ? `作成日: ${doc.createdAt.slice(0, 10)}` : undefined,
    sections: [
      {
        label: '求人重要キーワード（ATS対策）',
        text: doc.atsKeywords.length > 0 ? doc.atsKeywords.join(' · ') : '',
      },
      { label: '職務要約（最適化版）', text: doc.resumeSummary },
      { label: '職務経歴書アピール実績', text: doc.resumeBullets },
      { label: 'カバーレター・志望動機', text: doc.coverLetter },
      { label: '通過率を高めるカスタマイズ助言', bullets: doc.customizationTips },
    ],
  });
}

export async function exportWorkspaceToPdf(
  workspace: WorkspaceData,
  options: PdfExportOptions
): Promise<{ fileName: string; pageCount: number }> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const dateStamp = formatDateStamp();

  // Dedicated single tailored application document mode (Step 5)
  if (options.scope === 'document') {
    const doc =
      workspace.documents.find((d) => d.id === options.documentId) ?? workspace.documents[0];
    if (!doc) {
      throw new Error('出力できる応募書類がありません。ステップ5で書類を作成してください。');
    }

    const title = `${doc.company} 応募書類セット`;
    const builder = new PaginatedPdfBuilder(`${doc.company} — ${doc.role}`, dateStamp);
    builder.drawCoverBanner({
      title,
      subtitle: `${doc.role} 向けカスタマイズ職務要約・実績・カバーレター`,
      metaLines: [
        { label: '応募先企業', value: doc.company },
        { label: '応募ポジション', value: doc.role },
        { label: '作成日', value: dateStamp },
        ...(doc.atsKeywords.length > 0
          ? [{ label: '重要キーワード', value: doc.atsKeywords.join(' / ') }]
          : []),
      ],
    });

    if (doc.resumeSummary.trim()) {
      builder.drawCard({
        title: '職務要約',
        sections: [{ text: doc.resumeSummary }],
      });
    }
    if (doc.resumeBullets.trim()) {
      builder.drawCard({
        title: '職務経歴・主な実績',
        sections: [{ text: doc.resumeBullets }],
      });
    }
    if (doc.coverLetter.trim()) {
      builder.drawCard({
        title: 'カバーレター・志望動機',
        sections: [{ text: doc.coverLetter }],
      });
    }
    if (doc.customizationTips.length > 0) {
      builder.drawCard({
        title: '応募前チェック・強調ポイント',
        sections: [{ bullets: doc.customizationTips }],
      });
    }

    const fileName = `${sanitizeFileName(`${doc.company}_${doc.role}`)}_応募書類_${dateStamp}.pdf`;
    return builder.finalizeToPdf(fileName);
  }

  // Step-based export (current / all / selected)
  const skipEmpty = options.skipEmptySteps ?? true;
  const includeTranscripts = options.includeTranscripts ?? true;
  let targetStepIds: StepId[] = [];

  if (options.scope === 'current' && options.activeStep) {
    targetStepIds = [options.activeStep];
  } else if (options.scope === 'selected' && options.selectedSteps && options.selectedSteps.length > 0) {
    targetStepIds = [...options.selectedSteps].sort((a, b) => a - b);
  } else {
    targetStepIds = STEPS.map((s) => s.id);
    if (skipEmpty) {
      const populated = targetStepIds.filter((id) => hasStepData(workspace, id));
      if (populated.length > 0) {
        targetStepIds = populated;
      }
    }
  }

  const singleStepDef =
    options.scope === 'current' && targetStepIds.length === 1
      ? STEPS.find((s) => s.id === targetStepIds[0])
      : undefined;

  const docTitle = singleStepDef
    ? `CareerForge AI — ステップ${String(singleStepDef.id).padStart(2, '0')} レポート`
    : 'CareerForge AI — キャリア設計・就職活動レポート';

  const docSubtitle = singleStepDef
    ? singleStepDef.title
    : '12ステップの自己分析・応募書類・企業調査・面接対策まとめ';

  const metaLines: Array<{ label: string; value: string }> = [
    { label: '作成日', value: dateStamp },
    { label: '進捗状況', value: `完了ステップ ${workspace.completedSteps.length} / ${STEPS.length}` },
  ];
  if (workspace.identity.targetRole || workspace.identity.targetIndustry) {
    metaLines.push({
      label: 'ターゲット領域',
      value: [workspace.identity.targetRole, workspace.identity.targetIndustry].filter(Boolean).join(' / '),
    });
  }
  metaLines.push({
    label: '出力対象',
    value:
      targetStepIds.length === STEPS.length
        ? '全12ステップ'
        : targetStepIds.map((id) => `Step ${String(id).padStart(2, '0')}`).join(', '),
  });

  const builder = new PaginatedPdfBuilder(docTitle, dateStamp);
  builder.drawCoverBanner({
    title: docTitle,
    subtitle: docSubtitle,
    metaLines,
  });

  targetStepIds.forEach((stepId, index) => {
    renderStepToBuilder(builder, workspace, stepId, {
      includeTranscripts,
      isFirstSection: index === 0,
    });
    builder.addSpace(10);
  });

  if (options.includeAdvisorChat && workspace.advisorChat.length > 0) {
    builder.ensureSpace(120);
    builder.drawSubHeading(`付録：AIキャリア相談チャット履歴（${workspace.advisorChat.length}件）`);
    for (const msg of workspace.advisorChat) {
      const speaker = msg.role === 'user' ? 'あなた' : 'AIキャリアコンサルタント';
      const stepTag = msg.stepId ? `Step ${String(msg.stepId).padStart(2, '0')}` : '';
      builder.drawCard({
        title: speaker,
        meta: [stepTag, msg.timestamp ? msg.timestamp.slice(0, 16).replace('T', ' ') : '']
          .filter(Boolean)
          .join(' · '),
        sections: [{ markdown: msg.text }],
      });
    }
  }

  const fileName = singleStepDef
    ? `careerforge-step${String(singleStepDef.id).padStart(2, '0')}-${dateStamp}.pdf`
    : `careerforge-report-${dateStamp}.pdf`;

  return builder.finalizeToPdf(fileName);
}
