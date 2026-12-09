import React, { useEffect, useState } from 'react';
import { Check, Download, FileSpreadsheet, FileText, Loader2, Printer, X } from 'lucide-react';
import { STEPS } from '../constants/steps.ts';
import { exportWorkspaceToOffice } from '../lib/officeExport.ts';
import {
  exportWorkspaceToPdf,
  getStepDataSummary,
  hasStepData,
  type PdfExportOptions,
  type PdfExportScope,
} from '../lib/pdfExport.ts';
import type { StepId, WorkspaceData } from '../types.ts';

type ReportFormat = 'pdf' | 'docx' | 'xlsx';

interface PdfExportModalProps {
  open: boolean;
  workspace: WorkspaceData;
  activeStep: StepId;
  onClose: () => void;
  onRequestBrowserPrint: (options: PdfExportOptions) => void;
}

const FORMAT_OPTIONS: Array<{
  id: ReportFormat;
  label: string;
  ext: string;
  description: string;
}> = [
  {
    id: 'pdf',
    label: 'PDF',
    ext: '.pdf',
    description:
      '各カード・表の行・見出しの高さを事前に計算し、ページ途中で切れない位置へ自動改ページしてA4縦PDFを作成します。提出や印刷に最適です。',
  },
  {
    id: 'docx',
    label: 'MS Word',
    ext: '.docx',
    description:
      '見出しスタイル・表組み・ページ番号を備えたA4のWord文書（.docx）を出力します。出力後にWordやGoogleドキュメントで自由に追記・整形できます。',
  },
  {
    id: 'xlsx',
    label: 'MS Excel',
    ext: '.xlsx',
    description:
      'サマリーシートと各ステップ別の構造化シート（固定ヘッダー・オートフィルター・折り返し設定付き）を1冊のExcelブック（.xlsx）にまとめます。',
  },
];

