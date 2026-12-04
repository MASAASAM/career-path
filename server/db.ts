import Database from 'better-sqlite3';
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

if (!DB_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database path configuration');
}

fs.mkdirSync(DATA_DIR, { recursive: true });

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
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      evidence TEXT NOT NULL,
      future_application TEXT NOT NULL,
      phrasing TEXT NOT NULL,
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
      created_at TEXT NOT NULL
    );
  `);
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
    db.prepare('SELECT * FROM experiences ORDER BY created_at DESC').all() as Array<Record<string, string>>
  ).map<ExperienceItem>((r) => ({
    id: r.id,
    title: r.title,
    organization: r.organization,
    period: r.period,
    description: r.description,
    achievements: r.achievements,
    createdAt: r.created_at,
  }));

  const skills = (
    db.prepare('SELECT * FROM skills ORDER BY created_at DESC').all() as Array<Record<string, string>>
  ).map<TransferableSkill>((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    evidence: r.evidence,
    futureApplication: r.future_application,
    phrasing: r.phrasing,
    createdAt: r.created_at,
  }));

  const careerPaths = (
    db.prepare('SELECT * FROM career_paths ORDER BY bookmarked DESC, created_at DESC').all() as Array<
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
    createdAt: String(r.created_at),
  }));

  const documents = (
    db.prepare('SELECT * FROM documents ORDER BY created_at DESC').all() as Array<Record<string, string>>
  ).map<TailoredDocument>((r) => ({
    id: r.id,
    company: r.company,
    role: r.role,
    jobDescription: r.job_description,
    resumeSummary: r.resume_summary,
    resumeBullets: r.resume_bullets,
    coverLetter: r.cover_letter,
    atsKeywords: safeJsonParse<string[]>(r.ats_keywords_json, []),
    customizationTips: safeJsonParse<string[]>(r.customization_tips_json, []),
    createdAt: r.created_at,
  }));

  const applications = (
    db.prepare('SELECT * FROM applications ORDER BY updated_at DESC').all() as Array<Record<string, string>>
  ).map<JobApplication>((r) => ({
    id: r.id,
    company: r.company,
    role: r.role,
    platform: r.platform,
    status: r.status as JobApplication['status'],
    appliedDate: r.applied_date,
    nextActionDate: r.next_action_date,
    priority: r.priority as JobApplication['priority'],
    url: r.url,
    notes: r.notes,
    updatedAt: r.updated_at,
  }));

  const contacts = (
    db.prepare('SELECT * FROM contacts ORDER BY updated_at DESC').all() as Array<Record<string, string>>
  ).map<NetworkContact>((r) => ({
    id: r.id,
    name: r.name,
    company: r.company,
    role: r.role,
    relationship: r.relationship,
    channel: r.channel,
    status: r.status,
    lastContactDate: r.last_contact_date,
    notes: r.notes,
    outreachDraft: r.outreach_draft,
    updatedAt: r.updated_at,
  }));

  const starStories = (
    db.prepare('SELECT * FROM star_stories ORDER BY updated_at DESC').all() as Array<Record<string, string>>
  ).map<StarStory>((r) => ({
    id: r.id,
    question: r.question,
    situation: r.situation,
    task: r.task,
    action: r.action,
    result: r.result,
    polishedAnswer: r.polished_answer,
    followUpQuestions: safeJsonParse<string[]>(r.follow_up_questions_json, []),
    tags: r.tags,
    updatedAt: r.updated_at,
  }));

  const companyNotebooks = (
    db.prepare('SELECT * FROM company_notebooks ORDER BY updated_at DESC').all() as Array<
      Record<string, string>
    >
  ).map<CompanyNotebook>((r) => ({
    id: r.id,
    company: r.company,
    role: r.role,
    researchMarkdown: r.research_markdown,
    sources: safeJsonParse(r.sources_json, []),
    reverseQuestions: safeJsonParse<string[]>(r.reverse_questions_json, []),
    userNotes: r.user_notes,
    updatedAt: r.updated_at,
  }));

  const mockSessions = (
    db.prepare('SELECT * FROM mock_sessions ORDER BY created_at DESC').all() as Array<Record<string, string>>
  ).map<MockSession>((r) => ({
    id: r.id,
    company: r.company,
    role: r.role,
    mode: r.mode === 'live-voice' ? 'live-voice' : 'text-chat',
    persona: r.persona,
    transcript: safeJsonParse(r.transcript_json, []),
    feedbackMarkdown: r.feedback_markdown,
    createdAt: r.created_at,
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
  db.prepare(
    `INSERT INTO experiences (id, title, organization, period, description, achievements, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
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
    item.createdAt
  );
}

