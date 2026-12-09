import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { StepDefinition, TailoredDocument, WorkspaceData } from '../src/types.ts';
import {
  buildExportFileName,
  formatReadableDate,
  getStepDataSummary,
  hasStepData,
  resolveIncludedSteps,
  type OfficeExportOptions,
} from './exportShared.ts';

const FONT_JP = 'Yu Gothic';
const COLOR_INK = '0F172A';
const COLOR_BODY = '334155';
const COLOR_MUTED = '64748B';
const COLOR_ACCENT = '1D4ED8';
const COLOR_BORDER = 'CBD5E1';
const COLOR_SURFACE = 'F8FAFC';
const COLOR_HEADER_BG = '1E3A8A';

type DocChild = Paragraph | Table;

function run(
  text: string,
  opts?: {
    bold?: boolean;
    size?: number; // half-points (e.g. 20 = 10pt)
    color?: string;
    italics?: boolean;
  }
): TextRun {
  return new TextRun({
    text,
    bold: opts?.bold,
    italics: opts?.italics,
    size: opts?.size ?? 20,
    color: opts?.color ?? COLOR_BODY,
    font: {
      ascii: FONT_JP,
      eastAsia: FONT_JP,
      hAnsi: FONT_JP,
      cs: FONT_JP,
    },
  });
}

function heading1(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    keepNext: true,
    spacing: { before: 280, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR_ACCENT, space: 4 },
    },
    children: [run(text, { bold: true, size: 28, color: COLOR_INK })],
  });
}

function heading2(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 200, after: 80 },
    children: [run(text, { bold: true, size: 23, color: COLOR_ACCENT })],
  });
}

function heading3(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    keepNext: true,
    spacing: { before: 140, after: 60 },
    children: [run(text, { bold: true, size: 21, color: COLOR_INK })],
  });
}

function metaLine(text: string): Paragraph {
  return new Paragraph({
    spacing: { after: 80 },
    children: [run(text, { size: 18, color: COLOR_MUTED })],
  });
}

function multiLineParagraphs(text: string, opts?: { shaded?: boolean; size?: number }): Paragraph[] {
  const normalized = (text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const lines = normalized.split('\n');
  const runs: TextRun[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      runs.push(new TextRun({ break: 1 }));
    }
    runs.push(run(line, { size: opts?.size ?? 20, color: COLOR_BODY }));
  });
  return [
    new Paragraph({
      spacing: { before: 40, after: 100, line: 300 },
      shading: opts?.shaded ? { type: ShadingType.CLEAR, fill: COLOR_SURFACE, color: 'auto' } : undefined,
      indent: opts?.shaded ? { left: 160, right: 160 } : undefined,
      children: runs,
    }),
  ];
}

function bulletList(items: string[]): Paragraph[] {
  return items
    .map((s) => s.trim())
    .filter(Boolean)
    .map(
      (item) =>
        new Paragraph({
          spacing: { after: 50, line: 280 },
          indent: { left: 280, hanging: 160 },
          children: [run(`•  ${item}`, { size: 20, color: COLOR_BODY })],
        })
    );
}

function labelValueParagraph(label: string, value: string): Paragraph {
  return new Paragraph({
    spacing: { after: 60, line: 280 },
    children: [
      run(`${label}：`, { bold: true, size: 19, color: COLOR_INK }),
      run(value || '—', { size: 19, color: COLOR_BODY }),
    ],
  });
}

function buildStyledTable(headers: string[], rows: string[][], columnWidthsPct?: number[]): Table {
  const colCount = headers.length;
  const widths =
    columnWidthsPct && columnWidthsPct.length === colCount
      ? columnWidthsPct
      : Array.from({ length: colCount }, () => Math.floor(100 / colCount));

  const cellBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
    left: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
    right: { style: BorderStyle.SINGLE, size: 4, color: COLOR_BORDER },
  };

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map(
      (text, idx) =>
        new TableCell({
          width: { size: widths[idx], type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: COLOR_HEADER_BG, color: 'auto' },
          borders: cellBorders,
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [
            new Paragraph({
              children: [run(text, { bold: true, size: 18, color: 'FFFFFF' })],
            }),
          ],
        })
    ),
  });

  const dataRows = rows.map(
    (row, rIdx) =>
      new TableRow({
        cantSplit: true,
        children: row.map((cellText, cIdx) => {
          const lines = (cellText || '—').replace(/\r\n/g, '\n').split('\n');
          const runs: TextRun[] = [];
          lines.forEach((line, lIdx) => {
            if (lIdx > 0) runs.push(new TextRun({ break: 1 }));
            runs.push(run(line, { size: 18, color: COLOR_BODY }));
          });
          return new TableCell({
            width: { size: widths[cIdx], type: WidthType.PERCENTAGE },
            shading:
              rIdx % 2 === 1
                ? { type: ShadingType.CLEAR, fill: COLOR_SURFACE, color: 'auto' }
                : undefined,
            borders: cellBorders,
            margins: { top: 70, bottom: 70, left: 100, right: 100 },
            children: [
              new Paragraph({
                spacing: { line: 260 },
                children: runs,
              }),
            ],
          });
        }),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...dataRows],
  });
}

