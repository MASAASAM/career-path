import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Database,
  Download,
  FileJson,
  FileText,
  HardDrive,
  History,
  Loader2,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiRequest,
  createSqliteBackupApi,
  deleteSqliteBackupApi,
  listSqliteBackupsApi,
  renameSqliteBackupApi,
  restoreSqliteBackupApi,
  type WorkspaceResponse,
} from '../lib/api.ts';
import type {
  DatabaseStats,
  SqliteBackupEntry,
  SqliteBackupListData,
  SqliteBackupReason,
} from '../types.ts';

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

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 19).replace('T', ' ');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
}

function formatReasonLabel(reason: SqliteBackupReason): string {
  switch (reason) {
    case 'manual':
      return '手動保存';
    case 'auto-pre-restore':
      return '復元前自動';
    case 'auto-pre-import':
      return 'インポート前自動';
    case 'auto-pre-reset':
      return '初期化前自動';
    case 'auto-pre-sample':
      return 'サンプル読込前自動';
  }
}

function formatCountsSummary(counts: DatabaseStats['counts']): string {
  return `完了${counts.completedSteps}/12 · 経歴${counts.experiences} · スキル${counts.skills} · 書類${counts.documents} · 応募${counts.applications} · STAR${counts.starStories}`;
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

  // Sandbox SQLite backup history state
  const [backupData, setBackupData] = useState<SqliteBackupListData | null>(null);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [newBackupLabel, setNewBackupLabel] = useState('');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [editingLabelText, setEditingLabelText] = useState('');

  const loadBackups = useCallback(async () => {
    setBackupsLoading(true);
    try {
      const data = await listSqliteBackupsApi();
      setBackupData(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'バックアップ履歴の取得に失敗しました。');
    } finally {
      setBackupsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setConfirmReset(false);
    setConfirmRestoreId(null);
    setConfirmDeleteId(null);
    setEditingLabelId(null);
    loadBackups();
  }, [open, loadBackups]);

  if (!open) return null;

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await createSqliteBackupApi(newBackupLabel);
      setBackupData({
        backupDir: res.backupDir,
        totalSizeBytes: res.totalSizeBytes,
        backups: res.backups,
      });
      setNewBackupLabel('');
      setStatusMsg(
        `サンドボックス内（${res.backupDir}/${res.backup.fileName}）へSQLiteバックアップを保存しました。`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'バックアップの作成に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLabel = async (id: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await renameSqliteBackupApi(id, editingLabelText);
      setBackupData(res);
      setEditingLabelId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'メモの更新に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async (entry: SqliteBackupEntry) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await restoreSqliteBackupApi(entry.id);
      onSync({ workspace: res.workspace, stats: res.stats });
      setBackupData({
        backupDir: res.backupDir,
        totalSizeBytes: res.totalSizeBytes,
        backups: res.backups,
      });
      setConfirmRestoreId(null);
      setStatusMsg(
        res.autoSafetyBackup
          ? `${formatTimestamp(entry.createdAt)} のバックアップへ復元しました（直前の状態は自動退避しました）。`
          : `${formatTimestamp(entry.createdAt)} のバックアップへ復元しました。`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'バックアップの復元に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBackup = async (id: string) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await deleteSqliteBackupApi(id);
      setBackupData(res);
      setConfirmDeleteId(null);
      setStatusMsg('選択したバックアップ履歴を削除しました。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'バックアップの削除に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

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
      await loadBackups();
      setStatusMsg('JSONバックアップをローカルSQLiteへ正常にインポートしました（直前の状態は自動退避済）。');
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
      await loadBackups();
      setStatusMsg('SQLiteデータベースファイルを検証し、正常に復元しました（直前の状態は自動退避済）。');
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
      await loadBackups();
      setStatusMsg('サンプルキャリアデータを登録しました（上書き前の状態はサンドボックスへ自動退避済）。');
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
      await loadBackups();
      setStatusMsg('ローカルSQLiteの全データを初期化しました（初期化前の状態は履歴へ自動退避済）。');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '初期化に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const backups = backupData?.backups ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-manager-title"
    >
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-blue-700 shrink-0" />
            <h2 id="data-manager-title" className="text-base font-semibold text-slate-900">
              ローカルSQLite保存・バックアップ履歴管理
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

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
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
              全ステップの入力内容はローカルSQLiteデータベースへ自動保存されます。バックアップはDownloadsフォルダではなく、アプリ専用のサンドボックス領域（
              <span className="font-mono text-xs text-slate-800">data/backups/</span>
              ）で世代管理できるため誤削除を防げます。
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

          {/* Sandbox SQLite Backup History (Primary Workflow) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-blue-700 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900">
                  サンドボックス内 SQLiteバックアップ履歴
                </h3>
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {backupData
                  ? `${backupData.backupDir}/ · ${backups.length}件 · 合計 ${formatBytes(backupData.totalSizeBytes)}`
                  : '確認中...'}
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              いつでも現在のSQLiteスナップショットをサンドボックス内に保存し、過去の時点へワンクリックで復元できます。復元・インポート・初期化の直前にも自動で退避バックアップが作成されます。
            </p>

            {/* Create Snapshot Form */}
            <form onSubmit={handleCreateBackup} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newBackupLabel}
                onChange={(e) => setNewBackupLabel(e.target.value)}
                maxLength={120}
                placeholder="任意メモ（例：職務経歴書の整理完了、A社一次面接前）"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
                サンドボックスへバックアップ保存
              </button>
            </form>

            {/* Backup History Table / List */}
            {backupsLoading && !backupData ? (
              <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2 border border-slate-200 rounded-lg">
                <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                バックアップ履歴を読み込んでいます...
              </div>
            ) : backups.length === 0 ? (
              <div className="py-8 px-4 border border-dashed border-slate-300 rounded-lg text-center text-xs text-slate-500 leading-relaxed">
                サンドボックス内に保存されたバックアップはまだありません。上の「サンドボックスへバックアップ保存」から最初のスナップショットを作成できます。
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-72 overflow-y-auto">
                {backups.map((entry) => {
                  const isRestoring = confirmRestoreId === entry.id;
                  const isDeleting = confirmDeleteId === entry.id;
                  const isEditing = editingLabelId === entry.id;
                  return (
                    <div key={entry.id} className="px-4 py-3 hover:bg-slate-50/70 transition-colors space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={editingLabelText}
                                onChange={(e) => setEditingLabelText(e.target.value)}
                                maxLength={120}
                                placeholder="メモを入力（空欄可）"
                                className="flex-1 min-w-0 px-2.5 py-1 text-sm bg-white border border-slate-300 rounded-md"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveLabel(entry.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap shrink-0 disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                保存
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingLabelId(null)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                              >
                                キャンセル
                              </button>
                            </div>
                          ) : (
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {entry.label || 'メモなしスナップショット'}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-mono tabular-nums text-slate-700">
                              {formatTimestamp(entry.createdAt)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                entry.reason === 'manual' ? 'text-blue-700 font-medium' : 'text-slate-600'
                              }
                            >
                              {formatReasonLabel(entry.reason)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatBytes(entry.fileSizeBytes)}</span>
                          </div>

                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {formatCountsSummary(entry.counts)}
                          </div>
                        </div>

                        {!isEditing && !isRestoring && !isDeleting && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setConfirmRestoreId(entry.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              復元
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setConfirmRestoreId(null);
                                setConfirmDeleteId(null);
                                setEditingLabelId(entry.id);
                                setEditingLabelText(entry.label);
                              }}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
                              title="メモを編集"
                              aria-label="メモを編集"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={`/api/data/backups/${encodeURIComponent(entry.id)}/download`}
                              download
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
                              title="この世代の .sqlite を外部保存"
                              aria-label="この世代をダウンロード"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setConfirmRestoreId(null);
                                setConfirmDeleteId(entry.id);
                              }}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors shrink-0"
                              title="この履歴を削除"
                              aria-label="この履歴を削除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {isRestoring && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
                          <span className="text-slate-700">
                            この時点のデータへ復元しますか？（現在の状態は復元前バックアップとして自動保存されます）
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRestoreBackup(entry)}
                              className="px-3 py-1.5 font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap disabled:opacity-50"
                            >
                              復元を実行
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(null)}
                              className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                            >
                              キャンセル
                            </button>
                          </div>
                        </div>
                      )}

                      {isDeleting && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
                          <span className="text-red-700 font-medium">
                            このバックアップファイルをサンドボックスから削除しますか？
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteBackup(entry.id)}
                              className="px-3 py-1.5 font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap disabled:opacity-50"
                            >
                              削除する
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                            >
                              キャンセル
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <hr className="border-slate-200" />

          {/* Report Export (PDF / Word / Excel) */}
          {onOpenPdfExport && (
            <>
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-slate-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    レポート出力（PDF / MS Word / MS Excel）
                  </h3>
                </div>
                <p className="text-xs text-slate-600">
                  全12ステップのまとめ、特定ステップ、またはステップ5の応募書類セットを、A4見切れ防止PDF・MS Word（.docx）・MS Excel（.xlsx）で出力します。
                </p>
                <div>
                  <button
                    type="button"
                    onClick={onOpenPdfExport}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-4 h-4" />
                    PDF・Word・Excel出力を開く
                  </button>
                </div>
              </section>
              <hr className="border-slate-200" />
            </>
          )}

          {/* External File Export / Import (Secondary, for PC migration) */}
          <section className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  外部ファイル連携（別PC移行・持ち出し用）
                </h3>
              </div>
              <p className="text-xs text-slate-600">
                通常は上のサンドボックス履歴管理のご利用をおすすめします。別PCへの移行などが必要な場合は、JSONや .sqlite ファイルを外部へ入出力できます。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="/api/data/export-json"
                download
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <FileJson className="w-3.5 h-3.5" />
                JSONエクスポート
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => jsonInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                JSONインポート
              </button>
              <a
                href="/api/data/export-sqlite"
                download
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                .sqlite 外部保存
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => sqliteInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                .sqlite 外部から復元
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleJsonImport}
                className="hidden"
              />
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