export function deleteExperience(id: string): void {
  db.prepare('DELETE FROM experiences WHERE id = ?').run(id);
}

export function upsertSkill(item: TransferableSkill): void {
  db.prepare(
    `INSERT INTO skills (id, name, category, evidence, future_application, phrasing, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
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
    item.createdAt
  );
}

export function deleteSkill(id: string): void {
  db.prepare('DELETE FROM skills WHERE id = ?').run(id);
}

export function upsertCareerPath(item: CareerPathItem): void {
  db.prepare(
    `INSERT INTO career_paths (id, title, industry, fit_reason, leveraged_skills_json, skill_gaps_json, transition_plan, bookmarked, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    item.createdAt
  );
}

export function deleteCareerPath(id: string): void {
  db.prepare('DELETE FROM career_paths WHERE id = ?').run(id);
}

export function upsertDocument(item: TailoredDocument): void {
  db.prepare(
    `INSERT INTO documents (id, company, role, job_description, resume_summary, resume_bullets, cover_letter, ats_keywords_json, customization_tips_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    item.createdAt
  );
}

export function deleteDocument(id: string): void {
  db.prepare('DELETE FROM documents WHERE id = ?').run(id);
}

export function upsertApplication(item: JobApplication): void {
  db.prepare(
    `INSERT INTO applications (id, company, role, platform, status, applied_date, next_action_date, priority, url, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    item.updatedAt
  );
}

export function deleteApplication(id: string): void {
  db.prepare('DELETE FROM applications WHERE id = ?').run(id);
}

export function upsertContact(item: NetworkContact): void {
  db.prepare(
    `INSERT INTO contacts (id, name, company, role, relationship, channel, status, last_contact_date, notes, outreach_draft, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    item.updatedAt
  );
}

export function deleteContact(id: string): void {
  db.prepare('DELETE FROM contacts WHERE id = ?').run(id);
}

export function upsertStarStory(item: StarStory): void {
  db.prepare(
    `INSERT INTO star_stories (id, question, situation, task, action, result, polished_answer, follow_up_questions_json, tags, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    item.updatedAt
  );
}

export function deleteStarStory(id: string): void {
  db.prepare('DELETE FROM star_stories WHERE id = ?').run(id);
}

export function upsertCompanyNotebook(item: CompanyNotebook): void {
  db.prepare(
    `INSERT INTO company_notebooks (id, company, role, research_markdown, sources_json, reverse_questions_json, user_notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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
    item.updatedAt
  );
}

export function deleteCompanyNotebook(id: string): void {
  db.prepare('DELETE FROM company_notebooks WHERE id = ?').run(id);
}

export function upsertMockSession(item: MockSession): void {
  db.prepare(
    `INSERT INTO mock_sessions (id, company, role, mode, persona, transcript_json, feedback_markdown, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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

    for (const item of payload.experiences ?? []) upsertExperience(item);
    for (const item of payload.skills ?? []) upsertSkill(item);
    for (const item of payload.careerPaths ?? []) upsertCareerPath(item);
    for (const item of payload.documents ?? []) upsertDocument(item);
    for (const item of payload.applications ?? []) upsertApplication(item);
    for (const item of payload.contacts ?? []) upsertContact(item);
    for (const item of payload.starStories ?? []) upsertStarStory(item);
    for (const item of payload.companyNotebooks ?? []) upsertCompanyNotebook(item);
    for (const item of payload.mockSessions ?? []) upsertMockSession(item);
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
  let testDb: Database.Database | null = null;
  try {
    testDb = new Database(tempPath, { readonly: true });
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
    fs.copyFileSync(tempPath, DB_PATH);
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
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // ignore
    }
  }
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