function renderDocumentPackage(doc: TailoredDocument): DocChild[] {
  const children: DocChild[] = [
    new Paragraph({
      spacing: { after: 60 },
      children: [run('応募書類セット（職務要約・実績・カバーレター）', { size: 18, color: COLOR_ACCENT, bold: true })],
    }),
    new Paragraph({
      spacing: { after: 80 },
      children: [run(`${doc.company}${doc.role ? ` — ${doc.role}` : ''}`, { size: 32, bold: true, color: COLOR_INK })],
    }),
    metaLine(`作成日：${doc.createdAt.slice(0, 10)} · 出力日時：${formatReadableDate()}`),
  ];

  if (doc.atsKeywords.length > 0) {
    children.push(labelValueParagraph('求人重要キーワード', doc.atsKeywords.join(' · ')));
  }

  if (doc.resumeSummary.trim()) {
    children.push(heading2('1. 職務要約（最適化版）'));
    children.push(...multiLineParagraphs(doc.resumeSummary, { shaded: true }));
  }

  if (doc.resumeBullets.trim()) {
    children.push(heading2('2. 職務経歴書アピール実績'));
    children.push(...multiLineParagraphs(doc.resumeBullets));
  }

  if (doc.coverLetter.trim()) {
    children.push(heading2('3. カバーレター・志望動機'));
    children.push(...multiLineParagraphs(doc.coverLetter));
  }

  if (doc.customizationTips.length > 0) {
    children.push(heading2('4. 通過率を高めるカスタマイズ助言'));
    children.push(...bulletList(doc.customizationTips));
  }

  return children;
}

