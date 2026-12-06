import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  CareerPathItem,
  CompanyNotebook,
  DatabaseStats,
  ExperienceItem,
  JobApplication,
  MockSession,
  NetworkContact,
  ReorderableEntity,
  SqliteBackupEntry,
  SqliteBackupListData,
  SqliteBackupReason,
  StarStory,
  StepId,
  TailoredDocument,
  TransferableSkill,
  WorkspaceData,
} from '../src/types.ts';
import { createEmptyWorkspace } from '../src/constants/steps.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE_NAME = 'career_studio.sqlite';
export const DB_PATH = path.resolve(DATA_DIR, DB_FILE_NAME);
const BACKUP_DIR_NAME = 'backups';
export const BACKUP_DIR = path.resolve(DATA_DIR, BACKUP_DIR_NAME);
const BACKUP_MANIFEST_PATH = path.resolve(BACKUP_DIR, 'manifest.json');
const BACKUP_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;
const BACKUP_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.sqlite$/;
const MAX_MANUAL_BACKUPS = 100;
const MAX_AUTO_BACKUPS = 30;

if (!DB_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database path configuration');
}
if (!BACKUP_DIR.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid backup directory configuration');
}
if (!BACKUP_MANIFEST_PATH.startsWith(BACKUP_DIR + path.sep)) {
  throw new Error('Invalid backup manifest path configuration');
}

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const ORDERED_TABLE_CONFIGS: ReadonlyArray<{
  entity: ReorderableEntity;
  table: string;
  legacyOrderBy: string;
}> = [
  { entity: 'experiences', table: 'experiences', legacyOrderBy: 'created_at DESC' },
  { entity: 'skills', table: 'skills', legacyOrderBy: 'created_at DESC' },
  { entity: 'careerPaths', table: 'career_paths', legacyOrderBy: 'bookmarked DESC, created_at DESC' },
  { entity: 'documents', table: 'documents', legacyOrderBy: 'created_at DESC' },
  { entity: 'applications', table: 'applications', legacyOrderBy: 'updated_at DESC' },
  { entity: 'contacts', table: 'contacts', legacyOrderBy: 'updated_at DESC' },
  { entity: 'starStories', table: 'star_stories', legacyOrderBy: 'updated_at DESC' },
  { entity: 'companyNotebooks', table: 'company_notebooks', legacyOrderBy: 'updated_at DESC' },
  { entity: 'mockSessions', table: 'mock_sessions', legacyOrderBy: 'created_at DESC' },
];

const ENTITY_TO_TABLE: Record<ReorderableEntity, string> = {
  experiences: 'experiences',
  skills: 'skills',
  careerPaths: 'career_paths',
  documents: 'documents',
  applications: 'applications',
  contacts: 'contacts',
  starStories: 'star_stories',
  companyNotebooks: 'company_notebooks',
  mockSessions: 'mock_sessions',
};

let db: Database.Database = openAndInitialize(DB_PATH);

function openAndInitialize(filePath: string): Database.Database {
  const instance = new Database(filePath);
  instance.pragma('journal_mode = WAL');
  instance.pragma('foreign_keys = ON');
  initSchema(instance);
  return instance;
}

function initSchema(instance: Database.Database): void {
  instance.exec(`
    CREATE TABLE IF NOT EXISTS step_progress (
      step_id INTEGER PRIMARY KEY,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_kv (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS experiences (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      organization TEXT NOT NULL,
      period TEXT NOT NULL,
      description TEXT NOT NULL,
      achievements TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      evidence TEXT NOT NULL,
      future_application TEXT NOT NULL,
      phrasing TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS career_paths (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      industry TEXT NOT NULL,
      fit_reason TEXT NOT NULL,
      leveraged_skills_json TEXT NOT NULL,
      skill_gaps_json TEXT NOT NULL,
      transition_plan TEXT NOT NULL,
      bookmarked INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      job_description TEXT NOT NULL,
      resume_summary TEXT NOT NULL,
      resume_bullets TEXT NOT NULL,
      cover_letter TEXT NOT NULL,
      ats_keywords_json TEXT NOT NULL,
      customization_tips_json TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL,
      applied_date TEXT NOT NULL,
      next_action_date TEXT NOT NULL,
      priority TEXT NOT NULL,
      url TEXT NOT NULL,
      notes TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      relationship TEXT NOT NULL,
      channel TEXT NOT NULL,
      status TEXT NOT NULL,
      last_contact_date TEXT NOT NULL,
      notes TEXT NOT NULL,
      outreach_draft TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS star_stories (
      id TEXT PRIMARY KEY,
      question TEXT NOT NULL,
      situation TEXT NOT NULL,
      task TEXT NOT NULL,
      action TEXT NOT NULL,
      result TEXT NOT NULL,
      polished_answer TEXT NOT NULL,
      follow_up_questions_json TEXT NOT NULL,
      tags TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_notebooks (
      id TEXT PRIMARY KEY,
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      research_markdown TEXT NOT NULL,
      sources_json TEXT NOT NULL,
      reverse_questions_json TEXT NOT NULL,
      user_notes TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mock_sessions (
      id TEXT PRIMARY KEY,
      company TEXT NOT NULL,
      role TEXT NOT NULL,
      mode TEXT NOT NULL,
      persona TEXT NOT NULL,
      transcript_json TEXT NOT NULL,
      feedback_markdown TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  ensureSortOrderColumns(instance);
}

function ensureSortOrderColumns(instance: Database.Database): void {
  for (const cfg of ORDERED_TABLE_CONFIGS) {
    const cols = instance.prepare(`PRAGMA table_info(${cfg.table})`).all() as Array<{ name: string }>;
    const hasSortOrder = cols.some((c) => c.name === 'sort_order');
    if (!hasSortOrder) {
      instance.exec(`ALTER TABLE ${cfg.table} ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0`);
      const rows = instance
        .prepare(`SELECT id FROM ${cfg.table} ORDER BY ${cfg.legacyOrderBy}`)
        .all() as Array<{ id: string }>;
      const updateStmt = instance.prepare(`UPDATE ${cfg.table} SET sort_order = ? WHERE id = ?`);
      const backfill = instance.transaction(() => {
        rows.forEach((row, idx) => {
          updateStmt.run(idx, row.id);
        });
      });
      backfill();
    }
  }
}

function resolveInsertSortOrder(table: string, explicitOrder?: number): number {
  if (typeof explicitOrder === 'number' && Number.isFinite(explicitOrder)) {
    return Math.trunc(explicitOrder);
  }
  const row = db
    .prepare(`SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM ${table}`)
    .get() as { next_order: number } | undefined;
  return row?.next_order ?? 0;
}

export function reorderEntities(entity: ReorderableEntity, orderedIds: string[]): void {
  const table = ENTITY_TO_TABLE[entity];
  if (!table) {
    throw new Error('並び替え対象が不正です。');
  }
  const existingRows = db
    .prepare(`SELECT id FROM ${table} ORDER BY sort_order ASC, rowid ASC`)
    .all() as Array<{ id: string }>;
  const existingSet = new Set(existingRows.map((r) => r.id));

  const seen = new Set<string>();
  const finalOrder: string[] = [];
  for (const id of orderedIds) {
    if (existingSet.has(id) && !seen.has(id)) {
      seen.add(id);
      finalOrder.push(id);
    }
  }
  for (const row of existingRows) {
    if (!seen.has(row.id)) {
      finalOrder.push(row.id);
    }
  }

  const updateStmt = db.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ?`);
  const tx = db.transaction(() => {
    finalOrder.forEach((id, idx) => {
      updateStmt.run(idx, id);
    });
  });
  tx();
}