export function PdfExportModal({
  open,
  workspace,
  activeStep,
  onClose,
  onRequestBrowserPrint,
}: PdfExportModalProps) {
  const [format, setFormat] = useState<ReportFormat>('pdf');
  const [scope, setScope] = useState<PdfExportScope>('all');
  const [selectedSteps, setSelectedSteps] = useState<StepId[]>(() =>
    STEPS.filter((s) => hasStepData(workspace, s.id)).map((s) => s.id)
  );
  const [documentId, setDocumentId] = useState<string>(workspace.documents[0]?.id ?? '');
  const [skipEmptySteps, setSkipEmptySteps] = useState(true);
  const [includeTranscripts, setIncludeTranscripts] = useState(true);
  const [includeAdvisorChat, setIncludeAdvisorChat] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatusMsg(null);
    setErrorMsg(null);
    if (!documentId && workspace.documents.length > 0) {
      setDocumentId(workspace.documents[0].id);
    }
    const populated = STEPS.filter((s) => hasStepData(workspace, s.id)).map((s) => s.id);
    setSelectedSteps(populated.length > 0 ? populated : [activeStep]);
  }, [open, workspace, activeStep, documentId]);

  if (!open) return null;

  const currentStepDef = STEPS.find((s) => s.id === activeStep) ?? STEPS[0];
  const currentFormatMeta = FORMAT_OPTIONS.find((f) => f.id === format) ?? FORMAT_OPTIONS[0];
  const hasDocuments = workspace.documents.length > 0;
  const includesStep12 =
    scope === 'all' ||
    (scope === 'current' && activeStep === 12) ||
    (scope === 'selected' && selectedSteps.includes(12));

  const buildOptions = (): PdfExportOptions => ({
    scope,
    activeStep,
    selectedSteps,
    documentId: documentId || workspace.documents[0]?.id,
    skipEmptySteps,
    includeTranscripts,
    includeAdvisorChat: scope !== 'document' && includeAdvisorChat,
  });

  const toggleStep = (id: StepId) => {
    setSelectedSteps((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id].sort((a, b) => a - b)
    );
  };

  const selectAllSteps = () => setSelectedSteps(STEPS.map((s) => s.id));
  const selectPopulatedSteps = () => {
    const populated = STEPS.filter((s) => hasStepData(workspace, s.id)).map((s) => s.id);
    setSelectedSteps(populated.length > 0 ? populated : [activeStep]);
  };

  const canExport =
    (scope !== 'selected' || selectedSteps.length > 0) &&
    (scope !== 'document' || hasDocuments);

  const handleDownload = async () => {
    if (!canExport || exporting) return;
    setExporting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    const options = buildOptions();
    try {
      if (format === 'pdf') {
        const result = await exportWorkspaceToPdf(workspace, options);
        setStatusMsg(
          `${result.fileName}（全${result.pageCount}ページ・A4縦）を出力しました。`
        );
      } else if (format === 'docx') {
        const result = await exportWorkspaceToOffice('docx', options);
        setStatusMsg(`${result.fileName}（MS Word形式）をダウンロードしました。`);
      } else {
        const result = await exportWorkspaceToOffice('xlsx', options);
        setStatusMsg(`${result.fileName}（MS Excel形式）をダウンロードしました。`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `${currentFormatMeta.label}ファイルの出力に失敗しました。`
      );
    } finally {
      setExporting(false);
    }
  };

  const handlePrintPdf = () => {
    if (!canExport) return;
    onRequestBrowserPrint(buildOptions());
  };

  const downloadButtonLabel =
    format === 'pdf'
      ? 'PDFファイルをダウンロード'
      : format === 'docx'
      ? 'Wordファイル（.docx）をダウンロード'
      : 'Excelファイル（.xlsx）をダウンロード';

  const exportingLabel =
    format === 'pdf'
      ? 'PDFを作成中...'
      : format === 'docx'
      ? 'Word文書を作成中...'
      : 'Excelブックを作成中...';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-export-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            {format === 'xlsx' ? (
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
            ) : (
              <FileText className="w-5 h-5 text-blue-700 shrink-0" />
            )}
            <h2 id="pdf-export-title" className="text-base font-semibold text-slate-900">
              レポート出力（PDF / MS Word / MS Excel）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
          {statusMsg && (
            <div className="px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md">
              {errorMsg}
            </div>
          )}

          {/* Output Format Selection */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-900">出力形式を選択</div>
            <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
              {FORMAT_OPTIONS.map((opt) => {
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setFormat(opt.id);
                      setStatusMsg(null);
                      setErrorMsg(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.id === 'xlsx' ? (
                      <FileSpreadsheet
                        className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-700' : 'text-slate-400'}`}
                      />
                    ) : (
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                      />
                    )}
                    <span>{opt.label}</span>
                    <span className="font-mono text-[11px] text-slate-400">{opt.ext}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{currentFormatMeta.description}</p>
          </div>

          {/* Export Scope Selection */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold text-slate-900 mb-2">出力範囲を選択</legend>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
                scope === 'all' ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="pdf-scope"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
                className="mt-0.5 text-blue-700 focus:ring-blue-600"
              />
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">全12ステップ総合レポート</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  自己分析・求職プラン・応募書類・応募管理表・STAR回答・企業調査・模擬面接講評を1つのファイルにまとめます。
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
                scope === 'current' ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="pdf-scope"
                checked={scope === 'current'}
                onChange={() => setScope('current')}
                className="mt-0.5 text-blue-700 focus:ring-blue-600"
              />
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900">
                  現在のステップのみ（Step {String(currentStepDef.id).padStart(2, '0')}：{currentStepDef.shortTitle}）
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {getStepDataSummary(workspace, activeStep)}
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
                scope === 'selected' ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="pdf-scope"
                checked={scope === 'selected'}
                onChange={() => setScope('selected')}
                className="mt-0.5 text-blue-700 focus:ring-blue-600"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-900">ステップを選んで出力</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  必要なステップだけをチェックして組み合わせ出力できます。
                </div>
              </div>
            </label>

            {scope === 'selected' && (
              <div className="p-3.5 border border-slate-200 rounded-md bg-slate-50/70 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 font-mono tabular-nums">
                    選択中: {selectedSteps.length} / {STEPS.length} ステップ
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={selectPopulatedSteps}
                      className="text-blue-700 hover:underline whitespace-nowrap"
                    >
                      入力済みのみ選択
                    </button>
                    <button
                      type="button"
                      onClick={selectAllSteps}
                      className="text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
                    >
                      すべて選択
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {STEPS.map((step) => {
                    const checked = selectedSteps.includes(step.id);
                    const populated = hasStepData(workspace, step.id);
                    return (
                      <label
                        key={step.id}
                        className="flex items-start gap-2 p-2 rounded bg-white border border-slate-200 cursor-pointer hover:border-slate-300 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStep(step.id)}
                          className="mt-0.5 rounded border-slate-300 text-blue-700"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            <span className="font-mono tabular-nums mr-1">
                              {String(step.id).padStart(2, '0')}.
                            </span>
                            {step.shortTitle}
                          </div>
                          <div className={`text-[11px] truncate ${populated ? 'text-slate-500' : 'text-slate-400'}`}>
                            {getStepDataSummary(workspace, step.id)}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <label
              className={`flex items-start gap-3 p-3.5 rounded-md border transition-colors ${
                !hasDocuments
                  ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                  : scope === 'document'
                  ? 'border-blue-600 bg-blue-50/40 cursor-pointer'
                  : 'border-slate-200 hover:bg-slate-50 cursor-pointer'
              }`}
            >
              <input
                type="radio"
                name="pdf-scope"
                disabled={!hasDocuments}
                checked={scope === 'document'}
                onChange={() => setScope('document')}
                className="mt-0.5 text-blue-700 focus:ring-blue-600"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    応募書類セット（履歴書要約・実績・カバーレター）単体出力
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {hasDocuments
                      ? 'ステップ5で作成した企業別カスタマイズ書類を1社単位で出力します（Word編集用や提出用PDFに最適）。'
                      : 'ステップ5で応募書類を作成すると選択できるようになります。'}
                  </div>
                </div>
                {scope === 'document' && hasDocuments && (
                  <select
                    value={documentId}
                    onChange={(e) => setDocumentId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    {workspace.documents.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.company} — {doc.role}（{doc.createdAt.slice(0, 10)}）
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </label>
          </fieldset>

          {/* Options */}
          {scope !== 'document' && (
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-900">出力オプション</div>
              {scope === 'all' && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipEmptySteps}
                    onChange={(e) => setSkipEmptySteps(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  未入力のステップを自動で除外する（すべて未入力の場合は全ステップを出力）
                </label>
              )}
              {includesStep12 && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeTranscripts}
                    onChange={(e) => setIncludeTranscripts(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  ステップ12の模擬面接・対話ログ全文を含める
                </label>
              )}
              {workspace.advisorChat.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAdvisorChat}
                    onChange={(e) => setIncludeAdvisorChat(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  AIキャリア相談チャットの履歴（{workspace.advisorChat.length}件）を付録として含める
                </label>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          {format === 'pdf' ? (
            <button
              type="button"
              disabled={!canExport || exporting}
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              印刷ダイアログでPDF保存
            </button>
          ) : (
            <span className="text-xs text-slate-500">
              {format === 'docx'
                ? 'Microsoft Word / Googleドキュメント / LibreOffice で開けます'
                : 'Microsoft Excel / Googleスプレッドシート / LibreOffice で開けます'}
            </span>
          )}

          <button
            type="button"
            disabled={!canExport || exporting}
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {exporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {exportingLabel}
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                {downloadButtonLabel}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