function renderStepSection(
  workspace: WorkspaceData,
  step: StepDefinition,
  options: OfficeExportOptions
): DocChild[] {
  const isDone = workspace.completedSteps.includes(step.id);
  const children: DocChild[] = [
    heading1(`Step ${String(step.id).padStart(2, '0')}：${step.title}`),
    metaLine(`${step.phaseTitle} · 状態：${isDone ? '完了済み' : '進行中'} · ${getStepDataSummary(workspace, step.id)}`),
  ];

  if (!hasStepData(workspace, step.id)) {
    children.push(metaLine('このステップにはまだデータが登録されていません。'));
    return children;
  }

  switch (step.id) {
    case 1: {
      if (workspace.experiences.length > 0) {
        children.push(heading2('過去の業務・プロジェクト経験'));
        children.push(
          buildStyledTable(
            ['職種・役割 / 組織', '期間', '担当業務', '定量成果・実績'],
            workspace.experiences.map((e) => [
              `${e.title}${e.organization ? `\n${e.organization}` : ''}`,
              e.period || '—',
              e.description || '—',
              e.achievements || '—',
            ]),
            [22, 14, 32, 32]
          )
        );
      }
      if (workspace.skills.length > 0) {
        children.push(heading2('特定した汎用スキル（トランスファラブルスキル）'));
        children.push(
          buildStyledTable(
            ['スキル名 / カテゴリ', '根拠となる実績', '将来の応用', '履歴書アピール表現'],
            workspace.skills.map((s) => [
              `${s.name}\n（${s.category}）`,
              s.evidence || '—',
              s.futureApplication || '—',
              s.phrasing || '—',
            ]),
            [20, 26, 27, 27]
          )
        );
      }
      break;
    }

    case 2: {
      const id = workspace.identity;
      children.push(labelValueParagraph('目指す職種・役割', id.targetRole));
      children.push(labelValueParagraph('対象業界・領域', id.targetIndustry));
      children.push(labelValueParagraph('大切にする価値観', id.coreValues));
      children.push(labelValueParagraph('届けたいインパクト', id.desiredImpact));
      if (id.selectedStatement.trim()) {
        children.push(heading2('キャリアアイデンティティステートメント'));
        children.push(...multiLineParagraphs(id.selectedStatement, { shaded: true }));
      }
      if (id.elevatorPitch.trim()) {
        children.push(heading2('30秒エレベーターピッチ'));
        children.push(...multiLineParagraphs(id.elevatorPitch));
      }
      if (id.valueProps.length > 0) {
        children.push(heading2('独自の価値提案（UVP）'));
        children.push(...bulletList(id.valueProps));
      }
      if (id.alternatives.length > 0) {
        children.push(heading2('用途別バリエーション'));
        id.alternatives.forEach((alt) => {
          children.push(heading3(`${alt.label}${alt.useCase ? `（${alt.useCase}）` : ''}`));
          children.push(...multiLineParagraphs(alt.statement));
        });
      }
      break;
    }

    case 3: {
      const prefs = workspace.careerExplorerPrefs;
      if (prefs.interests || prefs.workStyle || prefs.priorities) {
        children.push(labelValueParagraph('興味・関心領域', prefs.interests));
        children.push(labelValueParagraph('理想の働き方', prefs.workStyle));
        children.push(labelValueParagraph('重視する条件', prefs.priorities));
      }
      workspace.careerPaths.forEach((cp, idx) => {
        children.push(
          heading2(`${idx + 1}. ${cp.title}${cp.bookmarked ? ' ★注目候補' : ''}${cp.industry ? `（${cp.industry}）` : ''}`)
        );
        if (cp.fitReason) children.push(labelValueParagraph('適合理由', cp.fitReason));
        if (cp.leveragedSkills.length > 0) {
          children.push(labelValueParagraph('活かせるスキル', cp.leveragedSkills.join(' / ')));
        }
        if (cp.skillGaps.length > 0) {
          children.push(labelValueParagraph('補強したいスキル', cp.skillGaps.join(' / ')));
        }
        if (cp.transitionPlan) {
          children.push(labelValueParagraph('90日転換戦略', cp.transitionPlan));
        }
      });
      break;
    }

    case 4: {
      const p = workspace.jobPlan;
      children.push(
        metaLine(
          `活動期間：${p.timelineWeeks}週間 · 週稼働：${p.weeklyHours}時間 · 希望開始時期：${
            p.targetStartDate || '未設定'
          } · 現在状況：${p.currentStatus || '未設定'}`
        )
      );
      if (p.strategySummary.trim()) {
        children.push(heading2('全体戦略サマリー'));
        children.push(...multiLineParagraphs(p.strategySummary, { shaded: true }));
      }
      if (p.kpis.length > 0) {
        children.push(heading2('推奨活動KPI'));
        children.push(...bulletList(p.kpis));
      }
      if (p.tasks.length > 0) {
        children.push(heading2('実行タイムライン・マイルストーン'));
        children.push(
          buildStyledTable(
            ['状態', '時期', 'カテゴリ', 'タスク内容', '詳細・メモ'],
            p.tasks.map((t) => [t.completed ? '完了' : '未完了', t.week, t.category, t.title, t.detail || '—']),
            [10, 12, 14, 32, 32]
          )
        );
      }
      break;
    }

    case 5: {
      workspace.documents.forEach((doc, idx) => {
        children.push(heading2(`${idx + 1}. ${doc.company}${doc.role ? ` — ${doc.role}` : ''}`));
        children.push(metaLine(`作成日：${doc.createdAt.slice(0, 10)}`));
        if (doc.atsKeywords.length > 0) {
          children.push(labelValueParagraph('求人重要キーワード', doc.atsKeywords.join(' · ')));
        }
        if (doc.resumeSummary.trim()) {
          children.push(heading3('職務要約'));
          children.push(...multiLineParagraphs(doc.resumeSummary, { shaded: true }));
        }
        if (doc.resumeBullets.trim()) {
          children.push(heading3('職務経歴書アピール箇条書き'));
          children.push(...multiLineParagraphs(doc.resumeBullets));
        }
        if (doc.coverLetter.trim()) {
          children.push(heading3('カバーレター・志望動機'));
          children.push(...multiLineParagraphs(doc.coverLetter));
        }
        if (doc.customizationTips.length > 0) {
          children.push(heading3('カスタマイズ助言'));
          children.push(...bulletList(doc.customizationTips));
        }
      });
      break;
    }

    case 6: {
      Object.values(workspace.onlinePresence).forEach((pf) => {
        children.push(heading2(`${pf.platform} ブランド設計`));
        if (pf.headline) children.push(labelValueParagraph('ヘッドライン', pf.headline));
        if (pf.bio) {
          children.push(heading3('自己紹介文'));
          children.push(...multiLineParagraphs(pf.bio, { shaded: true }));
        }
        if (pf.featuredProjects) {
          children.push(heading3('注目実績・ポートフォリオ掲載案'));
          children.push(...multiLineParagraphs(pf.featuredProjects));
        }
        if (pf.contentCalendar.length > 0) {
          children.push(heading3('4週間の発信テーマカレンダー'));
          children.push(...bulletList(pf.contentCalendar));
        }
        if (pf.auditChecklist.length > 0) {
          children.push(heading3('プロフィール完成度チェック'));
          children.push(
            buildStyledTable(
              ['状態', 'チェック項目'],
              pf.auditChecklist.map((c) => [c.done ? '完了' : '未完了', c.item]),
              [15, 85]
            )
          );
        }
      });
      break;
    }

    case 7: {
      children.push(heading2(`応募案件一覧（全${workspace.applications.length}件）`));
      children.push(
        buildStyledTable(
          ['企業 / ポジション', '経路', 'ステータス', '優先', '応募日 / 次回期限', 'メモ'],
          workspace.applications.map((a) => [
            `${a.company}${a.role ? `\n${a.role}` : ''}`,
            a.platform || '—',
            a.status,
            a.priority,
            `応募：${a.appliedDate || '—'}\n次回：${a.nextActionDate || '—'}`,
            a.notes || '—',
          ]),
          [24, 12, 12, 8, 18, 26]
        )
      );
      break;
    }

    case 8: {
      children.push(heading2(`ネットワーキング・コンタクト一覧（全${workspace.contacts.length}名）`));
      children.push(
        buildStyledTable(
          ['氏名 / 所属', '関係性 / チャネル', 'ステータス', '最終連絡日', 'メモ・下書き'],
          workspace.contacts.map((c) => [
            `${c.name}\n${c.company} ${c.role}`.trim(),
            `${c.relationship}\n${c.channel}`,
            c.status,
            c.lastContactDate || '—',
            [c.notes, c.outreachDraft].filter(Boolean).join('\n\n') || '—',
          ]),
          [20, 18, 12, 14, 36]
        )
      );
      break;
    }

    case 9: {
      const sa = workspace.strategicApproach;
      if (sa.targetCompaniesNote) children.push(labelValueParagraph('ターゲット企業群・コミュニティ', sa.targetCompaniesNote));
      if (sa.networkingGoal) children.push(labelValueParagraph('ネットワーキング目標', sa.networkingGoal));
      if (sa.strategyOverview) {
        children.push(heading2('全体アプローチ方針'));
        children.push(...multiLineParagraphs(sa.strategyOverview, { shaded: true }));
      }
      if (sa.channels.length > 0) {
        children.push(heading2('チャネル別アプローチ戦術'));
        children.push(
          buildStyledTable(
            ['チャネル', '頻度', '具体的な戦術'],
            sa.channels.map((ch) => [ch.name, ch.frequency || '—', ch.tactics]),
            [24, 16, 60]
          )
        );
      }
      if (sa.informationalQuestions.length > 0) {
        children.push(heading2('情報収集面談の質問バンク'));
        children.push(...bulletList(sa.informationalQuestions));
      }
      if (sa.actionItems.length > 0) {
        children.push(heading2('アクションチェックリスト'));
        children.push(
          buildStyledTable(
            ['状態', 'アクション内容'],
            sa.actionItems.map((a) => [a.done ? '完了' : '未完了', a.text]),
            [15, 85]
          )
        );
      }
      break;
    }

    case 10: {
      const ip = workspace.interviewPrep;
      children.push(labelValueParagraph('対策する面接形式', ip.selectedFormat));
      if (ip.targetRoleContext) children.push(labelValueParagraph('想定ポジション・テーマ', ip.targetRoleContext));
      if (ip.formatChecklist.length > 0) {
        children.push(heading2('形式別の事前準備チェックリスト'));
        children.push(
          buildStyledTable(
            ['状態', '準備項目'],
            ip.formatChecklist.map((c) => [c.done ? '完了' : '未完了', c.item]),
            [15, 85]
          )
        );
      }
      if (ip.firstImpressionTips.length > 0) {
        children.push(heading2('第一印象を高める実践ポイント'));
        children.push(...bulletList(ip.firstImpressionTips));
      }
      if (ip.pitch1Min.trim()) {
        children.push(heading2('1分自己紹介スクリプト'));
        children.push(...multiLineParagraphs(ip.pitch1Min, { shaded: true }));
      }
      if (ip.pitch3Min.trim()) {
        children.push(heading2('3分キャリアプレゼンスクリプト'));
        children.push(...multiLineParagraphs(ip.pitch3Min));
      }
      if (ip.presentationOutline.trim()) {
        children.push(heading2('5分課題・ポートフォリオプレゼン構成案'));
        children.push(...multiLineParagraphs(ip.presentationOutline));
      }
      break;
    }

    case 11: {
      if (workspace.starStories.length > 0) {
        children.push(heading2('STARメソッド回答ライブラリ'));
        workspace.starStories.forEach((s, idx) => {
          children.push(heading3(`${idx + 1}. ${s.question}`));
          if (s.tags) children.push(metaLine(`タグ：${s.tags}`));
          children.push(
            buildStyledTable(
              ['項目', '内容'],
              [
                ['S：状況（Situation）', s.situation || '—'],
                ['T：課題・役割（Task）', s.task || '—'],
                ['A：具体的行動（Action）', s.action || '—'],
                ['R：結果・学び（Result）', s.result || '—'],
              ],
              [26, 74]
            )
          );
          if (s.polishedAnswer.trim()) {
            children.push(...multiLineParagraphs(`【完成版STAR回答】\n${s.polishedAnswer}`, { shaded: true }));
          }
          if (s.followUpQuestions.length > 0) {
            children.push(labelValueParagraph('想定される深掘り質問', s.followUpQuestions.join(' / ')));
          }
        });
      }
      if (workspace.companyNotebooks.length > 0) {
        children.push(heading2('企業調査ノート'));
        workspace.companyNotebooks.forEach((nb, idx) => {
          children.push(heading3(`${idx + 1}. ${nb.company}${nb.role ? ` — ${nb.role}` : ''}`));
          if (nb.userNotes.trim()) children.push(labelValueParagraph('事前メモ・着眼点', nb.userNotes));
          if (nb.researchMarkdown.trim()) {
            children.push(...multiLineParagraphs(nb.researchMarkdown));
          }
          if (nb.reverseQuestions.length > 0) {
            children.push(heading3('面接で使える逆質問'));
            children.push(...bulletList(nb.reverseQuestions));
          }
          if (nb.sources.length > 0) {
            children.push(
              ...bulletList(nb.sources.map((src) => `${src.title} (${src.uri})`))
            );
          }
        });
      }
      break;
    }

    case 12: {
      if (workspace.mockSessions.length > 0) {
        children.push(heading2('模擬面接履歴・AI講評'));
        workspace.mockSessions.forEach((sess, idx) => {
          children.push(heading3(`${idx + 1}. ${sess.company} — ${sess.role}`));
          children.push(
            metaLine(
              `形式：${sess.mode === 'live-voice' ? 'Gemini Live 音声' : 'テキストチャット'} · 面接官：${
                sess.persona
              } · 実施日：${sess.createdAt.slice(0, 10)}`
            )
          );
          if (sess.feedbackMarkdown.trim()) {
            children.push(...multiLineParagraphs(sess.feedbackMarkdown, { shaded: true }));
          }
          if (options.includeTranscripts && sess.transcript.length > 0) {
            children.push(
              buildStyledTable(
                ['発言者', '内容'],
                sess.transcript.map((t) => [t.role === 'interviewer' ? '面接官' : 'あなた', t.text]),
                [16, 84]
              )
            );
          }
        });
      }
      const fu = workspace.followUp;
      if (
        fu.thankYouEmail.trim() ||
        fu.checkInEmail.trim() ||
        fu.reflectionNotes.trim() ||
        fu.followUpChecklist.length > 0
      ) {
        children.push(heading2('面接後フォローアップ戦略'));
        if (fu.company) {
          children.push(
            metaLine(`対象企業：${fu.company} ${fu.role}${fu.interviewerName ? ` · 面接官：${fu.interviewerName}` : ''}`)
          );
        }
        if (fu.thankYouEmail.trim()) {
          children.push(heading3('面接後お礼メール（24時間以内）'));
          children.push(...multiLineParagraphs(fu.thankYouEmail, { shaded: true }));
        }
        if (fu.checkInEmail.trim()) {
          children.push(heading3('1週間後の状況確認メール'));
          children.push(...multiLineParagraphs(fu.checkInEmail));
        }
        if (fu.reflectionNotes.trim()) {
          children.push(heading3('面接振り返りログ'));
          children.push(...multiLineParagraphs(fu.reflectionNotes));
        }
        if (fu.followUpChecklist.length > 0) {
          children.push(heading3('フォローアップ実行チェックリスト'));
          children.push(
            buildStyledTable(
              ['状態', 'チェック項目'],
              fu.followUpChecklist.map((c) => [c.done ? '完了' : '未完了', c.item]),
              [15, 85]
            )
          );
        }
      }
      break;
    }
  }

  return children;
}

