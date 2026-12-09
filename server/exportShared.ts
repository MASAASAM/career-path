import { STEPS } from '../src/constants/steps.ts';
import type { StepDefinition, StepId, WorkspaceData } from '../src/types.ts';

export type OfficeExportScope = 'all' | 'current' | 'selected' | 'document';

export interface OfficeExportOptions {
  scope: OfficeExportScope;
  activeStep?: StepId;
  selectedSteps?: StepId[];
  documentId?: string;
  skipEmptySteps?: boolean;
  includeTranscripts?: boolean;
  includeAdvisorChat?: boolean;
}

export function normalizeOfficeExportOptions(raw: unknown): OfficeExportOptions {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const allowedScopes = new Set<OfficeExportScope>(['all', 'current', 'selected', 'document']);
  const scope: OfficeExportScope = allowedScopes.has(obj.scope as OfficeExportScope)
    ? (obj.scope as OfficeExportScope)
    : 'all';

  const rawActive = Number(obj.activeStep);
  const activeStep: StepId | undefined =
    Number.isInteger(rawActive) && rawActive >= 1 && rawActive <= 12 ? (rawActive as StepId) : undefined;

  const selectedSteps: StepId[] | undefined = Array.isArray(obj.selectedSteps)
    ? Array.from(
        new Set(
          obj.selectedSteps
            .map((v) => Number(v))
            .filter((n): n is StepId => Number.isInteger(n) && n >= 1 && n <= 12)
        )
      ).sort((a, b) => a - b)
    : undefined;

  const documentId =
    typeof obj.documentId === 'string' && obj.documentId.trim()
      ? obj.documentId.trim().slice(0, 80)
      : undefined;

  return {
    scope,
    activeStep,
    selectedSteps,
    documentId,
    skipEmptySteps: obj.skipEmptySteps === undefined ? true : Boolean(obj.skipEmptySteps),
    includeTranscripts: obj.includeTranscripts === undefined ? true : Boolean(obj.includeTranscripts),
    includeAdvisorChat: Boolean(obj.includeAdvisorChat),
  };
}

export function formatDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function formatReadableDate(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}年${pad(now.getMonth() + 1)}月${pad(now.getDate())}日 ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

export function sanitizeFileName(raw: string): string {
  return raw.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'careerforge';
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
          workspace.identity.valueProps.length > 0
      );
    case 3:
      return (
        workspace.careerPaths.length > 0 ||
        Boolean(workspace.careerExplorerPrefs.interests.trim() || workspace.careerExplorerPrefs.workStyle.trim())
      );
    case 4:
      return (
        workspace.jobPlan.tasks.length > 0 ||
        Boolean(workspace.jobPlan.strategySummary.trim()) ||
        workspace.jobPlan.kpis.length > 0
      );
    case 5:
      return workspace.documents.length > 0;
    case 6:
      return Object.keys(workspace.onlinePresence).length > 0;
    case 7:
      return workspace.applications.length > 0;
    case 8:
      return workspace.contacts.length > 0;
    case 9:
      return (
        Boolean(workspace.strategicApproach.strategyOverview.trim()) ||
        workspace.strategicApproach.channels.length > 0 ||
        workspace.strategicApproach.actionItems.length > 0
      );
    case 10:
      return (
        workspace.interviewPrep.formatChecklist.length > 0 ||
        Boolean(
          workspace.interviewPrep.pitch1Min.trim() ||
            workspace.interviewPrep.pitch3Min.trim() ||
            workspace.interviewPrep.presentationOutline.trim()
        )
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
            workspace.followUp.followUpChecklist.length > 0
        )
      );
  }
}

export function getStepDataSummary(workspace: WorkspaceData, stepId: StepId): string {
  switch (stepId) {
    case 1:
      return `経験 ${workspace.experiences.length}件 · スキル ${workspace.skills.length}件`;
    case 2:
      return workspace.identity.selectedStatement.trim() ? 'ステートメント作成済' : '未入力';
    case 3:
      return `キャリア候補 ${workspace.careerPaths.length}件`;
    case 4:
      return `タスク ${workspace.jobPlan.tasks.length}件 · KPI ${workspace.jobPlan.kpis.length}件`;
    case 5:
      return `企業別書類 ${workspace.documents.length}社分`;
    case 6:
      return `設計済SNS ${Object.keys(workspace.onlinePresence).length}件`;
    case 7:
      return `応募案件 ${workspace.applications.length}件`;
    case 8:
      return `コンタクト ${workspace.contacts.length}名`;
    case 9:
      return `戦術 ${workspace.strategicApproach.channels.length}件 · アクション ${workspace.strategicApproach.actionItems.length}件`;
    case 10:
      return workspace.interviewPrep.pitch1Min || workspace.interviewPrep.pitch3Min
        ? 'プレゼン台本・準備作成済'
        : `チェックリスト ${workspace.interviewPrep.formatChecklist.length}件`;
    case 11:
      return `STAR ${workspace.starStories.length}件 · 企業ノート ${workspace.companyNotebooks.length}社`;
    case 12:
      return `模擬面接 ${workspace.mockSessions.length}件 · フォローアップ${workspace.followUp.thankYouEmail ? '有' : '未作成'}`;
  }
}

export function resolveIncludedSteps(workspace: WorkspaceData, options: OfficeExportOptions): StepDefinition[] {
  if (options.scope === 'current' && options.activeStep) {
    const def = STEPS.find((s) => s.id === options.activeStep);
    return def ? [def] : [STEPS[0]];
  }
  if (options.scope === 'selected') {
    const chosen = new Set(options.selectedSteps ?? []);
    const matched = STEPS.filter((s) => chosen.has(s.id));
    return matched.length > 0 ? matched : STEPS;
  }
  if (options.skipEmptySteps) {
    const populated = STEPS.filter((s) => hasStepData(workspace, s.id));
    return populated.length > 0 ? populated : STEPS;
  }
  return STEPS;
}

export function buildExportFileName(
  workspace: WorkspaceData,
  options: OfficeExportOptions,
  ext: 'docx' | 'xlsx'
): string {
  const stamp = formatDateStamp();
  if (options.scope === 'document') {
    const doc = workspace.documents.find((d) => d.id === options.documentId) ?? workspace.documents[0];
    if (doc) {
      return `${sanitizeFileName(`${doc.company}_${doc.role}`)}_応募書類_${stamp}.${ext}`;
    }
    return `careerforge_document_${stamp}.${ext}`;
  }
  if (options.scope === 'current' && options.activeStep) {
    const step = STEPS.find((s) => s.id === options.activeStep);
    return `CareerForge_Step${String(options.activeStep).padStart(2, '0')}_${sanitizeFileName(
      step?.shortTitle ?? ''
    )}_${stamp}.${ext}`;
  }
  if (options.scope === 'selected') {
    return `CareerForge_選択ステップ_${stamp}.${ext}`;
  }
  return `CareerForge_キャリア総合レポート_${stamp}.${ext}`;
}
