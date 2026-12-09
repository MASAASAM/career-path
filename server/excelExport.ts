import ExcelJS from 'exceljs';
import type { StepId, WorkspaceData } from '../src/types.ts';
import {
  buildExportFileName,
  formatReadableDate,
  getStepDataSummary,
  resolveIncludedSteps,
  type OfficeExportOptions,
} from './exportShared.ts';

const FONT_NAME = 'Yu Gothic';
const HEADER_FILL = 'FF1E3A8A';
const SUBHEADER_FILL = 'FFEFF6FF';
const ZEBRA_FILL = 'FFF8FAFC';
const BORDER_COLOR = 'FFCBD5E1';
const INK_COLOR = 'FF0F172A';
const BODY_COLOR = 'FF334155';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER_COLOR } },
  bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
  left: { style: 'thin', color: { argb: BORDER_COLOR } },
  right: { style: 'thin', color: { argb: BORDER_COLOR } },
};

function safeCellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value).replace(/\r\n/g, '\n');
  if (/^[=+@]/.test(str) || /^-[0-9A-Za-z(=]/.test(str)) {
    return ` ${str}`;
  }
  return str;
}

function estimateDisplayWidth(text: string): number {
  let maxLine = 0;
  for (const line of text.split('\n')) {
    let w = 0;
    for (const ch of line) {
      w += ch.charCodeAt(0) > 255 ? 2 : 1;
    }
    if (w > maxLine) maxLine = w;
  }
  return maxLine;
}

