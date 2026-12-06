export type StepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export interface StepDefinition {
  id: StepId;
  phase: 1 | 2 | 3 | 4;
  phaseTitle: string;
  shortTitle: string;
  title: string;
  objective: string;
}

export interface ExperienceItem {
  id: string;
  title: string;
  organization: string;
  period: string;
  description: string;
  achievements: string;
  sortOrder?: number;
  createdAt: string;
}

export interface TransferableSkill {
  id: string;
  name: string;
  category: string;
  evidence: string;
  futureApplication: string;
  phrasing: string;
  sortOrder?: number;
  createdAt: string;
}

export interface IdentityStatementData {
  targetRole: string;
  targetIndustry: string;
  coreValues: string;
  desiredImpact: string;
  tone: string;
  selectedStatement: string;
  elevatorPitch: string;
  valueProps: string[];
  alternatives: Array<{ label: string; statement: string; useCase: string }>;
}

export interface CareerPathItem {
  id: string;
  title: string;
  industry: string;
  fitReason: string;
  leveragedSkills: string[];
  skillGaps: string[];
  transitionPlan: string;
  bookmarked: boolean;
  sortOrder?: number;
  createdAt: string;
}

export interface CareerExplorerPrefs {
  interests: string;
  workStyle: string;
  priorities: string;
}

export interface PlanTask {
  id: string;
  week: string;
  title: string;
  category: string;
  detail: string;
  completed: boolean;
}

export interface JobSearchPlanData {
  timelineWeeks: number;
  weeklyHours: number;
  targetStartDate: string;
  currentStatus: string;
  strategySummary: string;
  kpis: string[];
  tasks: PlanTask[];
}

export interface TailoredDocument {
  id: string;
  company: string;
  role: string;
  jobDescription: string;
  resumeSummary: string;
  resumeBullets: string;
  coverLetter: string;
  atsKeywords: string[];
  customizationTips: string[];
  sortOrder?: number;
  createdAt: string;
}

export interface OnlinePresencePlatform {
  platform: string;
  headline: string;
  bio: string;
  featuredProjects: string;
  contentCalendar: string[];
  auditChecklist: Array<{ item: string; done: boolean }>;
  updatedAt: string;
}

export type ApplicationStatus =
  | '検討中'
  | '応募済'
  | '書類通過'
  | '一次面接'
  | '最終面接'
  | '内定'
  | '見送り';

export type ApplicationPriority = '高' | '中' | '低';

export interface JobApplication {
  id: string;
  company: string;
  role: string;
  platform: string;
  status: ApplicationStatus;
  appliedDate: string;
  nextActionDate: string;
  priority: ApplicationPriority;
  url: string;
  notes: string;
  sortOrder?: number;
  updatedAt: string;
}

export interface NetworkContact {
  id: string;
  name: string;
  company: string;
  role: string;
  relationship: string;
  channel: string;
  status: string;
  lastContactDate: string;
  notes: string;
  outreachDraft: string;
  sortOrder?: number;
  updatedAt: string;
}

export interface StrategicApproachData {
  targetCompaniesNote: string;
  networkingGoal: string;
  strategyOverview: string;
  channels: Array<{ name: string; tactics: string; frequency: string }>;
  informationalQuestions: string[];
  actionItems: Array<{ id: string; text: string; done: boolean }>;
}

export interface InterviewPrepData {
  selectedFormat: string;
  targetRoleContext: string;
  formatChecklist: Array<{ id: string; item: string; done: boolean }>;
  firstImpressionTips: string[];
  pitch1Min: string;
  pitch3Min: string;
  presentationOutline: string;
}

export interface StarStory {
  id: string;
  question: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  polishedAnswer: string;
  followUpQuestions: string[];
  tags: string;
  sortOrder?: number;
  updatedAt: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface CompanyNotebook {
  id: string;
  company: string;
  role: string;
  researchMarkdown: string;
  sources: GroundingSource[];
  reverseQuestions: string[];
  userNotes: string;
  sortOrder?: number;
  updatedAt: string;
}

export interface MockTurn {
  role: 'interviewer' | 'candidate';
  text: string;
  timestamp: string;
}

export interface MockSession {
  id: string;
  company: string;
  role: string;
  mode: 'live-voice' | 'text-chat';
  persona: string;
  transcript: MockTurn[];
  feedbackMarkdown: string;
  sortOrder?: number;
  createdAt: string;
}

export type ReorderableEntity =
  | 'experiences'
  | 'skills'
  | 'careerPaths'
  | 'documents'
  | 'applications'
  | 'contacts'
  | 'starStories'
  | 'companyNotebooks'
  | 'mockSessions';

export interface CustomInterviewerPersona {
  id: string;
  label: string;
  focus: string;
  questioningStyle: string;
}

export interface FollowUpData {
  company: string;
  role: string;
  interviewerName: string;
  interviewHighlights: string;
  thankYouEmail: string;
  checkInEmail: string;
  reflectionNotes: string;
  followUpChecklist: Array<{ id: string; item: string; done: boolean }>;
}

export interface AdvisorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  stepId?: StepId;
  timestamp: string;
}

export interface WorkspaceData {
  completedSteps: StepId[];
  experiences: ExperienceItem[];
  skills: TransferableSkill[];
  identity: IdentityStatementData;
  careerExplorerPrefs: CareerExplorerPrefs;
  careerPaths: CareerPathItem[];
  jobPlan: JobSearchPlanData;
  documents: TailoredDocument[];
  onlinePresence: Record<string, OnlinePresencePlatform>;
  applications: JobApplication[];
  contacts: NetworkContact[];
  strategicApproach: StrategicApproachData;
  interviewPrep: InterviewPrepData;
  starStories: StarStory[];
  companyNotebooks: CompanyNotebook[];
  mockSessions: MockSession[];
  followUp: FollowUpData;
  advisorChat: AdvisorChatMessage[];
}

export interface DatabaseStats {
  dbPath: string;
  fileSizeBytes: number;
  counts: {
    completedSteps: number;
    experiences: number;
    skills: number;
    careerPaths: number;
    documents: number;
    applications: number;
    contacts: number;
    starStories: number;
    companyNotebooks: number;
    mockSessions: number;
  };
}

export type SqliteBackupReason =
  | 'manual'
  | 'auto-pre-restore'
  | 'auto-pre-import'
  | 'auto-pre-reset'
  | 'auto-pre-sample';

export interface SqliteBackupEntry {
  id: string;
  fileName: string;
  label: string;
  reason: SqliteBackupReason;
  createdAt: string;
  fileSizeBytes: number;
  counts: DatabaseStats['counts'];
}

export interface SqliteBackupListData {
  backupDir: string;
  totalSizeBytes: number;
  backups: SqliteBackupEntry[];
}

