import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Database,
  FileText,
  Menu,
  X,
} from 'lucide-react';
import { CareerAdvisorChat } from './components/CareerAdvisorChat.tsx';
import { DataManagerModal } from './components/DataManagerModal.tsx';
import { PdfExportModal } from './components/PdfExportModal.tsx';
import { PrintableReport } from './components/PrintableReport.tsx';
import { Step1Skills, Step2Identity, Step3CareerDreamer } from './components/steps/Phase1Steps.tsx';
import { Step4JobPlan, Step5Documents, Step6OnlinePresence } from './components/steps/Phase2Steps.tsx';
import { Step7Tracker, Step8Networking, Step9StrategicApproach } from './components/steps/Phase3Steps.tsx';
import {
  Step10InterviewPrep,
  Step11StarAndResearch,
  Step12MockAndFollowUp,
} from './components/steps/Phase4Steps.tsx';
import { createEmptyWorkspace, PHASE_LABELS, STEPS } from './constants/steps.ts';
import { fetchWorkspace, toggleStepDone, type WorkspaceResponse } from './lib/api.ts';
import type { PdfExportOptions } from './lib/pdfExport.ts';
import type { CustomInterviewerPersona, DatabaseStats, StepId, WorkspaceData } from './types.ts';

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceData>(() => createEmptyWorkspace());
  const [stats, setStats] = useState<DatabaseStats | null>(null);
  const [activeStep, setActiveStep] = useState<StepId>(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dataModalOpen, setDataModalOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [printOptions, setPrintOptions] = useState<PdfExportOptions>({
    scope: 'all',
    skipEmptySteps: true,
    includeTranscripts: true,
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [includeWorkspaceData, setIncludeWorkspaceData] = useState(false);
  const [customPersonas, setCustomPersonas] = useState<CustomInterviewerPersona[]>([]);
  const [personasCacheKey, setPersonasCacheKey] = useState<string>('');

  const handleRequestBrowserPrint = (options: PdfExportOptions) => {
    setPrintOptions(options);
    setPdfModalOpen(false);
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleSync = (res: WorkspaceResponse) => {
    setWorkspace(res.workspace);
    setStats(res.stats);
  };

  useEffect(() => {
    let active = true;
    fetchWorkspace()
      .then((res) => {
        if (!active) return;
        handleSync(res);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'SQLiteデータの読み込みに失敗しました。');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentStepDef = STEPS.find((s) => s.id === activeStep) ?? STEPS[0];
  const isCurrentCompleted = workspace.completedSteps.includes(activeStep);
  const completedCount = workspace.completedSteps.length;
  const progressPct = Math.round((completedCount / STEPS.length) * 100);

  const handleToggleComplete = async () => {
    try {
      const res = await toggleStepDone(activeStep, !isCurrentCompleted);
      handleSync(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '進捗の保存に失敗しました。');
    }
  };

  const goStep = (id: StepId) => {
    setActiveStep(id);
    setErrorMsg(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderStepContent = () => {
    const props = {
      workspace,
      onSync: handleSync,
      onError: (msg: string) => setErrorMsg(msg),
    };

    switch (activeStep) {
      case 1:
        return <Step1Skills {...props} />;
      case 2:
        return <Step2Identity {...props} />;
      case 3:
        return <Step3CareerDreamer {...props} />;
      case 4:
        return <Step4JobPlan {...props} />;
      case 5:
        return <Step5Documents {...props} />;
      case 6:
        return <Step6OnlinePresence {...props} />;
      case 7:
        return <Step7Tracker {...props} />;
      case 8:
        return <Step8Networking {...props} />;
      case 9:
        return <Step9StrategicApproach {...props} />;
      case 10:
        return <Step10InterviewPrep {...props} />;
      case 11:
        return <Step11StarAndResearch {...props} />;
      case 12:
        return (
          <Step12MockAndFollowUp
            {...props}
            includeWorkspaceData={includeWorkspaceData}
            customPersonas={customPersonas}
            personasCacheKey={personasCacheKey}
            onUpdateCustomPersonas={(personas, key) => {
              setCustomPersonas(personas);
              setPersonasCacheKey(key);
            }}
          />
        );
    }
  };

  const phases: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-50 border-r border-slate-200">
      {/* Brand */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          CareerForge
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          aria-label="メニューを閉じる"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Progress summary */}
      <div className="px-5 py-4 border-b border-slate-200 space-y-2 shrink-0">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-medium text-slate-700">ロードマップ進捗</span>
          <span className="font-mono tabular-nums text-slate-500">
            {completedCount} / {STEPS.length} ({progressPct}%)
          </span>
        </div>
        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-700 transition-transform duration-200 origin-left"
            style={{ transform: `scaleX(${completedCount / STEPS.length})` }}
          />
        </div>
      </div>

      {/* 12 Sequential Steps grouped by 4 Phases */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="キャリアロードマップ">
        {phases.map((phaseNum) => {
          const phaseSteps = STEPS.filter((s) => s.phase === phaseNum);
          return (
            <div key={phaseNum} className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-500">
                {PHASE_LABELS[phaseNum]}
              </div>
              {phaseSteps.map((step) => {
                const isActive = activeStep === step.id;
                const isDone = workspace.completedSteps.includes(step.id);
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => goStep(step.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-white text-blue-700 font-semibold shadow-sm ring-1 ring-slate-200'
                        : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-900'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded flex items-center justify-center font-mono text-[11px] tabular-nums shrink-0 ${
                        isDone
                          ? 'bg-emerald-600 text-white'
                          : isActive
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-200/80 text-slate-600'
                      }`}
                    >
                      {isDone ? <Check className="w-3 h-3" /> : String(step.id).padStart(2, '0')}
                    </span>
                    <span className="truncate">{step.shortTitle}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Local SQLite & Data Management Trigger */}
      <div className="p-3 border-t border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            setDataModalOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
        >
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <Database className="w-4 h-4 text-blue-700 shrink-0" />
            データ管理・SQLite
          </span>
          <span className="text-[11px] text-slate-400 font-mono whitespace-nowrap">入出力</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="min-h-screen bg-white text-slate-900 flex print:hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-[272px] shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-[280px] max-w-[85vw] h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (Breadcrumb left, 1 primary action right) */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="ステップ一覧を開く"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 truncate flex items-center gap-2">
              <span className="hidden sm:inline">{currentStepDef.phaseTitle}</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 font-mono tabular-nums">
                {String(currentStepDef.id).padStart(2, '0')}.
              </span>
              <span className="font-medium text-slate-900 truncate">{currentStepDef.shortTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPdfModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-blue-700" />
              PDF・Office出力
            </button>
            <button
              type="button"
              onClick={() => setDataModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-blue-700" />
              SQLite・入出力
            </button>
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 w-full max-w-[1080px] mx-auto px-5 sm:px-8 py-8 space-y-8">
          {/* Step Header */}
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-slate-200 pb-6">
            <div className="space-y-2 max-w-2xl">
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <span>{currentStepDef.phaseTitle}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">ステップ {String(currentStepDef.id).padStart(2, '0')} / 12</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {currentStepDef.title}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">{currentStepDef.objective}</p>
            </div>

            <button
              type="button"
              onClick={handleToggleComplete}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                isCurrentCompleted
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Check className={`w-4 h-4 ${isCurrentCompleted ? 'text-emerald-600' : 'text-slate-400'}`} />
              {isCurrentCompleted ? 'このステップは完了済み' : '完了としてマーク'}
            </button>
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md flex items-start justify-between gap-3 text-sm text-red-800">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="p-1 text-red-500 hover:text-red-800 shrink-0"
                aria-label="エラーを閉じる"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Active Step Body */}
          {loading ? (
            <div className="space-y-4 py-8">
              <div className="h-10 bg-slate-100 rounded-md animate-pulse" />
              <div className="h-32 bg-slate-100 rounded-md animate-pulse" />
              <div className="h-32 bg-slate-100 rounded-md animate-pulse" />
            </div>
          ) : (
            <div>{renderStepContent()}</div>
          )}

          {/* Sequential Navigation Footer */}
          <footer className="pt-8 mt-8 border-t border-slate-200 flex items-center justify-between gap-4">
            {activeStep > 1 ? (
              <button
                type="button"
                onClick={() => goStep((activeStep - 1) as StepId)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                前のステップへ
              </button>
            ) : (
              <div />
            )}

            {activeStep < 12 ? (
              <button
                type="button"
                onClick={() => goStep((activeStep + 1) as StepId)}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
              >
                次のステップ（{String(activeStep + 1).padStart(2, '0')}）へ進む
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDataModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
              >
                <Database className="w-4 h-4" />
                全データをバックアップ保存
              </button>
            )}
          </footer>
        </main>
      </div>

      <DataManagerModal
        open={dataModalOpen}
        stats={stats}
        onClose={() => setDataModalOpen(false)}
        onSync={handleSync}
        onOpenPdfExport={() => {
          setDataModalOpen(false);
          setPdfModalOpen(true);
        }}
      />

      <PdfExportModal
        open={pdfModalOpen}
        workspace={workspace}
        activeStep={activeStep}
        onClose={() => setPdfModalOpen(false)}
        onRequestBrowserPrint={handleRequestBrowserPrint}
      />

      <CareerAdvisorChat
        activeStep={activeStep}
        workspace={workspace}
        includeWorkspaceData={includeWorkspaceData}
        onChangeIncludeWorkspaceData={setIncludeWorkspaceData}
        onSync={handleSync}
      />
      </div>

      <PrintableReport workspace={workspace} options={printOptions} />
    </>
  );
}