function safeJsonParse<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getKv<T>(key: string, fallback: T): T {
  const row = db
    .prepare('SELECT value_json FROM workspace_kv WHERE key = ?')
    .get(key) as { value_json: string } | undefined;
  return safeJsonParse<T>(row?.value_json, fallback);
}

export function setKv(key: string, value: unknown): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO workspace_kv (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(value), now);
}

export function setStepCompleted(stepId: StepId, completed: boolean): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO step_progress (step_id, completed, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(step_id) DO UPDATE SET completed = excluded.completed, updated_at = excluded.updated_at`
  ).run(stepId, completed ? 1 : 0, now);
}

export function getWorkspace(): WorkspaceData {
  const defaults = createEmptyWorkspace();

  const stepRows = db
    .prepare('SELECT step_id FROM step_progress WHERE completed = 1 ORDER BY step_id ASC')
    .all() as Array<{ step_id: number }>;

  const experiences = (
    db.prepare('SELECT * FROM experiences ORDER BY sort_order ASC, created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<ExperienceItem>((r) => ({
    id: String(r.id),
    title: String(r.title),
    organization: String(r.organization),
    period: String(r.period),
    description: String(r.description),
    achievements: String(r.achievements),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
  }));

  const skills = (
    db.prepare('SELECT * FROM skills ORDER BY sort_order ASC, created_at DESC').all() as Array<Record<string, unknown>>
  ).map<TransferableSkill>((r) => ({
    id: String(r.id),
    name: String(r.name),
    category: String(r.category),
    evidence: String(r.evidence),
    futureApplication: String(r.future_application),
    phrasing: String(r.phrasing),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
  }));

  const careerPaths = (
    db.prepare('SELECT * FROM career_paths ORDER BY sort_order ASC, bookmarked DESC, created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<CareerPathItem>((r) => ({
    id: String(r.id),
    title: String(r.title),
    industry: String(r.industry),
    fitReason: String(r.fit_reason),
    leveragedSkills: safeJsonParse<string[]>(String(r.leveraged_skills_json), []),
    skillGaps: safeJsonParse<string[]>(String(r.skill_gaps_json), []),
    transitionPlan: String(r.transition_plan),
    bookmarked: Number(r.bookmarked) === 1,
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
  }));

  const documents = (
    db.prepare('SELECT * FROM documents ORDER BY sort_order ASC, created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<TailoredDocument>((r) => ({
    id: String(r.id),
    company: String(r.company),
    role: String(r.role),
    jobDescription: String(r.job_description),
    resumeSummary: String(r.resume_summary),
    resumeBullets: String(r.resume_bullets),
    coverLetter: String(r.cover_letter),
    atsKeywords: safeJsonParse<string[]>(String(r.ats_keywords_json), []),
    customizationTips: safeJsonParse<string[]>(String(r.customization_tips_json), []),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
  }));

  const applications = (
    db.prepare('SELECT * FROM applications ORDER BY sort_order ASC, updated_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<JobApplication>((r) => ({
    id: String(r.id),
    company: String(r.company),
    role: String(r.role),
    platform: String(r.platform),
    status: String(r.status) as JobApplication['status'],
    appliedDate: String(r.applied_date),
    nextActionDate: String(r.next_action_date),
    priority: String(r.priority) as JobApplication['priority'],
    url: String(r.url),
    notes: String(r.notes),
    sortOrder: Number(r.sort_order ?? 0),
    updatedAt: String(r.updated_at),
  }));

  const contacts = (
    db.prepare('SELECT * FROM contacts ORDER BY sort_order ASC, updated_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<NetworkContact>((r) => ({
    id: String(r.id),
    name: String(r.name),
    company: String(r.company),
    role: String(r.role),
    relationship: String(r.relationship),
    channel: String(r.channel),
    status: String(r.status),
    lastContactDate: String(r.last_contact_date),
    notes: String(r.notes),
    outreachDraft: String(r.outreach_draft),
    sortOrder: Number(r.sort_order ?? 0),
    updatedAt: String(r.updated_at),
  }));

  const starStories = (
    db.prepare('SELECT * FROM star_stories ORDER BY sort_order ASC, updated_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<StarStory>((r) => ({
    id: String(r.id),
    question: String(r.question),
    situation: String(r.situation),
    task: String(r.task),
    action: String(r.action),
    result: String(r.result),
    polishedAnswer: String(r.polished_answer),
    followUpQuestions: safeJsonParse<string[]>(String(r.follow_up_questions_json), []),
    tags: String(r.tags),
    sortOrder: Number(r.sort_order ?? 0),
    updatedAt: String(r.updated_at),
  }));

  const companyNotebooks = (
    db.prepare('SELECT * FROM company_notebooks ORDER BY sort_order ASC, updated_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<CompanyNotebook>((r) => ({
    id: String(r.id),
    company: String(r.company),
    role: String(r.role),
    researchMarkdown: String(r.research_markdown),
    sources: safeJsonParse(String(r.sources_json), []),
    reverseQuestions: safeJsonParse<string[]>(String(r.reverse_questions_json), []),
    userNotes: String(r.user_notes),
    sortOrder: Number(r.sort_order ?? 0),
    updatedAt: String(r.updated_at),
  }));

  const mockSessions = (
    db.prepare('SELECT * FROM mock_sessions ORDER BY sort_order ASC, created_at DESC').all() as Array<
      Record<string, unknown>
    >
  ).map<MockSession>((r) => ({
    id: String(r.id),
    company: String(r.company),
    role: String(r.role),
    mode: r.mode === 'live-voice' ? 'live-voice' : 'text-chat',
    persona: String(r.persona),
    transcript: safeJsonParse(String(r.transcript_json), []),
    feedbackMarkdown: String(r.feedback_markdown),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: String(r.created_at),
  }));

  return {
    completedSteps: stepRows.map((r) => r.step_id as StepId).filter((n) => n >= 1 && n <= 12),
    experiences,
    skills,
    identity: getKv('identity', defaults.identity),
    careerExplorerPrefs: getKv('careerExplorerPrefs', defaults.careerExplorerPrefs),
    careerPaths,
    jobPlan: getKv('jobPlan', defaults.jobPlan),
    documents,
    onlinePresence: getKv('onlinePresence', defaults.onlinePresence),
    applications,
    contacts,
    strategicApproach: getKv('strategicApproach', defaults.strategicApproach),
    interviewPrep: getKv('interviewPrep', defaults.interviewPrep),
    starStories,
    companyNotebooks,
    mockSessions,
    followUp: getKv('followUp', defaults.followUp),
    advisorChat: getKv('advisorChat', defaults.advisorChat),
  };
}

// CRUD helpers for each table
export function upsertExperience(item: ExperienceItem): void {
  const sortOrder = resolveInsertSortOrder('experiences', item.sortOrder);
  db.prepare(
    `INSERT INTO experiences (id, title, organization, period, description, achievements, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       organization = excluded.organization,
       period = excluded.period,
       description = excluded.description,
       achievements = excluded.achievements`
  ).run(
    item.id,
    item.title,
    item.organization,
    item.period,
    item.description,
    item.achievements,
    sortOrder,
    item.createdAt
  );
}

export function deleteExperience(id: string): void {
  db.prepare('DELETE FROM experiences WHERE id = ?').run(id);
}

export function upsertSkill(item: TransferableSkill): void {
  const sortOrder = resolveInsertSortOrder('skills', item.sortOrder);
  db.prepare(
    `INSERT INTO skills (id, name, category, evidence, future_application, phrasing, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       category = excluded.category,
       evidence = excluded.evidence,
       future_application = excluded.future_application,
       phrasing = excluded.phrasing`
  ).run(
    item.id,
    item.name,
    item.category,
    item.evidence,
    item.futureApplication,
    item.phrasing,
    sortOrder,
    item.createdAt
  );
}

export function deleteSkill(id: string): void {
  db.prepare('DELETE FROM skills WHERE id = ?').run(id);
}

export function upsertCareerPath(item: CareerPathItem): void {
  const sortOrder = resolveInsertSortOrder('career_paths', item.sortOrder);
  db.prepare(
    `INSERT INTO career_paths (id, title, industry, fit_reason, leveraged_skills_json, skill_gaps_json, transition_plan, bookmarked, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       industry = excluded.industry,
       fit_reason = excluded.fit_reason,
       leveraged_skills_json = excluded.leveraged_skills_json,
       skill_gaps_json = excluded.skill_gaps_json,
       transition_plan = excluded.transition_plan,
       bookmarked = excluded.bookmarked`
  ).run(
    item.id,
    item.title,
    item.industry,
    item.fitReason,
    JSON.stringify(item.leveragedSkills),
    JSON.stringify(item.skillGaps),
    item.transitionPlan,
    item.bookmarked ? 1 : 0,
    sortOrder,
    item.createdAt
  );
}

export function deleteCareerPath(id: string): void {
  db.prepare('DELETE FROM career_paths WHERE id = ?').run(id);
}

export function upsertDocument(item: TailoredDocument): void {
  const sortOrder = resolveInsertSortOrder('documents', item.sortOrder);
  db.prepare(
    `INSERT INTO documents (id, company, role, job_description, resume_summary, resume_bullets, cover_letter, ats_keywords_json, customization_tips_json, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       company = excluded.company,
       role = excluded.role,
       job_description = excluded.job_description,
       resume_summary = excluded.resume_summary,
       resume_bullets = excluded.resume_bullets,
       cover_letter = excluded.cover_letter,
       ats_keywords_json = excluded.ats_keywords_json,
       customization_tips_json = excluded.customization_tips_json`
  ).run(
    item.id,
    item.company,
    item.role,
    item.jobDescription,
    item.resumeSummary,
    item.resumeBullets,
    item.coverLetter,
    JSON.stringify(item.atsKeywords),
    JSON.stringify(item.customizationTips),
    sortOrder,
    item.createdAt
  );
}

export function deleteDocument(id: string): void {
  db.prepare('DELETE FROM documents WHERE id = ?').run(id);
}

export function upsertApplication(item: JobApplication): void {
  const sortOrder = resolveInsertSortOrder('applications', item.sortOrder);
  db.prepare(
    `INSERT INTO applications (id, company, role, platform, status, applied_date, next_action_date, priority, url, notes, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       company = excluded.company,
       role = excluded.role,
       platform = excluded.platform,
       status = excluded.status,
       applied_date = excluded.applied_date,
       next_action_date = excluded.next_action_date,
       priority = excluded.priority,
       url = excluded.url,
       notes = excluded.notes,
       updated_at = excluded.updated_at`
  ).run(
    item.id,
    item.company,
    item.role,
    item.platform,
    item.status,
    item.appliedDate,
    item.nextActionDate,
    item.priority,
    item.url,
    item.notes,
    sortOrder,
    item.updatedAt
  );
}

export function deleteApplication(id: string): void {
  db.prepare('DELETE FROM applications WHERE id = ?').run(id);
}

export function upsertContact(item: NetworkContact): void {
  const sortOrder = resolveInsertSortOrder('contacts', item.sortOrder);
  db.prepare(
    `INSERT INTO contacts (id, name, company, role, relationship, channel, status, last_contact_date, notes, outreach_draft, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       company = excluded.company,
       role = excluded.role,
       relationship = excluded.relationship,
       channel = excluded.channel,
       status = excluded.status,
       last_contact_date = excluded.last_contact_date,
       notes = excluded.notes,
       outreach_draft = excluded.outreach_draft,
       updated_at = excluded.updated_at`
  ).run(
    item.id,
    item.name,
    item.company,
    item.role,
    item.relationship,
    item.channel,
    item.status,
    item.lastContactDate,
    item.notes,
    item.outreachDraft,
    sortOrder,
    item.updatedAt
  );
}

export function deleteContact(id: string): void {
  db.prepare('DELETE FROM contacts WHERE id = ?').run(id);
}

export function upsertStarStory(item: StarStory): void {
  const sortOrder = resolveInsertSortOrder('star_stories', item.sortOrder);
  db.prepare(
    `INSERT INTO star_stories (id, question, situation, task, action, result, polished_answer, follow_up_questions_json, tags, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       question = excluded.question,
       situation = excluded.situation,
       task = excluded.task,
       action = excluded.action,
       result = excluded.result,
       polished_answer = excluded.polished_answer,
       follow_up_questions_json = excluded.follow_up_questions_json,
       tags = excluded.tags,
       updated_at = excluded.updated_at`
  ).run(
    item.id,
    item.question,
    item.situation,
    item.task,
    item.action,
    item.result,
    item.polishedAnswer,
    JSON.stringify(item.followUpQuestions),
    item.tags,
    sortOrder,
    item.updatedAt
  );
}

export function deleteStarStory(id: string): void {
  db.prepare('DELETE FROM star_stories WHERE id = ?').run(id);
}

export function upsertCompanyNotebook(item: CompanyNotebook): void {
  const sortOrder = resolveInsertSortOrder('company_notebooks', item.sortOrder);
  db.prepare(
    `INSERT INTO company_notebooks (id, company, role, research_markdown, sources_json, reverse_questions_json, user_notes, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       company = excluded.company,
       role = excluded.role,
       research_markdown = excluded.research_markdown,
       sources_json = excluded.sources_json,
       reverse_questions_json = excluded.reverse_questions_json,
       user_notes = excluded.user_notes,
       updated_at = excluded.updated_at`
  ).run(
    item.id,
    item.company,
    item.role,
    item.researchMarkdown,
    JSON.stringify(item.sources),
    JSON.stringify(item.reverseQuestions),
    item.userNotes,
    sortOrder,
    item.updatedAt
  );
}

export function deleteCompanyNotebook(id: string): void {
  db.prepare('DELETE FROM company_notebooks WHERE id = ?').run(id);
}

export function upsertMockSession(item: MockSession): void {
  const sortOrder = resolveInsertSortOrder('mock_sessions', item.sortOrder);
  db.prepare(
    `INSERT INTO mock_sessions (id, company, role, mode, persona, transcript_json, feedback_markdown, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       company = excluded.company,
       role = excluded.role,
       mode = excluded.mode,
       persona = excluded.persona,
       transcript_json = excluded.transcript_json,
       feedback_markdown = excluded.feedback_markdown`
  ).run(
    item.id,
    item.company,
    item.role,
    item.mode,
    item.persona,
    JSON.stringify(item.transcript),
    item.feedbackMarkdown,
    sortOrder,
    item.createdAt
  );
}

export function deleteMockSession(id: string): void {
  db.prepare('DELETE FROM mock_sessions WHERE id = ?').run(id);
}

export function replaceEntireWorkspace(data: WorkspaceData): void {
  const tx = db.transaction((payload: WorkspaceData) => {
    db.exec(`
      DELETE FROM step_progress;
      DELETE FROM workspace_kv;
      DELETE FROM experiences;
      DELETE FROM skills;
      DELETE FROM career_paths;
      DELETE FROM documents;
      DELETE FROM applications;
      DELETE FROM contacts;
      DELETE FROM star_stories;
      DELETE FROM company_notebooks;
      DELETE FROM mock_sessions;
    `);

    for (const stepId of payload.completedSteps ?? []) {
      if (Number.isInteger(stepId) && stepId >= 1 && stepId <= 12) {
        setStepCompleted(stepId, true);
      }
    }

    setKv('identity', payload.identity);
    setKv('careerExplorerPrefs', payload.careerExplorerPrefs);
    setKv('jobPlan', payload.jobPlan);
    setKv('onlinePresence', payload.onlinePresence);
    setKv('strategicApproach', payload.strategicApproach);
    setKv('interviewPrep', payload.interviewPrep);
    setKv('followUp', payload.followUp);
    setKv('advisorChat', payload.advisorChat ?? []);

    (payload.experiences ?? []).forEach((item, idx) =>
      upsertExperience({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.skills ?? []).forEach((item, idx) =>
      upsertSkill({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.careerPaths ?? []).forEach((item, idx) =>
      upsertCareerPath({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.documents ?? []).forEach((item, idx) =>
      upsertDocument({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.applications ?? []).forEach((item, idx) =>
      upsertApplication({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.contacts ?? []).forEach((item, idx) =>
      upsertContact({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.starStories ?? []).forEach((item, idx) =>
      upsertStarStory({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.companyNotebooks ?? []).forEach((item, idx) =>
      upsertCompanyNotebook({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
    (payload.mockSessions ?? []).forEach((item, idx) =>
      upsertMockSession({ ...item, sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx })
    );
  });

  tx(data);
}

export function getDatabaseStats(): DatabaseStats {
  const countTable = (table: string): number => {
    const allowed = new Set([
      'step_progress',
      'experiences',
      'skills',
      'career_paths',
      'documents',
      'applications',
      'contacts',
      'star_stories',
      'company_notebooks',
      'mock_sessions',
    ]);
    if (!allowed.has(table)) return 0;
    const sql =
      table === 'step_progress'
        ? 'SELECT COUNT(*) as c FROM step_progress WHERE completed = 1'
        : `SELECT COUNT(*) as c FROM ${table}`;
    const row = db.prepare(sql).get() as { c: number };
    return row?.c ?? 0;
  };

  let fileSizeBytes = 0;
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    fileSizeBytes = fs.statSync(DB_PATH).size;
  } catch {
    fileSizeBytes = 0;
  }

  return {
    dbPath: `data/${DB_FILE_NAME}`,
    fileSizeBytes,
    counts: {
      completedSteps: countTable('step_progress'),
      experiences: countTable('experiences'),
      skills: countTable('skills'),
      careerPaths: countTable('career_paths'),
      documents: countTable('documents'),
      applications: countTable('applications'),
      contacts: countTable('contacts'),
      starStories: countTable('star_stories'),
      companyNotebooks: countTable('company_notebooks'),
      mockSessions: countTable('mock_sessions'),
    },
  };
}

export async function exportSqliteBuffer(): Promise<Buffer> {
  const snapshotPath = path.resolve(DATA_DIR, `export_${Date.now()}.sqlite`);
  if (!snapshotPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid export snapshot path');
  }
  await db.backup(snapshotPath);
  try {
    return fs.readFileSync(snapshotPath);
  } finally {
    try {
      fs.unlinkSync(snapshotPath);
    } catch {
      // ignore cleanup error
    }
  }
}

function validateAndReplaceFromSqliteFile(sourcePath: string): void {
  const SQLITE_HEADER = 'SQLite format 3\0';
  const fd = fs.openSync(sourcePath, 'r');
  try {
    const headerBuf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, headerBuf, 0, 16, 0);
    if (bytesRead < 16 || headerBuf.toString('utf8') !== SQLITE_HEADER) {
      throw new Error('有効なSQLiteデータベースファイルではありません。');
    }
  } finally {
    fs.closeSync(fd);
  }

  let testDb: Database.Database | null = null;
  try {
    testDb = new Database(sourcePath, { readonly: true });
    const integrity = testDb.pragma('quick_check') as Array<{ quick_check: string }>;
    if (!integrity[0] || integrity[0].quick_check !== 'ok') {
      throw new Error('SQLiteファイルの整合性チェックに失敗しました。');
    }
    const tables = testDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tables.map((t) => t.name));
    if (!tableNames.has('workspace_kv') && !tableNames.has('experiences') && !tableNames.has('applications')) {
      throw new Error('このSQLiteファイルにはCareerForgeのテーブル構造が含まれていません。');
    }
    testDb.close();
    testDb = null;

    db.close();
    fs.copyFileSync(sourcePath, DB_PATH);
    for (const suffix of ['-wal', '-shm']) {
      const walPath = DB_PATH + suffix;
      if (fs.existsSync(walPath)) {
        try {
          fs.unlinkSync(walPath);
        } catch {
          // ignore
        }
      }
    }
    db = openAndInitialize(DB_PATH);
  } finally {
    if (testDb) {
      try {
        testDb.close();
      } catch {
        // ignore
      }
    }
  }
}

export function importSqliteBuffer(buffer: Buffer): void {
  const SQLITE_HEADER = 'SQLite format 3\0';
  if (buffer.length < 100 || buffer.subarray(0, 16).toString('utf8') !== SQLITE_HEADER) {
    throw new Error('有効なSQLiteデータベースファイルではありません。');
  }

  const tempPath = path.resolve(DATA_DIR, `import_validate_${Date.now()}.sqlite`);
  if (!tempPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid import path');
  }

  fs.writeFileSync(tempPath, buffer);
  try {
    validateAndReplaceFromSqliteFile(tempPath);
  } finally {
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // ignore
    }
  }
}

function resolveBackupFilePath(fileName: string): string {
  if (!BACKUP_FILENAME_REGEX.test(fileName) || fileName.includes('..')) {
    throw new Error('バックアップファイル名が不正です。');
  }
  const resolved = path.resolve(BACKUP_DIR, fileName);
  if (!resolved.startsWith(BACKUP_DIR + path.sep)) {
    throw new Error('Invalid backup file path');
  }
  return resolved;
}

function emptyCounts(): DatabaseStats['counts'] {
  return {
    completedSteps: 0,
    experiences: 0,
    skills: 0,
    careerPaths: 0,
    documents: 0,
    applications: 0,
    contacts: 0,
    starStories: 0,
    companyNotebooks: 0,
    mockSessions: 0,
  };
}

function inspectSqliteFileCounts(filePath: string): DatabaseStats['counts'] {
  const counts = emptyCounts();
  let roDb: Database.Database | null = null;
  try {
    roDb = new Database(filePath, { readonly: true });
    const tables = roDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const existing = new Set(tables.map((t) => t.name));
    const safeCount = (table: string, whereCompleted = false): number => {
      if (!existing.has(table)) return 0;
      const sql = whereCompleted
        ? `SELECT COUNT(*) as c FROM ${table} WHERE completed = 1`
        : `SELECT COUNT(*) as c FROM ${table}`;
      const row = roDb!.prepare(sql).get() as { c: number } | undefined;
      return Number(row?.c ?? 0);
    };
    counts.completedSteps = safeCount('step_progress', true);
    counts.experiences = safeCount('experiences');
    counts.skills = safeCount('skills');
    counts.careerPaths = safeCount('career_paths');
    counts.documents = safeCount('documents');
    counts.applications = safeCount('applications');
    counts.contacts = safeCount('contacts');
    counts.starStories = safeCount('star_stories');
    counts.companyNotebooks = safeCount('company_notebooks');
    counts.mockSessions = safeCount('mock_sessions');
  } catch {
    // fallback to empty counts if unreadable
  } finally {
    if (roDb) {
      try {
        roDb.close();
      } catch {
        // ignore
      }
    }
  }
  return counts;
}

function readBackupManifest(): SqliteBackupEntry[] {
  if (!fs.existsSync(BACKUP_MANIFEST_PATH)) return [];
  try {
    const raw = fs.readFileSync(BACKUP_MANIFEST_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validReasons = new Set<SqliteBackupReason>([
      'manual',
      'auto-pre-restore',
      'auto-pre-import',
      'auto-pre-reset',
      'auto-pre-sample',
    ]);
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .filter(
        (item) =>
          typeof item.id === 'string' &&
          BACKUP_ID_REGEX.test(item.id) &&
          typeof item.fileName === 'string' &&
          BACKUP_FILENAME_REGEX.test(item.fileName)
      )
      .map((item) => ({
        id: String(item.id),
        fileName: String(item.fileName),
        label: typeof item.label === 'string' ? item.label.slice(0, 120) : '',
        reason: validReasons.has(item.reason as SqliteBackupReason)
          ? (item.reason as SqliteBackupReason)
          : 'manual',
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        fileSizeBytes: typeof item.fileSizeBytes === 'number' ? item.fileSizeBytes : 0,
        counts:
          item.counts && typeof item.counts === 'object'
            ? { ...emptyCounts(), ...(item.counts as Partial<DatabaseStats['counts']>) }
            : emptyCounts(),
      }));
  } catch {
    return [];
  }
}

function writeBackupManifest(entries: SqliteBackupEntry[]): void {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const tmpPath = path.resolve(BACKUP_DIR, `manifest.${Date.now()}.${crypto.randomBytes(3).toString('hex')}.tmp`);
  if (!tmpPath.startsWith(BACKUP_DIR + path.sep)) {
    throw new Error('Invalid backup manifest temp path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
  fs.renameSync(tmpPath, BACKUP_MANIFEST_PATH);
}

export function listSqliteBackups(): SqliteBackupListData {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const manifest = readBackupManifest();
  const byFileName = new Map<string, SqliteBackupEntry>();
  for (const entry of manifest) {
    byFileName.set(entry.fileName, entry);
  }

  let dirFiles: string[] = [];
  try {
    dirFiles = fs.readdirSync(BACKUP_DIR);
  } catch {
    dirFiles = [];
  }

  const reconciled: SqliteBackupEntry[] = [];
  const seenFiles = new Set<string>();
  let changed = false;

  for (const fileName of dirFiles) {
    if (!BACKUP_FILENAME_REGEX.test(fileName) || fileName.includes('.tmp.')) continue;
    let filePath: string;
    try {
      filePath = resolveBackupFilePath(fileName);
    } catch {
      continue;
    }
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
    } catch {
      continue;
    }

    seenFiles.add(fileName);
    const existing = byFileName.get(fileName);
    if (existing) {
      if (existing.fileSizeBytes !== stat.size) {
        changed = true;
      }
      reconciled.push({ ...existing, fileSizeBytes: stat.size });
    } else {
      const derivedId = fileName.replace(/\.sqlite$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const id = BACKUP_ID_REGEX.test(derivedId)
        ? derivedId
        : `bk_${crypto.randomBytes(6).toString('hex')}`;
      reconciled.push({
        id,
        fileName,
        label: '',
        reason: 'manual',
        createdAt: stat.mtime.toISOString(),
        fileSizeBytes: stat.size,
        counts: inspectSqliteFileCounts(filePath),
      });
      changed = true;
    }
  }

  if (manifest.some((m) => !seenFiles.has(m.fileName))) {
    changed = true;
  }

  reconciled.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (changed) {
    try {
      writeBackupManifest(reconciled);
    } catch {
      // ignore manifest write failure on read
    }
  }

  const totalSizeBytes = reconciled.reduce((sum, item) => sum + item.fileSizeBytes, 0);
  return {
    backupDir: `data/${BACKUP_DIR_NAME}`,
    totalSizeBytes,
    backups: reconciled,
  };
}

function hasMeaningfulWorkspaceData(): boolean {
  const stats = getDatabaseStats();
  const totalRows =
    stats.counts.completedSteps +
    stats.counts.experiences +
    stats.counts.skills +
    stats.counts.careerPaths +
    stats.counts.documents +
    stats.counts.applications +
    stats.counts.contacts +
    stats.counts.starStories +
    stats.counts.companyNotebooks +
    stats.counts.mockSessions;
  if (totalRows > 0) return true;
  const kvRow = db.prepare('SELECT COUNT(*) as c FROM workspace_kv').get() as { c: number } | undefined;
  return (kvRow?.c ?? 0) > 0;
}

function formatBackupIdTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(
    date.getMinutes()
  )}${pad(date.getSeconds())}`;
}

export async function createSqliteBackup(options?: {
  label?: string;
  reason?: SqliteBackupReason;
}): Promise<SqliteBackupEntry> {
  const reason: SqliteBackupReason = options?.reason ?? 'manual';
  const label = (options?.label ?? '').trim().slice(0, 120);

  const currentList = listSqliteBackups().backups;
  if (reason === 'manual') {
    const manualCount = currentList.filter((b) => b.reason === 'manual').length;
    if (manualCount >= MAX_MANUAL_BACKUPS) {
      throw new Error(
        `手動バックアップの上限（${MAX_MANUAL_BACKUPS}件）に達しています。不要な履歴を削除してから作成してください。`
      );
    }
  }

  const now = new Date();
  const id = `bk_${formatBackupIdTimestamp(now)}_${crypto.randomBytes(4).toString('hex')}`;
  const fileName = `${id}.sqlite`;
  const targetPath = resolveBackupFilePath(fileName);
  const tmpPath = path.resolve(BACKUP_DIR, `${id}.tmp.sqlite`);
  if (!tmpPath.startsWith(BACKUP_DIR + path.sep)) {
    throw new Error('Invalid temporary backup path');
  }

  const stats = getDatabaseStats();
  try {
    await db.backup(tmpPath);
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup
    }
    throw err;
  }

  const fileSizeBytes = fs.statSync(targetPath).size;
  const entry: SqliteBackupEntry = {
    id,
    fileName,
    label,
    reason,
    createdAt: now.toISOString(),
    fileSizeBytes,
    counts: stats.counts,
  };

  let nextEntries = [entry, ...currentList];

  if (reason !== 'manual') {
    const autoEntries = nextEntries.filter((b) => b.reason !== 'manual');
    if (autoEntries.length > MAX_AUTO_BACKUPS) {
      const toRemove = new Set(autoEntries.slice(MAX_AUTO_BACKUPS).map((b) => b.id));
      for (const oldEntry of nextEntries) {
        if (!toRemove.has(oldEntry.id)) continue;
        try {
          const oldPath = resolveBackupFilePath(oldEntry.fileName);
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup
        }
      }
      nextEntries = nextEntries.filter((b) => !toRemove.has(b.id));
    }
  }

  writeBackupManifest(nextEntries);
  return entry;
}

const AUTO_BACKUP_DEFAULT_LABELS: Record<Exclude<SqliteBackupReason, 'manual'>, string> = {
  'auto-pre-restore': '復元前の自動退避',
  'auto-pre-import': 'インポート前の自動退避',
  'auto-pre-reset': '初期化前の自動退避',
  'auto-pre-sample': 'サンプル読込前の自動退避',
};

export async function createSafetyBackupIfNeeded(
  reason: Exclude<SqliteBackupReason, 'manual'>
): Promise<SqliteBackupEntry | null> {
  if (!hasMeaningfulWorkspaceData()) return null;
  return createSqliteBackup({
    reason,
    label: AUTO_BACKUP_DEFAULT_LABELS[reason],
  });
}

function findBackupById(id: string): { list: SqliteBackupEntry[]; entry: SqliteBackupEntry } {
  if (!BACKUP_ID_REGEX.test(id)) {
    throw new Error('バックアップIDが不正です。');
  }
  const list = listSqliteBackups().backups;
  const entry = list.find((b) => b.id === id);
  if (!entry) {
    throw new Error('指定されたバックアップが見つかりません。');
  }
  return { list, entry };
}

export function renameSqliteBackup(id: string, label: string): SqliteBackupListData {
  const { list, entry } = findBackupById(id);
  const trimmed = label.trim().slice(0, 120);
  const next = list.map((b) => (b.id === entry.id ? { ...b, label: trimmed } : b));
  writeBackupManifest(next);
  return listSqliteBackups();
}

export async function restoreSqliteBackup(
  id: string
): Promise<{ autoSafetyBackup: SqliteBackupEntry | null }> {
  const { entry } = findBackupById(id);
  const backupPath = resolveBackupFilePath(entry.fileName);
  if (!fs.existsSync(backupPath)) {
    throw new Error('バックアップファイルがサンドボックス内に存在しません。');
  }
  const autoSafetyBackup = await createSafetyBackupIfNeeded('auto-pre-restore');
  validateAndReplaceFromSqliteFile(backupPath);
  return { autoSafetyBackup };
}

export function readSqliteBackupForDownload(id: string): { fileName: string; buffer: Buffer } {
  const { entry } = findBackupById(id);
  const backupPath = resolveBackupFilePath(entry.fileName);
  if (!fs.existsSync(backupPath)) {
    throw new Error('バックアップファイルが見つかりません。');
  }
  return {
    fileName: entry.fileName,
    buffer: fs.readFileSync(backupPath),
  };
}

export function deleteSqliteBackup(id: string): SqliteBackupListData {
  const { list, entry } = findBackupById(id);
  const backupPath = resolveBackupFilePath(entry.fileName);
  if (fs.existsSync(backupPath)) {
    fs.unlinkSync(backupPath);
  }
  const next = list.filter((b) => b.id !== entry.id);
  writeBackupManifest(next);
  return listSqliteBackups();
}

export function createSampleWorkspace(): WorkspaceData {
  const now = new Date().toISOString();
  const base = createEmptyWorkspace();
  return {
    ...base,
    completedSteps: [1, 2, 7],
    experiences: [
      {
        id: 'exp-sample-1',
        title: '法人営業チームリーダー / カスタマーサクセス兼任',
        organization: '株式会社ネクストクラウド',
        period: '2021年4月 - 現在',
        description:
          '中堅・大手企業向けSaaSの導入支援およびアップセル提案を担当。営業・開発・サポート部門間の要件調整をリード。',
        achievements:
          '年間解約率を4.2%から1.8%へ改善。オンボーディング手順を標準化し、導入期間を平均45日から22日へ短縮。',
        createdAt: now,
      },
      {
        id: 'exp-sample-2',
        title: '業務改善プロジェクト推進担当',
        organization: '株式会社ネクストクラウド',
        period: '2023年1月 - 2024年6月',
        description:
          'スプレッドシートとCRMの顧客データ統合プロジェクトを企画・推進し、営業会議のレポーティングを自動化。',
        achievements:
          'チーム全体の週次集計工数を月間60時間削減。経営層向けダッシュボード構築により意思決定速度を向上。',
        createdAt: now,
      },
    ],
    skills: [
      {
        id: 'skill-sample-1',
        name: '部門横断ステークホルダー調整力',
        category: 'リーダーシップ・協働',
        evidence: '営業・開発・サポートの3部門間で顧客要件の優先順位を整理し、導入期間を半減させた実績。',
        futureApplication: 'プロダクトマネージャーやDXコンサルタントとして、ビジネスと技術をつなぐ橋渡し役に直結。',
        phrasing: '複数部門の利害を調整し、顧客課題を再現性ある業務プロセスへ落とし込む推進力',
        createdAt: now,
      },
      {
        id: 'skill-sample-2',
        name: 'データに基づく業務設計・自動化',
        category: '分析・業務改善',
        evidence: 'CRMとスプレッドシートのデータ連携を主導し、月間60時間の集計工数を削減。',
        futureApplication: 'ビジネスオペレーション（BizOps）や事業企画でのKPI設計・オペレーション最適化に活用可能。',
        phrasing: '現場データを構造化してボトルネックを特定し、定量的改善を実現するオペレーション設計力',
        createdAt: now,
      },
    ],
    identity: {
      targetRole: 'プロダクトマーケティングマネージャー / BizOpsリード',
      targetIndustry: 'B2B SaaS・AI活用ビジネス領域',
      coreValues: '顧客視点の課題解決、データに基づく透明な意思決定、再現性ある仕組み化',
      desiredImpact: '現場の定性的な声と定量データをつなぎ、プロダクト成長と顧客成果を同時に最大化する',
      tone: '論理的・プロフェッショナル',
      selectedStatement:
        '顧客接点の現場知とデータによる業務設計力を掛け合わせ、B2B SaaSの継続率向上と事業スケーリングを部門横断で推進するキャリア人材です。導入期間半減・解約率2.4pt改善の実績を基盤に、プロダクトと市場をつなぐ価値創出に貢献します。',
      elevatorPitch:
        'これまでSaaS企業で法人顧客の導入支援と業務改善プロジェクトを牽引し、解約率1.8%達成と導入期間半減を実現してきました。現場の課題をデータで可視化し、開発・営業と連携して仕組み化する強みを活かし、次はプロダクト成長を主導する立場で貢献したいと考えています。',
      valueProps: [
        '顧客の生の課題から再現性ある業務プロセスを設計する力',
        '解約率4.2%→1.8%、月間60時間削減といった定量的インパクトの創出',
        '営業・開発・CSの共通言語をつくりプロジェクトを前進させる調整力',
      ],
      alternatives: [],
    },
    applications: [
      {
        id: 'app-sample-1',
        company: '株式会社アークAIテクノロジーズ',
        role: 'BizOps / 事業推進マネージャー',
        platform: 'LinkedIn',
        status: '一次面接',
        appliedDate: '2026-11-20',
        nextActionDate: '2026-12-08',
        priority: '高',
        url: 'https://example.com/jobs/bizops',
        notes: '一次面接では業務改善プロジェクトの定量成果をSTAR形式で説明予定。',
        updatedAt: now,
      },
      {
        id: 'app-sample-2',
        company: 'ルミナクラウド株式会社',
        role: 'プロダクトマーケティングマネージャー',
        platform: 'Wantedly',
        status: '書類通過',
        appliedDate: '2026-11-25',
        nextActionDate: '2026-12-10',
        priority: '高',
        url: 'https://example.com/jobs/pmm',
        notes: 'カジュアル面談経由で応募。顧客オンボーディング改善の知見が高評価。',
        updatedAt: now,
      },
      {
        id: 'app-sample-3',
        company: 'ソラリスデータ株式会社',
        role: 'カスタマーサクセス企画リード',
        platform: 'リファラル',
        status: '検討中',
        appliedDate: '',
        nextActionDate: '2026-12-06',
        priority: '中',
        url: '',
        notes: '元同僚の佐藤さんから紹介打診あり。情報収集面談を設定予定。',
        updatedAt: now,
      },
    ],
    contacts: [
      {
        id: 'cnt-sample-1',
        name: '佐藤 健太',
        company: 'ソラリスデータ株式会社',
        role: 'プロダクトマネージャー',
        relationship: '前職の同僚',
        channel: 'LinkedIn',
        status: '返信待ち',
        lastContactDate: '2026-12-01',
        notes: 'プロダクト企画チームの実態についてカジュアルに話を聞きたい。',
        outreachDraft: '',
        updatedAt: now,
      },
    ],
    starStories: [
      {
        id: 'star-sample-1',
        question: '複数部門が関わる困難な課題をどのように解決しましたか？',
        situation: 'SaaS導入後のオンボーディングに平均45日を要し、初期解約率が4.2%まで上昇していた。',
        task: '導入リードタイムを半減させ、顧客の早期価値実感を高める標準プロセスを構築する必要があった。',
        action:
          '営業・CS・開発の担当者を集め、顧客つまずきポイントをデータ分析。引き継ぎチェックリストと自動進捗シートを設計し、週次レビューを定着させた。',
        result: '導入期間を45日から22日へ短縮し、年間解約率を1.8%まで改善。全社標準フローとして採用された。',
        polishedAnswer:
          '前職のSaaS導入支援にて、平均45日の導入期間と4.2%の解約率が課題でした。私は営業・CS・開発の3部門を横断する改善プロジェクトを主導し、顧客の離脱ポイントを定量分析した上で、標準引き継ぎチェックリストと進捗管理フローを再設計しました。その結果、導入期間を22日へと半減させ、年間解約率も1.8%まで改善することができました。',
        followUpQuestions: [
          '他部門からの反発や調整の難しさはどう乗り越えましたか？',
          '現在その仕組みをさらに改善するとしたら何に取り組みますか？',
        ],
        tags: '部門横断, 課題解決, 業務改善',
        updatedAt: now,
      },
    ],
  };
}