export async function generateWordBuffer(
  workspace: WorkspaceData,
  options: OfficeExportOptions
): Promise<{ buffer: Buffer; fileName: string }> {
  const fileName = buildExportFileName(workspace, options, 'docx');
  const children: DocChild[] = [];
  let headerText = 'CareerForge AI — キャリア設計・就職活動レポート';

  if (options.scope === 'document') {
    const targetDoc =
      workspace.documents.find((d) => d.id === options.documentId) ?? workspace.documents[0];
    if (!targetDoc) {
      throw new Error('出力する応募書類がステップ5に存在しません。');
    }
    headerText = `${targetDoc.company} — 応募書類セット`;
    children.push(...renderDocumentPackage(targetDoc));
  } else {
    const steps = resolveIncludedSteps(workspace, options);
    const titleText =
      options.scope === 'current' && steps.length === 1
        ? `Step ${String(steps[0].id).padStart(2, '0')}：${steps[0].title}`
        : options.scope === 'selected'
        ? 'キャリア設計・就職活動レポート（選択ステップ）'
        : 'キャリア設計・就職活動 総合レポート';

    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [run('CareerForge AI', { bold: true, size: 20, color: COLOR_ACCENT })],
      }),
      new Paragraph({
        spacing: { after: 100 },
        children: [run(titleText, { bold: true, size: 36, color: COLOR_INK })],
      }),
      metaLine(
        `出力日時：${formatReadableDate()} · ロードマップ進捗：${workspace.completedSteps.length} / 12 ステップ完了 · 対象：${steps.length}ステップ`
      )
    );

    if (steps.length > 1) {
      children.push(heading2('収録ステップ一覧'));
      children.push(
        buildStyledTable(
          ['Step', 'ステップ名', '状態', 'データ概要'],
          steps.map((st) => [
            String(st.id).padStart(2, '0'),
            st.shortTitle,
            workspace.completedSteps.includes(st.id) ? '完了' : '進行中',
            getStepDataSummary(workspace, st.id),
          ]),
          [10, 34, 14, 42]
        )
      );
    }

    steps.forEach((step, idx) => {
      if (idx > 0 || steps.length > 1) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }
      children.push(...renderStepSection(workspace, step, options));
    });

    if (options.includeAdvisorChat && workspace.advisorChat.length > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
      children.push(heading1('付録：AIキャリア相談チャット履歴'));
      children.push(
        buildStyledTable(
          ['発言者', '日時', '内容'],
          workspace.advisorChat.map((m) => [
            m.role === 'user' ? 'あなた' : 'AIキャリア相談',
            m.timestamp.slice(0, 16).replace('T', ' '),
            m.text,
          ]),
          [16, 18, 66]
        )
      );
    }
  }

  const doc = new Document({
    creator: 'CareerForge AI',
    title: headerText,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 width (210mm) in twips
              height: 16838, // A4 height (297mm) in twips
            },
            margin: {
              top: 1020,
              right: 1020,
              bottom: 1020,
              left: 1020,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [run(headerText, { size: 16, color: COLOR_MUTED })],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  run('Page ', { size: 16, color: COLOR_MUTED }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: COLOR_MUTED }),
                  run(' / ', { size: 16, color: COLOR_MUTED }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: COLOR_MUTED }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return { buffer, fileName };
}