function makeUniqueSheetName(workbook: ExcelJS.Workbook, rawName: string): string {
  const cleaned = rawName.replace(/[\\/*?:[\]]/g, '_').slice(0, 31) || 'Sheet';
  if (!workbook.getWorksheet(cleaned)) return cleaned;
  for (let i = 2; i < 99; i++) {
    const suffix = `_${i}`;
    const candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
    if (!workbook.getWorksheet(candidate)) return candidate;
  }
  return `Sheet_${Date.now().toString().slice(-6)}`;
}

function addTableSheet(
  workbook: ExcelJS.Workbook,
  rawName: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  options?: {
    minWidths?: number[];
    maxWidths?: number[];
    enableAutoFilter?: boolean;
  }
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(makeUniqueSheetName(workbook, rawName), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headerRow = sheet.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = THIN_BORDER;
  });

  const colMaxWidths = headers.map((h, i) =>
    Math.max(estimateDisplayWidth(h) + 4, options?.minWidths?.[i] ?? 12)
  );

  rows.forEach((rowVals, rIdx) => {
    const safeVals = rowVals.map((v) => (typeof v === 'number' ? v : safeCellText(v)));
    const row = sheet.addRow(safeVals);
    let maxLines = 1;

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const idx = colNumber - 1;
      const strVal = typeof cell.value === 'number' ? String(cell.value) : String(cell.value ?? '');
      const width = estimateDisplayWidth(strVal) + 3;
      const cap = options?.maxWidths?.[idx] ?? 54;
      colMaxWidths[idx] = Math.min(cap, Math.max(colMaxWidths[idx] ?? 12, width));

      const effectiveWidth = Math.max(10, colMaxWidths[idx] - 2);
      const lineCount = strVal
        .split('\n')
        .reduce((acc, l) => acc + Math.max(1, Math.ceil(estimateDisplayWidth(l) / effectiveWidth)), 0);
      if (lineCount > maxLines) maxLines = lineCount;

      cell.font = { name: FONT_NAME, size: 10, color: { argb: BODY_COLOR } };
      cell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
      cell.border = THIN_BORDER;
      if (rIdx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
    });

    row.height = Math.min(260, Math.max(20, maxLines * 15 + 6));
  });

  colMaxWidths.forEach((w, idx) => {
    const col = sheet.getColumn(idx + 1);
    col.width = Math.max(10, Math.min(options?.maxWidths?.[idx] ?? 58, w));
  });

  if (options?.enableAutoFilter !== false && headers.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, rows.length + 1), column: headers.length },
    };
  }

  return sheet;
}

function addKeyValueSheet(
  workbook: ExcelJS.Workbook,
  rawName: string,
  title: string,
  entries: Array<{ section?: string; label: string; value: string }>
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(makeUniqueSheetName(workbook, rawName), {
    views: [{ state: 'frozen', ySplit: 2 }],
  });

  const titleRow = sheet.addRow([safeCellText(title), '']);
  sheet.mergeCells(1, 1, 1, 2);
  titleRow.height = 28;
  titleRow.getCell(1).font = { name: FONT_NAME, size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
  titleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  const hdr = sheet.addRow(['項目', '内容']);
  hdr.height = 22;
  hdr.eachCell((cell) => {
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: INK_COLOR } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUBHEADER_FILL } };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  let lastSection = '';
  for (const item of entries) {
    if (item.section && item.section !== lastSection) {
      lastSection = item.section;
      const secRow = sheet.addRow([safeCellText(item.section), '']);
      sheet.mergeCells(secRow.number, 1, secRow.number, 2);
      secRow.height = 22;
      secRow.getCell(1).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF1D4ED8' } };
      secRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      secRow.getCell(1).border = THIN_BORDER;
      secRow.getCell(2).border = THIN_BORDER;
      secRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
    }

    const val = safeCellText(item.value || '—');
    const row = sheet.addRow([safeCellText(item.label), val]);
    const lineCount = val
      .split('\n')
      .reduce((acc, l) => acc + Math.max(1, Math.ceil(estimateDisplayWidth(l) / 72)), 0);
    row.height = Math.min(320, Math.max(20, lineCount * 15 + 6));

    row.getCell(1).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: INK_COLOR } };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
    row.getCell(1).alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
    row.getCell(1).border = THIN_BORDER;

    row.getCell(2).font = { name: FONT_NAME, size: 10, color: { argb: BODY_COLOR } };
    row.getCell(2).alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
    row.getCell(2).border = THIN_BORDER;
  }

  sheet.getColumn(1).width = 28;
  sheet.getColumn(2).width = 80;
  return sheet;
}

function addStepSheets(
  workbook: ExcelJS.Workbook,
  workspace: WorkspaceData,
  stepId: StepId,
  options: OfficeExportOptions
): void {
  switch (stepId) {
    case 1: {
      addTableSheet(
        workbook,
        '01_経歴一覧',
        ['順序', '職種・役割', '組織・企業名', '期間', '担当業務・プロジェクト', '定量成果・実績'],
        workspace.experiences.map((e, i) => [
          i + 1,
          e.title,
          e.organization,
          e.period,
          e.description,
          e.achievements,
        ]),
        { minWidths: [8, 22, 20, 18, 36, 36], maxWidths: [8, 32, 28, 24, 52, 52] }
      );
      addTableSheet(
        workbook,
        '01_汎用スキル',
        ['順序', 'スキル名', 'カテゴリ', '根拠となる実績', '将来の応用', '履歴書アピール表現'],
        workspace.skills.map((s, i) => [
          i + 1,
          s.name,
          s.category,
          s.evidence,
          s.futureApplication,
          s.phrasing,
        ]),
        { minWidths: [8, 22, 18, 32, 32, 32], maxWidths: [8, 32, 24, 48, 48, 48] }
      );
      break;
    }

    case 2: {
      const id = workspace.identity;
      const entries: Array<{ section?: string; label: string; value: string }> = [
        { section: '基本設定', label: '目指す職種・役割', value: id.targetRole },
        { section: '基本設定', label: '対象業界・領域', value: id.targetIndustry },
        { section: '基本設定', label: '大切にする価値観', value: id.coreValues },
        { section: '基本設定', label: '届けたいインパクト', value: id.desiredImpact },
        { section: '基本設定', label: '文章トーン', value: id.tone },
        { section: 'ステートメント', label: 'キャリアアイデンティティ', value: id.selectedStatement },
        { section: 'ステートメント', label: '30秒エレベーターピッチ', value: id.elevatorPitch },
        {
          section: 'ステートメント',
          label: '独自の価値提案（UVP）',
          value: id.valueProps.map((v, i) => `${i + 1}. ${v}`).join('\n'),
        },
      ];
      id.alternatives.forEach((alt, idx) => {
        entries.push({
          section: '用途別バリエーション',
          label: `${idx + 1}. ${alt.label}${alt.useCase ? `（${alt.useCase}）` : ''}`,
          value: alt.statement,
        });
      });
      addKeyValueSheet(workbook, '02_アイデンティティ', 'Step 02：キャリアアイデンティティステートメント', entries);
      break;
    }

    case 3: {
      addTableSheet(
        workbook,
        '03_キャリア候補',
        ['順序', '注目', 'キャリアタイトル', '業界・領域', '適合理由', '活かせるスキル', '補強したいスキル', '90日転換戦略'],
        workspace.careerPaths.map((cp, i) => [
          i + 1,
          cp.bookmarked ? '★' : '',
          cp.title,
          cp.industry,
          cp.fitReason,
          cp.leveragedSkills.join(' / '),
          cp.skillGaps.join(' / '),
          cp.transitionPlan,
        ]),
        { minWidths: [8, 8, 22, 18, 32, 24, 24, 34], maxWidths: [8, 8, 32, 24, 48, 36, 36, 52] }
      );
      break;
    }

    case 4: {
      const p = workspace.jobPlan;
      addKeyValueSheet(workbook, '04_求職プラン戦略', 'Step 04：包括的・パーソナライズされた求職プラン', [
        { section: '基本設定', label: '活動期間', value: `${p.timelineWeeks}週間` },
        { section: '基本設定', label: '週あたり確保時間', value: `${p.weeklyHours}時間` },
        { section: '基本設定', label: '希望入社・開始時期', value: p.targetStartDate },
        { section: '基本設定', label: '現在の状況', value: p.currentStatus },
        { section: '戦略・KPI', label: '全体戦略サマリー', value: p.strategySummary },
        {
          section: '戦略・KPI',
          label: '推奨活動KPI',
          value: p.kpis.map((k, i) => `${i + 1}. ${k}`).join('\n'),
        },
      ]);
      addTableSheet(
        workbook,
        '04_週次タスク',
        ['順序', '状態', '時期', 'カテゴリ', 'タスク名', '詳細・メモ'],
        p.tasks.map((t, i) => [i + 1, t.completed ? '完了' : '未完了', t.week, t.category, t.title, t.detail]),
        { minWidths: [8, 10, 12, 16, 30, 36], maxWidths: [8, 10, 16, 20, 44, 52] }
      );
      break;
    }

    case 5: {
      addTableSheet(
        workbook,
        '05_応募書類',
        ['順序', '応募先企業名', 'ポジション', '作成日', '重要キーワード', '職務要約', '職務経歴書アピール実績', 'カバーレター・志望動機', 'カスタマイズ助言'],
        workspace.documents.map((d, i) => [
          i + 1,
          d.company,
          d.role,
          d.createdAt.slice(0, 10),
          d.atsKeywords.join(', '),
          d.resumeSummary,
          d.resumeBullets,
          d.coverLetter,
          d.customizationTips.join('\n'),
        ]),
        { minWidths: [8, 22, 20, 14, 24, 34, 38, 40, 30], maxWidths: [8, 30, 26, 14, 34, 52, 56, 58, 44] }
      );
      break;
    }

    case 6: {
      const items = Object.values(workspace.onlinePresence);
      addTableSheet(
        workbook,
        '06_オンラインプレゼンス',
        ['プラットフォーム', 'ヘッドライン', '自己紹介文', '注目実績・ポートフォリオ案', '4週間の発信テーマ', '完成度チェック'],
        items.map((pf) => [
          pf.platform,
          pf.headline,
          pf.bio,
          pf.featuredProjects,
          pf.contentCalendar.map((c, i) => `${i + 1}. ${c}`).join('\n'),
          pf.auditChecklist.map((c) => `[${c.done ? '済' : '未'}] ${c.item}`).join('\n'),
        ]),
        { minWidths: [20, 26, 38, 32, 32, 30], maxWidths: [24, 36, 54, 46, 46, 44] }
      );
      break;
    }

    case 7: {
      addTableSheet(
        workbook,
        '07_応募状況トラッカー',
        ['順序', '企業名', 'ポジション', '経路', 'ステータス', '優先度', '応募日', '次回アクション期限', '求人URL', 'メモ'],
        workspace.applications.map((a, i) => [
          i + 1,
          a.company,
          a.role,
          a.platform,
          a.status,
          a.priority,
          a.appliedDate,
          a.nextActionDate,
          a.url,
          a.notes,
        ]),
        { minWidths: [8, 24, 22, 14, 14, 10, 14, 16, 26, 32], maxWidths: [8, 34, 30, 18, 16, 10, 14, 16, 40, 52] }
      );
      break;
    }

    case 8: {
      addTableSheet(
        workbook,
        '08_ネットワーキング',
        ['順序', '氏名', '企業・組織名', '役職・専門', '関係性', 'チャネル', 'ステータス', '最終連絡日', 'メモ', '保存済み文面ドラフト'],
        workspace.contacts.map((c, i) => [
          i + 1,
          c.name,
          c.company,
          c.role,
          c.relationship,
          c.channel,
          c.status,
          c.lastContactDate,
          c.notes,
          c.outreachDraft,
        ]),
        { minWidths: [8, 16, 20, 18, 18, 14, 14, 14, 28, 36], maxWidths: [8, 22, 28, 26, 24, 20, 16, 14, 42, 54] }
      );
      break;
    }

    case 9: {
      const sa = workspace.strategicApproach;
      addKeyValueSheet(workbook, '09_戦略的アプローチ', 'Step 09：ネットワーク拡大による戦略的アプローチ', [
        { section: '目標設定', label: 'ターゲット企業群・コミュニティ', value: sa.targetCompaniesNote },
        { section: '目標設定', label: 'ネットワーキング目標', value: sa.networkingGoal },
        { section: '全体方針', label: '全体アプローチ方針', value: sa.strategyOverview },
        {
          section: 'チャネル別戦術',
          label: 'チャネル一覧',
          value: sa.channels.map((ch, i) => `${i + 1}. ${ch.name}（${ch.frequency}）\n${ch.tactics}`).join('\n\n'),
        },
        {
          section: '面談・実行',
          label: '情報収集面談の質問バンク',
          value: sa.informationalQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n'),
        },
        {
          section: '面談・実行',
          label: 'アクションチェックリスト',
          value: sa.actionItems.map((a) => `[${a.done ? '済' : '未'}] ${a.text}`).join('\n'),
        },
      ]);
      break;
    }

    case 10: {
      const ip = workspace.interviewPrep;
      addKeyValueSheet(workbook, '10_面接準備・プレゼン', 'Step 10：面接形式への準備とプレゼンテーション作成', [
        { section: '対象面接', label: '対策する面接形式', value: ip.selectedFormat },
        { section: '対象面接', label: '想定ポジション・テーマ', value: ip.targetRoleContext },
        {
          section: '準備チェック',
          label: '事前準備チェックリスト',
          value: ip.formatChecklist.map((c) => `[${c.done ? '済' : '未'}] ${c.item}`).join('\n'),
        },
        {
          section: '準備チェック',
          label: '第一印象を高める実践ポイント',
          value: ip.firstImpressionTips.map((t, i) => `${i + 1}. ${t}`).join('\n'),
        },
        { section: 'プレゼン台本', label: '1分自己紹介スクリプト', value: ip.pitch1Min },
        { section: 'プレゼン台本', label: '3分キャリアプレゼンスクリプト', value: ip.pitch3Min },
        { section: 'プレゼン台本', label: '5分課題・ポートフォリオ構成案', value: ip.presentationOutline },
      ]);
      break;
    }

    case 11: {
      addTableSheet(
        workbook,
        '11_STAR回答集',
        ['順序', '想定質問', 'タグ', 'S：状況', 'T：課題・役割', 'A：行動', 'R：結果・学び', '完成版STAR回答', '想定される深掘り質問'],
        workspace.starStories.map((s, i) => [
          i + 1,
          s.question,
          s.tags,
          s.situation,
          s.task,
          s.action,
          s.result,
          s.polishedAnswer,
          s.followUpQuestions.join('\n'),
        ]),
        { minWidths: [8, 28, 16, 26, 26, 30, 28, 38, 28], maxWidths: [8, 40, 24, 42, 42, 46, 44, 56, 44] }
      );
      addTableSheet(
        workbook,
        '11_企業調査ノート',
        ['順序', '企業名', 'ポジション', '更新日', '事前メモ', '企業ブリーフィング', '逆質問リスト', '参照元URL'],
        workspace.companyNotebooks.map((nb, i) => [
          i + 1,
          nb.company,
          nb.role,
          nb.updatedAt.slice(0, 10),
          nb.userNotes,
          nb.researchMarkdown,
          nb.reverseQuestions.map((q, idx) => `${idx + 1}. ${q}`).join('\n'),
          nb.sources.map((s) => `${s.title} (${s.uri})`).join('\n'),
        ]),
        { minWidths: [8, 22, 18, 14, 24, 44, 32, 30], maxWidths: [8, 30, 26, 14, 38, 62, 48, 48] }
      );
      break;
    }

    case 12: {
      addTableSheet(
        workbook,
        '12_模擬面接履歴',
        ['順序', '実施日', '企業名', 'ポジション', '形式', '面接官タイプ', 'AI講評', ...(options.includeTranscripts ? ['対話ログ'] : [])],
        workspace.mockSessions.map((sess, i) => {
          const base: Array<string | number> = [
            i + 1,
            sess.createdAt.slice(0, 10),
            sess.company,
            sess.role,
            sess.mode === 'live-voice' ? 'Gemini Live 音声' : 'テキストチャット',
            sess.persona,
            sess.feedbackMarkdown,
          ];
          if (options.includeTranscripts) {
            base.push(
              sess.transcript
                .map((t) => `[${t.role === 'interviewer' ? '面接官' : 'あなた'}] ${t.text}`)
                .join('\n')
            );
          }
          return base;
        }),
        { minWidths: [8, 14, 20, 18, 18, 22, 42, 44], maxWidths: [8, 14, 28, 26, 20, 30, 58, 62] }
      );
      const fu = workspace.followUp;
      addKeyValueSheet(workbook, '12_フォローアップ', 'Step 12：面接後フォローアップ戦略', [
        { section: '面接情報', label: '企業名', value: fu.company },
        { section: '面接情報', label: '応募ポジション', value: fu.role },
        { section: '面接情報', label: '面接官氏名・役職', value: fu.interviewerName },
        { section: '面接情報', label: '印象に残った話題', value: fu.interviewHighlights },
        { section: 'フォローメール', label: 'お礼メール（24時間以内）', value: fu.thankYouEmail },
        { section: 'フォローメール', label: '1週間後の状況確認メール', value: fu.checkInEmail },
        { section: '振り返り・確認', label: '面接振り返りログ', value: fu.reflectionNotes },
        {
          section: '振り返り・確認',
          label: '実行チェックリスト',
          value: fu.followUpChecklist.map((c) => `[${c.done ? '済' : '未'}] ${c.item}`).join('\n'),
        },
      ]);
      break;
    }
  }
}

export async function generateExcelBuffer(
  workspace: WorkspaceData,
  options: OfficeExportOptions
): Promise<{ buffer: Buffer; fileName: string }> {
  const fileName = buildExportFileName(workspace, options, 'xlsx');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CareerForge AI';
  workbook.created = new Date();

  if (options.scope === 'document') {
    const doc = workspace.documents.find((d) => d.id === options.documentId) ?? workspace.documents[0];
    if (!doc) {
      throw new Error('出力する応募書類がステップ5に存在しません。');
    }
    addKeyValueSheet(workbook, '応募書類セット', `${doc.company}${doc.role ? ` — ${doc.role}` : ''} 応募書類セット`, [
      { section: '基本情報', label: '応募先企業名', value: doc.company },
      { section: '基本情報', label: '応募ポジション', value: doc.role },
      { section: '基本情報', label: '作成日', value: doc.createdAt.slice(0, 10) },
      { section: '基本情報', label: '求人重要キーワード', value: doc.atsKeywords.join(' · ') },
      { section: '応募書類本体', label: '職務要約（最適化版）', value: doc.resumeSummary },
      { section: '応募書類本体', label: '職務経歴書アピール実績', value: doc.resumeBullets },
      { section: '応募書類本体', label: 'カバーレター・志望動機', value: doc.coverLetter },
      {
        section: '通過率向上メモ',
        label: 'カスタマイズ助言',
        value: doc.customizationTips.map((t, i) => `${i + 1}. ${t}`).join('\n'),
      },
    ]);
  } else {
    const steps = resolveIncludedSteps(workspace, options);
    if (steps.length > 1) {
      addTableSheet(
        workbook,
        'サマリー',
        ['Step', 'フェーズ', 'ステップ名', '完了状態', 'データ概要', '出力日時'],
        steps.map((st, idx) => [
          String(st.id).padStart(2, '0'),
          st.phaseTitle,
          st.title,
          workspace.completedSteps.includes(st.id) ? '完了' : '進行中',
          getStepDataSummary(workspace, st.id),
          idx === 0 ? formatReadableDate() : '',
        ]),
        { minWidths: [8, 26, 30, 12, 34, 22], maxWidths: [8, 32, 40, 14, 46, 24] }
      );
    }

    for (const step of steps) {
      addStepSheets(workbook, workspace, step.id, options);
    }

    if (options.includeAdvisorChat && workspace.advisorChat.length > 0) {
      addTableSheet(
        workbook,
        'AIキャリア相談履歴',
        ['順序', '日時', '発言者', '関連ステップ', 'メッセージ内容'],
        workspace.advisorChat.map((m, i) => [
          i + 1,
          m.timestamp.slice(0, 19).replace('T', ' '),
          m.role === 'user' ? 'あなた' : 'AIキャリア相談',
          m.stepId ? `Step ${String(m.stepId).padStart(2, '0')}` : '全般',
          m.text,
        ]),
        { minWidths: [8, 20, 16, 14, 52], maxWidths: [8, 22, 18, 16, 70] }
      );
    }
  }

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(rawBuffer), fileName };
}
