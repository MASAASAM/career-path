import React, { useRef, useState } from 'react';
import { Database, Download, FileJson, FileText, HardDrive, RotateCcw, Sparkles, Upload, X } from 'lucide-react';
import { apiRequest, type WorkspaceResponse } from '../lib/api.ts';
import type { DatabaseStats } from '../types.ts';

interface DataManagerModalProps {
  open: boolean;
  stats: DatabaseStats | null;
  onClose: () => void;
  onSync: (res: WorkspaceResponse) => void;
  onOpenPdfExport?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DataManagerModal({
  open,
  stats,
  onClose,
  onSync,
  onOpenPdfExport,
}: DataManagerModalProps) {
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const sqliteInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

  const handleJsonImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiRequest<WorkspaceResponse>('/api/data/import-json', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      onSync(res);
      setStatusMsg('JSONバックアップをローカルSQLiteへ正常にインポートしました。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'JSONの読み込みに失敗しました。');
    } finally {
      setBusy(false);
      if (jsonInputRef.current) jsonInputRef.current.value = '';
    }
  };

  const handleSqliteImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const base64 = btoa(binary);
      const res = await apiRequest<WorkspaceResponse>('/api/data/import-sqlite', {
        method: 'POST',
        body: JSON.stringify({ base64 }),
      });
      onSync(res);
      setStatusMsg('SQLiteデータベースファイルを検証し、正常に復元しました。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SQLiteファイルの復元に失敗しました。');
    } finally {
      setBusy(false);
      if (sqliteInputRef.current) sqliteInputRef.current.value = '';
    }
  };

  const handleLoadSample = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/data/seed-sample', { method: 'POST' });
      onSync(res);
      setStatusMsg('サンプルキャリアデータをローカルSQLiteへ登録しました。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'サンプルデータの読み込みに失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/data/reset', { method: 'POST' });
      onSync(res);
      setConfirmReset(false);
      setStatusMsg('ローカルSQLiteの全データを初期化しました。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '初期化に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-manager-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-blue-700 shrink-0" />
            <h2 id="data-manager-title" className="text-base font-semibold text-slate-900">
              ローカルSQLite保存・データ入出力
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

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {statusMsg && (
            <div className="px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md">
              {errorMsg}
            </div>
          )}

          {/* SQLite Summary */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-medium text-slate-900 text-sm">現在のローカルSQLite状態</span>
              <span className="font-mono tabular-nums">
                {stats ? `${stats.dbPath} · ${formatBytes(stats.fileSizeBytes)}` : '読み込み中...'}
              </span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              すべてのステップで作成・編集した内容は、サーバー上のローカルSQLiteデータベースへ自動的に永続化されます。JSONまたはSQLiteファイル本体としてエクスポート・インポートできます。
            </p>
            {stats && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
                {[
                  { label: '完了ステップ', value: `${stats.counts.completedSteps}/12` },
                  { label: '経歴・スキル', value: `${stats.counts.experiences}/${stats.counts.skills}` },
                  { label: '作成書類', value: String(stats.counts.documents) },
                  { label: '応募・人脈', value: `${stats.counts.applications}/${stats.counts.contacts}` },
                  { label: 'STAR・模擬面接', value: `${stats.counts.starStories}/${stats.counts.mockSessions}` },
                ].map((item) => (
                  <div key={item.label} className="py-2">
                    <div className="text-xs text-slate-500">{item.label}</div>
                    <div className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* PDF Report Export */}
          {onOpenPdfExport && (
            <>
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-slate-700" />
                  <h3 className="text-sm font-semibold text-slate-900">PDFレポート出力（A4・見切れ防止）</h3>
                </div>
                <p className="text-xs text-slate-600">
                  全12ステップのまとめ、特定ステップ、またはステップ5の応募書類セットを、自動改ページ付きA4レイアウトでPDF出力します。
                </p>
                <div>
                  <button
                    type="button"
                    onClick={onOpenPdfExport}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-4 h-4" />
                    PDF出力設定を開く
                  </button>
                </div>
              </section>
              <hr className="border-slate-200" />
            </>
          )}

          {/* JSON Backup & Restore */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <FileJson className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">JSON形式でエクスポート / インポート</h3>
            </div>
            <p className="text-xs text-slate-600">
              全12ステップのデータを可読性の高いJSONファイルで保存・復元します。別環境への移行やバックアップに適しています。
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="/api/data/export-json"
                download
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                JSONエクスポート
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => jsonInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                JSONインポート
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleJsonImport}
                className="hidden"
              />
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* SQLite Binary File Backup & Restore */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">SQLiteファイル (.sqlite) 直接エクスポート / 復元</h3>
            </div>
            <p className="text-xs text-slate-600">
              ローカルSQLiteデータベースファイル本体をダウンロード、または既存の .sqlite ファイルをアップロードして復元できます。
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="/api/data/export-sqlite"
                download
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                .sqlite ファイル保存
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => sqliteInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                .sqlite ファイル復元
              </button>
              <input
                ref={sqliteInputRef}
                type="file"
                accept=".sqlite,.db,.sqlite3"
                onChange={handleSqliteImport}
                className="hidden"
              />
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* Sample Data & Reset */}
          <section className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleLoadSample}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              サンプルデータを読み込む
            </button>

            {!confirmReset ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                全データを初期化
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-red-700 font-medium">本当に初期化しますか？</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReset}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                >
                  初期化する
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                >
                  キャンセル
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
