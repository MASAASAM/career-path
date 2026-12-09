import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  createSafetyBackupIfNeeded,
  createSampleWorkspace,
  createSqliteBackup,
  deleteApplication,
  deleteCareerPath,
  deleteCompanyNotebook,
  deleteContact,
  deleteDocument,
  deleteExperience,
  deleteMockSession,
  deleteSkill,
  deleteSqliteBackup,
  deleteStarStory,
  exportSqliteBuffer,
  getDatabaseStats,
  getWorkspace,
  importSqliteBuffer,
  listSqliteBackups,
  readSqliteBackupForDownload,
  renameSqliteBackup,
  reorderEntities,
  replaceEntireWorkspace,
  restoreSqliteBackup,
  setKv,
  setStepCompleted,
  upsertApplication,
  upsertCareerPath,
  upsertCompanyNotebook,
  upsertContact,
  upsertDocument,
  upsertExperience,
  upsertMockSession,
  upsertSkill,
  upsertStarStory,
} from './server/db.ts';
import {
  attachLiveInterviewBridge,
  generateCareerCoachReply,
  generateCareerDreamerPaths,
  generateCompanyResearchNotebook,
  generateDiscoverSkills,
  generateFollowUpEmails,
  generateIdentityStatement,
  generateInterviewPrep,
  generateInterviewerPersonas,
  generateJobSearchPlan,
  generateMockFeedback,
  generateMockInterviewTurn,
  generateNetworkingStrategy,
  generateOnlinePresence,
  generateOutreachMessage,
  generateStarPolish,
  generateTailoredDocuments,
  generateTrackerAdvice,
} from './server/gemini.ts';
import { normalizeOfficeExportOptions } from './server/exportShared.ts';
import { generateExcelBuffer } from './server/excelExport.ts';
import { generateWordBuffer } from './server/wordExport.ts';
import { createEmptyWorkspace, STEPS } from './src/constants/steps.ts';
import type { ReorderableEntity, StepId, WorkspaceData } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_KV_KEYS = new Set([
  'identity',
  'careerExplorerPrefs',
  'jobPlan',
  'onlinePresence',
  'strategicApproach',
  'interviewPrep',
  'followUp',
  'advisorChat',
]);

const ALLOWED_REORDER_ENTITIES = new Set<ReorderableEntity>([
  'experiences',
  'skills',
  'careerPaths',
  'documents',
  'applications',
  'contacts',
  'starStories',
  'companyNotebooks',
  'mockSessions',
]);

function asStr(val: unknown, maxLen = 10000): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

function asStrArr(val: unknown, maxItems = 50): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string')
    .slice(0, maxItems)
    .map((s) => s.slice(0, 1000));
}

function safeUrl(val: unknown): string {
  const s = asStr(val, 2000).trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return '予期しないエラーが発生しました。';
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function getAllowedLocalHosts(port: number): Set<string> {
  const hosts = new Set<string>([
    `localhost:${port}`,
    `127.0.0.1:${port}`,
    `[::1]:${port}`,
  ]);
  if (port === 80) {
    hosts.add('localhost');
    hosts.add('127.0.0.1');
    hosts.add('[::1]');
  }
  return hosts;
}

function isLocalOriginHeader(originHeader: string | undefined, expectedPort: number): boolean {
  if (originHeader === undefined) return true;
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (!LOCAL_HOSTNAMES.has(parsed.hostname.toLowerCase())) return false;
    const effectivePort = parsed.port
      ? Number(parsed.port)
      : parsed.protocol === 'https:'
        ? 443
        : 80;
    return effectivePort === expectedPort;
  } catch {
    return false;
  }
}

function isLocalRequest(
  req: http.IncomingMessage,
  expectedPort: number,
  allowedLocalHosts: Set<string>
): boolean {
  if (!isLoopbackAddress(req.socket?.remoteAddress)) return false;

  const hostHeader = req.headers.host?.trim().toLowerCase();
  if (!hostHeader || !allowedLocalHosts.has(hostHeader)) return false;

  if (!isLocalOriginHeader(req.headers.origin, expectedPort)) return false;

  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    const firstIp = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)
      .split(',')[0]
      ?.trim();
    if (!isLoopbackAddress(firstIp)) return false;
  }

  return true;
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isHostedRuntime = Boolean(
    process.env.K_SERVICE || process.env.K_REVISION || process.env.APPLET_ID
  );
  const localOnlyMode = !isHostedRuntime && process.env.ALLOW_REMOTE_ACCESS !== 'true';
  const HOST = localOnlyMode ? '127.0.0.1' : (process.env.HOST || '0.0.0.0');
  const allowedLocalHosts = getAllowedLocalHosts(PORT);

  const app = express();
  const server = http.createServer(app);

  if (localOnlyMode) {
    app.use((req, res, next) => {
      if (!isLocalRequest(req, PORT, allowedLocalHosts)) {
        res.status(403).json({ error: 'ローカル環境からのアクセスのみ許可されています。' });
        return;
      }
      next();
    });
  }

  app.use(express.json({ limit: '15mb' }));

  // WebSocket Server for Step 12 Gemini Live Voice Mock Interview
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    if (localOnlyMode && !isLocalRequest(request, PORT, allowedLocalHosts)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    try {
      const reqUrl = new URL(request.url ?? '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/api/live-interview') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      // ignore malformed upgrade URL
    }
  });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host || 'localhost'}`);
    const workspace = getWorkspace();
    attachLiveInterviewBridge(ws, {
      company: reqUrl.searchParams.get('company')?.slice(0, 120) ?? '',
      role: reqUrl.searchParams.get('role')?.slice(0, 120) ?? '',
      persona: reqUrl.searchParams.get('persona')?.slice(0, 600) ?? '丁寧で構造的な面接官',
      identityStatement: workspace.identity.selectedStatement || '',
    });
  });

  // ---- Workspace & SQLite Routes ----
  app.get('/api/workspace', (_req, res) => {
    try {
      res.json({
        workspace: getWorkspace(),
        stats: getDatabaseStats(),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.put('/api/step/:stepId', (req, res) => {
    const stepId = Number(req.params.stepId);
    if (!Number.isInteger(stepId) || stepId < 1 || stepId > 12) {
      res.status(400).json({ error: 'ステップ番号が不正です。' });
      return;
    }
    setStepCompleted(stepId as StepId, Boolean(req.body?.completed));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.put('/api/kv/:key', (req, res) => {
    const key = req.params.key;
    if (!ALLOWED_KV_KEYS.has(key)) {
      res.status(400).json({ error: '不正な設定キーです。' });
      return;
    }
    if (!req.body || typeof req.body.value !== 'object' || req.body.value === null) {
      res.status(400).json({ error: '保存データが不正です。' });
      return;
    }
    setKv(key, req.body.value);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Experiences
  app.post('/api/experiences', (req, res) => {
    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      title: asStr(req.body?.title, 200),
      organization: asStr(req.body?.organization, 200),
      period: asStr(req.body?.period, 100),
      description: asStr(req.body?.description, 4000),
      achievements: asStr(req.body?.achievements, 4000),
      createdAt: asStr(req.body?.createdAt, 60) || new Date().toISOString(),
    };
    if (!item.title.trim()) {
      res.status(400).json({ error: '職種・役割タイトルを入力してください。' });
      return;
    }
    upsertExperience(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/experiences/:id', (req, res) => {
    deleteExperience(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Skills
  app.post('/api/skills', (req, res) => {
    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      name: asStr(req.body?.name, 200),
      category: asStr(req.body?.category, 100) || '汎用スキル',
      evidence: asStr(req.body?.evidence, 2000),
      futureApplication: asStr(req.body?.futureApplication, 2000),
      phrasing: asStr(req.body?.phrasing, 1000),
      createdAt: asStr(req.body?.createdAt, 60) || new Date().toISOString(),
    };
    if (!item.name.trim()) {
      res.status(400).json({ error: 'スキル名を入力してください。' });
      return;
    }
    upsertSkill(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/skills/:id', (req, res) => {
    deleteSkill(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Career Paths
  app.post('/api/career-paths', (req, res) => {
    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      title: asStr(req.body?.title, 200),
      industry: asStr(req.body?.industry, 200),
      fitReason: asStr(req.body?.fitReason, 2000),
      leveragedSkills: asStrArr(req.body?.leveragedSkills, 20),
      skillGaps: asStrArr(req.body?.skillGaps, 20),
      transitionPlan: asStr(req.body?.transitionPlan, 3000),
      bookmarked: Boolean(req.body?.bookmarked),
      createdAt: asStr(req.body?.createdAt, 60) || new Date().toISOString(),
    };
    if (!item.title.trim()) {
      res.status(400).json({ error: 'キャリアタイトルを入力してください。' });
      return;
    }
    upsertCareerPath(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/career-paths/:id', (req, res) => {
    deleteCareerPath(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Tailored Documents
  app.post('/api/documents', (req, res) => {
    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      company: asStr(req.body?.company, 200),
      role: asStr(req.body?.role, 200),
      jobDescription: asStr(req.body?.jobDescription, 12000),
      resumeSummary: asStr(req.body?.resumeSummary, 4000),
      resumeBullets: asStr(req.body?.resumeBullets, 8000),
      coverLetter: asStr(req.body?.coverLetter, 8000),
      atsKeywords: asStrArr(req.body?.atsKeywords, 30),
      customizationTips: asStrArr(req.body?.customizationTips, 20),
      createdAt: asStr(req.body?.createdAt, 60) || new Date().toISOString(),
    };
    upsertDocument(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/documents/:id', (req, res) => {
    deleteDocument(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Applications
  app.post('/api/applications', (req, res) => {
    const allowedStatuses = new Set(['検討中', '応募済', '書類通過', '一次面接', '最終面接', '内定', '見送り']);
    const allowedPriorities = new Set(['高', '中', '低']);
    const rawStatus = asStr(req.body?.status, 40);
    const rawPriority = asStr(req.body?.priority, 10);

    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      company: asStr(req.body?.company, 200),
      role: asStr(req.body?.role, 200),
      platform: asStr(req.body?.platform, 100) || '直接応募',
      status: (allowedStatuses.has(rawStatus) ? rawStatus : '検討中') as WorkspaceData['applications'][number]['status'],
      appliedDate: asStr(req.body?.appliedDate, 40),
      nextActionDate: asStr(req.body?.nextActionDate, 40),
      priority: (allowedPriorities.has(rawPriority) ? rawPriority : '中') as WorkspaceData['applications'][number]['priority'],
      url: safeUrl(req.body?.url),
      notes: asStr(req.body?.notes, 4000),
      updatedAt: new Date().toISOString(),
    };
    if (!item.company.trim()) {
      res.status(400).json({ error: '企業名を入力してください。' });
      return;
    }
    upsertApplication(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.post('/api/applications/bulk', (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const allowedStatuses = new Set(['検討中', '応募済', '書類通過', '一次面接', '最終面接', '内定', '見送り']);
    const allowedPriorities = new Set(['高', '中', '低']);
    let imported = 0;
    for (const r of rows.slice(0, 500)) {
      const company = asStr(r?.company, 200).trim();
      if (!company) continue;
      const rawStatus = asStr(r?.status, 40);
      const rawPriority = asStr(r?.priority, 10);
      upsertApplication({
        id: crypto.randomUUID(),
        company,
        role: asStr(r?.role, 200) || '未設定',
        platform: asStr(r?.platform, 100) || 'CSVインポート',
        status: (allowedStatuses.has(rawStatus) ? rawStatus : '検討中') as WorkspaceData['applications'][number]['status'],
        appliedDate: asStr(r?.appliedDate, 40),
        nextActionDate: asStr(r?.nextActionDate, 40),
        priority: (allowedPriorities.has(rawPriority) ? rawPriority : '中') as WorkspaceData['applications'][number]['priority'],
        url: safeUrl(r?.url),
        notes: asStr(r?.notes, 4000),
        updatedAt: new Date().toISOString(),
      });
      imported++;
    }
    res.json({ imported, workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/applications/:id', (req, res) => {
    deleteApplication(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Contacts
  app.post('/api/contacts', (req, res) => {
    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      name: asStr(req.body?.name, 200),
      company: asStr(req.body?.company, 200),
      role: asStr(req.body?.role, 200),
      relationship: asStr(req.body?.relationship, 100) || '新規接点',
      channel: asStr(req.body?.channel, 100) || 'LinkedIn',
      status: asStr(req.body?.status, 100) || 'アプローチ前',
      lastContactDate: asStr(req.body?.lastContactDate, 40),
      notes: asStr(req.body?.notes, 4000),
      outreachDraft: asStr(req.body?.outreachDraft, 6000),
      updatedAt: new Date().toISOString(),
    };
    if (!item.name.trim()) {
      res.status(400).json({ error: '氏名を入力してください。' });
      return;
    }
    upsertContact(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/contacts/:id', (req, res) => {
    deleteContact(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // STAR Stories
  app.post('/api/star-stories', (req, res) => {
    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      question: asStr(req.body?.question, 500),
      situation: asStr(req.body?.situation, 3000),
      task: asStr(req.body?.task, 3000),
      action: asStr(req.body?.action, 4000),
      result: asStr(req.body?.result, 3000),
      polishedAnswer: asStr(req.body?.polishedAnswer, 6000),
      followUpQuestions: asStrArr(req.body?.followUpQuestions, 15),
      tags: asStr(req.body?.tags, 300),
      updatedAt: new Date().toISOString(),
    };
    if (!item.question.trim()) {
      res.status(400).json({ error: '面接質問を入力してください。' });
      return;
    }
    upsertStarStory(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/star-stories/:id', (req, res) => {
    deleteStarStory(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Company Notebooks
  app.post('/api/company-notebooks', (req, res) => {
    const sources = Array.isArray(req.body?.sources)
      ? req.body.sources
          .filter((s: unknown): s is { title: string; uri: string } => typeof s === 'object' && s !== null)
          .map((s: { title: unknown; uri: unknown }) => ({
            title: asStr(s.title, 300),
            uri: safeUrl(s.uri),
          }))
          .filter((s: { uri: string }) => Boolean(s.uri))
      : [];

    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      company: asStr(req.body?.company, 200),
      role: asStr(req.body?.role, 200),
      researchMarkdown: asStr(req.body?.researchMarkdown, 20000),
      sources,
      reverseQuestions: asStrArr(req.body?.reverseQuestions, 20),
      userNotes: asStr(req.body?.userNotes, 6000),
      updatedAt: new Date().toISOString(),
    };
    if (!item.company.trim()) {
      res.status(400).json({ error: '企業名を入力してください。' });
      return;
    }
    upsertCompanyNotebook(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/company-notebooks/:id', (req, res) => {
    deleteCompanyNotebook(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Mock Sessions
  app.post('/api/mock-sessions', (req, res) => {
    const transcript = Array.isArray(req.body?.transcript)
      ? req.body.transcript.slice(0, 200).map((t: Record<string, unknown>) => ({
          role: t?.role === 'interviewer' ? ('interviewer' as const) : ('candidate' as const),
          text: asStr(t?.text, 4000),
          timestamp: asStr(t?.timestamp, 60) || new Date().toISOString(),
        }))
      : [];
    const item = {
      id: asStr(req.body?.id, 80) || crypto.randomUUID(),
      company: asStr(req.body?.company, 200) || '志望企業',
      role: asStr(req.body?.role, 200) || '志望ポジション',
      mode: req.body?.mode === 'live-voice' ? ('live-voice' as const) : ('text-chat' as const),
      persona: asStr(req.body?.persona, 120) || '標準面接官',
      transcript,
      feedbackMarkdown: asStr(req.body?.feedbackMarkdown, 15000),
      createdAt: asStr(req.body?.createdAt, 60) || new Date().toISOString(),
    };
    upsertMockSession(item);
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  app.delete('/api/mock-sessions/:id', (req, res) => {
    deleteMockSession(asStr(req.params.id, 80));
    res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
  });

  // Reorder persisted lists
  app.put('/api/reorder/:entity', (req, res) => {
    const entity = req.params.entity as ReorderableEntity;
    if (!ALLOWED_REORDER_ENTITIES.has(entity)) {
      res.status(400).json({ error: '並び替え対象の指定が不正です。' });
      return;
    }
    const rawIds = req.body?.orderedIds;
    if (!Array.isArray(rawIds) || rawIds.length > 2000) {
      res.status(400).json({ error: '並び順データが不正です。' });
      return;
    }
    const orderedIds = rawIds
      .filter((id): id is string => typeof id === 'string')
      .map((id) => id.slice(0, 80))
      .filter(Boolean);
    try {
      reorderEntities(entity, orderedIds);
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // ---- Sandbox SQLite Backup History ----
  app.get('/api/data/backups', (_req, res) => {
    try {
      res.json(listSqliteBackups());
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/data/backups', async (req, res) => {
    try {
      const label = asStr(req.body?.label, 120);
      const backup = await createSqliteBackup({ label, reason: 'manual' });
      res.json({ ...listSqliteBackups(), backup });
    } catch (err) {
      res.status(400).json({ error: formatError(err) });
    }
  });

  app.patch('/api/data/backups/:id', (req, res) => {
    try {
      const id = asStr(req.params.id, 80);
      const label = asStr(req.body?.label, 120);
      res.json(renameSqliteBackup(id, label));
    } catch (err) {
      res.status(400).json({ error: formatError(err) });
    }
  });

  app.post('/api/data/backups/:id/restore', async (req, res) => {
    try {
      const id = asStr(req.params.id, 80);
      const { autoSafetyBackup } = await restoreSqliteBackup(id);
      res.json({
        workspace: getWorkspace(),
        stats: getDatabaseStats(),
        ...listSqliteBackups(),
        autoSafetyBackup,
      });
    } catch (err) {
      res.status(400).json({ error: formatError(err) });
    }
  });

  app.get('/api/data/backups/:id/download', (req, res) => {
    try {
      const id = asStr(req.params.id, 80);
      const { fileName, buffer } = readSqliteBackupForDownload(id);
      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/x-sqlite3');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.send(buffer);
    } catch (err) {
      res.status(404).json({ error: formatError(err) });
    }
  });

  app.delete('/api/data/backups/:id', (req, res) => {
    try {
      const id = asStr(req.params.id, 80);
      res.json(deleteSqliteBackup(id));
    } catch (err) {
      res.status(400).json({ error: formatError(err) });
    }
  });

  // ---- Data Import / Export & Local SQLite Backup ----
  app.get('/api/data/export-json', (_req, res) => {
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      app: 'CareerForge AI',
      data: getWorkspace(),
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="careerforge-backup-${dateStamp}.json"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  app.post('/api/data/import-json', async (req, res) => {
    try {
      const candidate = req.body?.data && typeof req.body.data === 'object' ? req.body.data : req.body;
      if (!candidate || typeof candidate !== 'object') {
        res.status(400).json({ error: '有効なJSONバックアップデータではありません。' });
        return;
      }
      const defaults = createEmptyWorkspace();
      const merged: WorkspaceData = {
        ...defaults,
        ...candidate,
        identity: { ...defaults.identity, ...(candidate.identity ?? {}) },
        careerExplorerPrefs: { ...defaults.careerExplorerPrefs, ...(candidate.careerExplorerPrefs ?? {}) },
        jobPlan: { ...defaults.jobPlan, ...(candidate.jobPlan ?? {}) },
        strategicApproach: { ...defaults.strategicApproach, ...(candidate.strategicApproach ?? {}) },
        interviewPrep: { ...defaults.interviewPrep, ...(candidate.interviewPrep ?? {}) },
        followUp: { ...defaults.followUp, ...(candidate.followUp ?? {}) },
        advisorChat: Array.isArray(candidate.advisorChat) ? candidate.advisorChat : [],
        onlinePresence:
          candidate.onlinePresence && typeof candidate.onlinePresence === 'object' ? candidate.onlinePresence : {},
      };
      await createSafetyBackupIfNeeded('auto-pre-import');
      replaceEntireWorkspace(merged);
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(400).json({ error: formatError(err) });
    }
  });

  app.get('/api/data/export-sqlite', async (_req, res) => {
    try {
      const buffer = await exportSqliteBuffer();
      const dateStamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/x-sqlite3');
      res.setHeader('Content-Disposition', `attachment; filename="career_studio_${dateStamp}.sqlite"`);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/data/import-sqlite', async (req, res) => {
    try {
      const base64 = asStr(req.body?.base64, 15_000_000);
      if (!base64) {
        res.status(400).json({ error: 'SQLiteファイルデータが空です。' });
        return;
      }
      const buffer = Buffer.from(base64, 'base64');
      if (buffer.length > 10 * 1024 * 1024) {
        res.status(400).json({ error: 'ファイルサイズは10MB以下にしてください。' });
        return;
      }
      await createSafetyBackupIfNeeded('auto-pre-import');
      importSqliteBuffer(buffer);
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(400).json({ error: formatError(err) });
    }
  });

  app.post('/api/data/seed-sample', async (_req, res) => {
    try {
      await createSafetyBackupIfNeeded('auto-pre-sample');
      replaceEntireWorkspace(createSampleWorkspace());
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/data/reset', async (_req, res) => {
    try {
      await createSafetyBackupIfNeeded('auto-pre-reset');
      replaceEntireWorkspace(createEmptyWorkspace());
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // ---- MS Word (.docx) & MS Excel (.xlsx) Export ----
  const buildOfficeDisposition = (fileName: string, fallbackAscii: string): string => {
    const encoded = encodeURIComponent(fileName).replace(
      /[!'()*]/g,
      (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
    );
    return `attachment; filename="${fallbackAscii}"; filename*=UTF-8''${encoded}`;
  };

  app.post('/api/export/docx', async (req, res) => {
    try {
      const options = normalizeOfficeExportOptions(req.body);
      const workspace = getWorkspace();
      if (options.scope === 'document' && workspace.documents.length === 0) {
        res.status(400).json({ error: '出力対象の応募書類がありません。ステップ5で作成してください。' });
        return;
      }
      const { buffer, fileName } = await generateWordBuffer(workspace, options);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', buildOfficeDisposition(fileName, 'careerforge_report.docx'));
      res.setHeader('X-Export-Filename', encodeURIComponent(fileName));
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      const msg = formatError(err);
      const status = msg.includes('応募書類がありません') ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/export/xlsx', async (req, res) => {
    try {
      const options = normalizeOfficeExportOptions(req.body);
      const workspace = getWorkspace();
      if (options.scope === 'document' && workspace.documents.length === 0) {
        res.status(400).json({ error: '出力対象の応募書類がありません。ステップ5で作成してください。' });
        return;
      }
      const { buffer, fileName } = await generateExcelBuffer(workspace, options);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', buildOfficeDisposition(fileName, 'careerforge_report.xlsx'));
      res.setHeader('X-Export-Filename', encodeURIComponent(fileName));
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      const msg = formatError(err);
      const status = msg.includes('応募書類がありません') ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  // ---- Gemini AI Endpoints ----
  app.post('/api/ai/discover-skills', async (req, res) => {
    try {
      const workspace = getWorkspace();
      if (workspace.experiences.length === 0) {
        res.status(400).json({ error: '先に過去の経験・実績を1件以上登録してください。' });
        return;
      }
      const result = await generateDiscoverSkills({
        experiences: workspace.experiences,
        focusNote: asStr(req.body?.focusNote, 1000),
      });
      const now = new Date().toISOString();
      for (const s of result.skills) {
        upsertSkill({
          id: crypto.randomUUID(),
          name: s.name,
          category: s.category,
          evidence: s.evidence,
          futureApplication: s.futureApplication,
          phrasing: s.phrasing,
          createdAt: now,
        });
      }
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/identity-statement', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const targetRole = asStr(req.body?.targetRole, 300);
      const targetIndustry = asStr(req.body?.targetIndustry, 300);
      const coreValues = asStr(req.body?.coreValues, 1000);
      const desiredImpact = asStr(req.body?.desiredImpact, 1000);
      const tone = asStr(req.body?.tone, 100) || '論理的・プロフェッショナル';

      const result = await generateIdentityStatement({
        skills: workspace.skills,
        experiences: workspace.experiences,
        targetRole,
        targetIndustry,
        coreValues,
        desiredImpact,
        tone,
      });

      const updated = {
        targetRole,
        targetIndustry,
        coreValues,
        desiredImpact,
        tone,
        selectedStatement: result.recommendedStatement,
        elevatorPitch: result.elevatorPitch,
        valueProps: result.valueProps,
        alternatives: result.alternatives,
      };
      setKv('identity', updated);
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/career-dreamer', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const prefs = {
        interests: asStr(req.body?.interests, 1000),
        workStyle: asStr(req.body?.workStyle, 500),
        priorities: asStr(req.body?.priorities, 1000),
      };
      setKv('careerExplorerPrefs', prefs);

      const result = await generateCareerDreamerPaths({
        skills: workspace.skills,
        identityStatement: workspace.identity.selectedStatement,
        ...prefs,
      });

      const now = new Date().toISOString();
      for (const p of result.paths) {
        upsertCareerPath({
          id: crypto.randomUUID(),
          title: p.title,
          industry: p.industry,
          fitReason: p.fitReason,
          leveragedSkills: p.leveragedSkills,
          skillGaps: p.skillGaps,
          transitionPlan: p.transitionPlan,
          bookmarked: false,
          createdAt: now,
        });
      }
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/job-plan', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const timelineWeeks = Math.min(24, Math.max(2, Number(req.body?.timelineWeeks) || 8));
      const weeklyHours = Math.min(60, Math.max(2, Number(req.body?.weeklyHours) || 10));
      const targetStartDate = asStr(req.body?.targetStartDate, 60);
      const currentStatus = asStr(req.body?.currentStatus, 300);

      const targetRoles = [
        ...workspace.careerPaths.filter((p) => p.bookmarked).map((p) => p.title),
        ...(workspace.identity.targetRole ? [workspace.identity.targetRole] : []),
      ];

      const result = await generateJobSearchPlan({
        identityStatement: workspace.identity.selectedStatement,
        targetRoles,
        timelineWeeks,
        weeklyHours,
        targetStartDate,
        currentStatus,
      });

      setKv('jobPlan', {
        timelineWeeks,
        weeklyHours,
        targetStartDate,
        currentStatus,
        strategySummary: result.strategySummary,
        kpis: result.kpis,
        tasks: result.tasks.map((t) => ({
          id: crypto.randomUUID(),
          ...t,
          completed: false,
        })),
      });

      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/tailor-documents', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const company = asStr(req.body?.company, 200);
      const role = asStr(req.body?.role, 200);
      const jobDescription = asStr(req.body?.jobDescription, 12000);
      if (!company.trim() || !jobDescription.trim()) {
        res.status(400).json({ error: '企業名と求人票（募集要項）を入力してください。' });
        return;
      }

      const result = await generateTailoredDocuments({
        company,
        role: role || '募集ポジション',
        jobDescription,
        identityStatement: workspace.identity.selectedStatement,
        experiences: workspace.experiences,
        skills: workspace.skills,
      });

      const doc = {
        id: crypto.randomUUID(),
        company,
        role: role || '募集ポジション',
        jobDescription,
        resumeSummary: result.resumeSummary,
        resumeBullets: result.resumeBullets,
        coverLetter: result.coverLetter,
        atsKeywords: result.atsKeywords,
        customizationTips: result.customizationTips,
        createdAt: new Date().toISOString(),
      };
      upsertDocument(doc);
      res.json({ document: doc, workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/online-presence', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const platform = asStr(req.body?.platform, 100) || 'LinkedIn';
      const goalNote = asStr(req.body?.goalNote, 1000);

      const result = await generateOnlinePresence({
        platform,
        identityStatement: workspace.identity.selectedStatement,
        skills: workspace.skills,
        experiences: workspace.experiences,
        goalNote,
      });

      const nextPresence = {
        ...workspace.onlinePresence,
        [platform]: {
          platform,
          headline: result.headline,
          bio: result.bio,
          featuredProjects: result.featuredProjects,
          contentCalendar: result.contentCalendar,
          auditChecklist: result.auditItems.map((item) => ({ item, done: false })),
          updatedAt: new Date().toISOString(),
        },
      };
      setKv('onlinePresence', nextPresence);
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/tracker-advice', async (_req, res) => {
    try {
      const workspace = getWorkspace();
      if (workspace.applications.length === 0) {
        res.status(400).json({ error: '応募データがまだありません。1件以上追加してから分析してください。' });
        return;
      }
      const result = await generateTrackerAdvice({ applications: workspace.applications });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/outreach-message', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const result = await generateOutreachMessage({
        contactName: asStr(req.body?.contactName, 200),
        company: asStr(req.body?.company, 200),
        role: asStr(req.body?.role, 200),
        relationship: asStr(req.body?.relationship, 200),
        channel: asStr(req.body?.channel, 100),
        purpose: asStr(req.body?.purpose, 200),
        notes: asStr(req.body?.notes, 2000),
        identityStatement: workspace.identity.selectedStatement,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/networking-strategy', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const targetCompaniesNote = asStr(req.body?.targetCompaniesNote, 2000);
      const networkingGoal = asStr(req.body?.networkingGoal, 500);
      const targetRoles = [
        ...workspace.careerPaths.filter((p) => p.bookmarked).map((p) => p.title),
        ...(workspace.identity.targetRole ? [workspace.identity.targetRole] : []),
      ];

      const result = await generateNetworkingStrategy({
        identityStatement: workspace.identity.selectedStatement,
        targetRoles,
        targetCompaniesNote,
        networkingGoal,
      });

      setKv('strategicApproach', {
        targetCompaniesNote,
        networkingGoal,
        strategyOverview: result.strategyOverview,
        channels: result.channels,
        informationalQuestions: result.informationalQuestions,
        actionItems: result.actionItems.map((text) => ({
          id: crypto.randomUUID(),
          text,
          done: false,
        })),
      });

      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/interview-prep', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const selectedFormat = asStr(req.body?.selectedFormat, 200);
      const targetRoleContext = asStr(req.body?.targetRoleContext, 500);

      const result = await generateInterviewPrep({
        selectedFormat,
        targetRoleContext,
        identityStatement: workspace.identity.selectedStatement,
        experiences: workspace.experiences,
        skills: workspace.skills,
      });

      setKv('interviewPrep', {
        selectedFormat,
        targetRoleContext,
        formatChecklist: result.formatChecklist.map((item) => ({
          id: crypto.randomUUID(),
          item,
          done: false,
        })),
        firstImpressionTips: result.firstImpressionTips,
        pitch1Min: result.pitch1Min,
        pitch3Min: result.pitch3Min,
        presentationOutline: result.presentationOutline,
      });

      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/star-polish', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const question = asStr(req.body?.question, 500);
      if (!question.trim()) {
        res.status(400).json({ error: '面接質問を入力してください。' });
        return;
      }
      const result = await generateStarPolish({
        question,
        situation: asStr(req.body?.situation, 3000),
        task: asStr(req.body?.task, 3000),
        action: asStr(req.body?.action, 4000),
        result: asStr(req.body?.result, 3000),
        targetRole: workspace.identity.targetRole,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/company-research', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const company = asStr(req.body?.company, 200);
      const role = asStr(req.body?.role, 200);
      const userNotes = asStr(req.body?.userNotes, 4000);
      if (!company.trim()) {
        res.status(400).json({ error: '調査する企業名を入力してください。' });
        return;
      }
      const result = await generateCompanyResearchNotebook({
        company,
        role,
        userNotes,
        identityStatement: workspace.identity.selectedStatement,
      });

      const notebook = {
        id: crypto.randomUUID(),
        company,
        role: role || '募集ポジション',
        researchMarkdown: result.researchMarkdown,
        sources: result.sources,
        reverseQuestions: result.reverseQuestions,
        userNotes,
        updatedAt: new Date().toISOString(),
      };
      upsertCompanyNotebook(notebook);
      res.json({ notebook, workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/mock-chat', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const history = Array.isArray(req.body?.history) ? req.body.history : [];
      const starSummary = workspace.starStories
        .slice(0, 3)
        .map((s) => `${s.question}: ${s.result}`)
        .join(' / ');

      const result = await generateMockInterviewTurn({
        company: asStr(req.body?.company, 200),
        role: asStr(req.body?.role, 200),
        persona: asStr(req.body?.persona, 600),
        identityStatement: workspace.identity.selectedStatement,
        starSummary,
        history,
        userMessage: asStr(req.body?.userMessage, 4000) || undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/interviewer-personas', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const clip = (text: string, max = 220) => (text.length > max ? `${text.slice(0, max)}…` : text);
      const parts: string[] = [];

      if (workspace.experiences.length > 0) {
        parts.push(
          '過去の経験:\n' +
            workspace.experiences
              .slice(0, 5)
              .map(
                (e) =>
                  `- ${e.title} (${e.organization || '組織未設定'}): ${clip(e.description, 120)} / 成果: ${clip(
                    e.achievements,
                    140
                  )}`
              )
              .join('\n')
        );
      }
      if (workspace.skills.length > 0) {
        parts.push(
          '汎用スキル: ' +
            workspace.skills
              .slice(0, 8)
              .map((s) => `${s.name}(${s.category})`)
              .join('、')
        );
      }
      if (workspace.identity.targetRole || workspace.identity.targetIndustry || workspace.identity.selectedStatement) {
        parts.push(
          `希望職種: ${workspace.identity.targetRole || '未設定'} / 希望業界: ${
            workspace.identity.targetIndustry || '未設定'
          }\nキャリアアイデンティティ: ${clip(workspace.identity.selectedStatement, 260)}`
        );
      }
      const bookmarked = workspace.careerPaths.filter((p) => p.bookmarked);
      if (bookmarked.length > 0) {
        parts.push('ターゲットキャリア候補: ' + bookmarked.map((p) => `${p.title}(${p.industry})`).join('、'));
      }
      if (workspace.applications.length > 0) {
        parts.push(
          '応募中ポジション: ' +
            workspace.applications
              .slice(0, 5)
              .map((a) => `${a.company} ${a.role}`)
              .join('、')
        );
      }
      if (workspace.starStories.length > 0) {
        parts.push(
          '主なSTARエピソードテーマ: ' +
            workspace.starStories
              .slice(0, 4)
              .map((s) => s.tags || s.question)
              .join('、')
        );
      }

      const result = await generateInterviewerPersonas({
        company: asStr(req.body?.company, 200),
        role: asStr(req.body?.role, 200) || workspace.identity.targetRole,
        careerSummary: parts.join('\n\n') || 'まだ詳細な経歴が入力されていません（汎用的なビジネス職を想定してください）。',
      });

      res.json({
        personas: result.personas.map((p) => ({
          id: crypto.randomUUID(),
          ...p,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/mock-feedback', async (req, res) => {
    try {
      const transcript = Array.isArray(req.body?.transcript) ? req.body.transcript : [];
      if (transcript.length === 0) {
        res.status(400).json({ error: '模擬面接の会話ログがありません。' });
        return;
      }
      const result = await generateMockFeedback({
        company: asStr(req.body?.company, 200),
        role: asStr(req.body?.role, 200),
        persona: asStr(req.body?.persona, 600),
        transcript,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/follow-up', async (req, res) => {
    try {
      const workspace = getWorkspace();
      const company = asStr(req.body?.company, 200);
      const role = asStr(req.body?.role, 200);
      const interviewerName = asStr(req.body?.interviewerName, 200);
      const interviewHighlights = asStr(req.body?.interviewHighlights, 3000);
      if (!company.trim()) {
        res.status(400).json({ error: '企業名を入力してください。' });
        return;
      }

      const result = await generateFollowUpEmails({
        company,
        role,
        interviewerName,
        interviewHighlights,
        identityStatement: workspace.identity.selectedStatement,
      });

      const updated = {
        ...workspace.followUp,
        company,
        role,
        interviewerName,
        interviewHighlights,
        thankYouEmail: result.thankYouEmail,
        checkInEmail: result.checkInEmail,
      };
      setKv('followUp', updated);
      res.json({ workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/ai/career-coach', async (req, res) => {
    try {
      const message = asStr(req.body?.message, 4000).trim();
      if (!message) {
        res.status(400).json({ error: '相談内容を入力してください。' });
        return;
      }

      const rawStep = Number(req.body?.stepId);
      const stepNumber = Number.isInteger(rawStep) && rawStep >= 1 && rawStep <= 12 ? rawStep : 1;
      const includeWorkspaceData = Boolean(req.body?.includeWorkspaceData);
      const stepInfo = STEPS.find((s) => s.id === stepNumber) ?? STEPS[0];
      const workspace = getWorkspace();

      let workspaceContext = '';
      if (includeWorkspaceData) {
        const clip = (text: string, max = 260) =>
          text.length > max ? `${text.slice(0, max)}…` : text;

        const sections: string[] = [
          `完了ステップ: ${workspace.completedSteps.length}/12 (${workspace.completedSteps.join(', ') || 'なし'})`,
        ];

        if (workspace.experiences.length > 0) {
          sections.push(
            `[Step01 過去の経験]\n` +
              workspace.experiences
                .slice(0, 6)
                .map(
                  (e) =>
                    `- ${e.title} (${e.organization || '組織未設定'} / ${e.period || '期間未設定'}): ${clip(
                      e.description,
                      160
                    )} / 成果: ${clip(e.achievements, 180)}`
                )
                .join('\n')
          );
        }

        if (workspace.skills.length > 0) {
          sections.push(
            `[Step01 汎用スキル]\n` +
              workspace.skills
                .slice(0, 10)
                .map((s) => `- ${s.name} (${s.category}): ${clip(s.phrasing || s.evidence, 140)}`)
                .join('\n')
          );
        }

        if (
          workspace.identity.targetRole ||
          workspace.identity.targetIndustry ||
          workspace.identity.selectedStatement
        ) {
          sections.push(
            `[Step02 キャリアアイデンティティ]\n` +
              `希望職種: ${workspace.identity.targetRole || '未設定'} / 希望業界: ${
                workspace.identity.targetIndustry || '未設定'
              }\n` +
              `価値観: ${workspace.identity.coreValues || '未設定'}\n` +
              `ステートメント: ${clip(workspace.identity.selectedStatement, 300)}\n` +
              (workspace.identity.elevatorPitch
                ? `30秒ピッチ: ${clip(workspace.identity.elevatorPitch, 240)}`
                : '')
          );
        }

        if (workspace.careerPaths.length > 0) {
          sections.push(
            `[Step03 キャリア探索候補]\n` +
              workspace.careerPaths
                .slice(0, 6)
                .map(
                  (p) =>
                    `- ${p.bookmarked ? '★' : ''}${p.title} (${p.industry}): 適合理由=${clip(
                      p.fitReason,
                      120
                    )} / ギャップ=${p.skillGaps.join('・')}`
                )
                .join('\n')
          );
        }

        if (workspace.jobPlan.strategySummary || workspace.jobPlan.tasks.length > 0) {
          const doneTasks = workspace.jobPlan.tasks.filter((t) => t.completed).length;
          sections.push(
            `[Step04 求職プラン]\n` +
              `期間: ${workspace.jobPlan.timelineWeeks}週 / 週${workspace.jobPlan.weeklyHours}時間 / 状況: ${workspace.jobPlan.currentStatus}\n` +
              `戦略: ${clip(workspace.jobPlan.strategySummary, 220)}\n` +
              `タスク進捗: ${doneTasks}/${workspace.jobPlan.tasks.length}件完了`
          );
        }

        if (workspace.documents.length > 0) {
          sections.push(
            `[Step05 企業別カスタマイズ書類]\n` +
              workspace.documents
                .slice(0, 4)
                .map(
                  (d) =>
                    `- ${d.company} (${d.role}): 要約=${clip(d.resumeSummary, 160)} / キーワード=${d.atsKeywords
                      .slice(0, 6)
                      .join(', ')}`
                )
                .join('\n')
          );
        }

        const presenceKeys = Object.keys(workspace.onlinePresence);
        if (presenceKeys.length > 0) {
          sections.push(
            `[Step06 オンラインプレゼンス]\n` +
              presenceKeys
                .slice(0, 4)
                .map((k) => {
                  const p = workspace.onlinePresence[k];
                  return `- ${k}: 見出し=${clip(p.headline, 100)} / 自己紹介=${clip(p.bio, 140)}`;
                })
                .join('\n')
          );
        }

        if (workspace.applications.length > 0) {
          sections.push(
            `[Step07 応募状況トラッカー]\n` +
              workspace.applications
                .slice(0, 10)
                .map(
                  (a) =>
                    `- ${a.company} (${a.role}) [${a.status} / 優先:${a.priority} / 経路:${a.platform} / 次回:${
                      a.nextActionDate || '未定'
                    }] ${clip(a.notes, 100)}`
                )
                .join('\n')
          );
        }

        if (workspace.contacts.length > 0) {
          sections.push(
            `[Step08 ネットワーキング連絡先]\n` +
              workspace.contacts
                .slice(0, 6)
                .map((c) => `- ${c.name} (${c.company} ${c.role} / ${c.relationship} / ${c.status}) ${clip(c.notes, 80)}`)
                .join('\n')
          );
        }

        if (workspace.strategicApproach.strategyOverview) {
          sections.push(
            `[Step09 ネットワーク拡大戦略]\n目標: ${workspace.strategicApproach.networkingGoal} / 方針: ${clip(
              workspace.strategicApproach.strategyOverview,
              200
            )}`
          );
        }

        if (workspace.interviewPrep.pitch1Min || workspace.interviewPrep.pitch3Min) {
          sections.push(
            `[Step10 面接プレゼン]\n形式: ${workspace.interviewPrep.selectedFormat}\n1分ピッチ: ${clip(
              workspace.interviewPrep.pitch1Min,
              180
            )}`
          );
        }

        if (workspace.starStories.length > 0) {
          sections.push(
            `[Step11 STAR回答ライブラリ]\n` +
              workspace.starStories
                .slice(0, 5)
                .map((s) => `- Q: ${s.question} / 回答要約: ${clip(s.polishedAnswer || s.result, 160)}`)
                .join('\n')
          );
        }

        if (workspace.companyNotebooks.length > 0) {
          sections.push(
            `[Step11 企業調査ノート]\n` +
              workspace.companyNotebooks
                .slice(0, 4)
                .map(
                  (n) =>
                    `- ${n.company} (${n.role}): メモ=${clip(n.userNotes, 100)} / 逆質問数=${n.reverseQuestions.length}件`
                )
                .join('\n')
          );
        }

        if (workspace.mockSessions.length > 0) {
          sections.push(
            `[Step12 模擬面接履歴]\n` +
              workspace.mockSessions
                .slice(0, 3)
                .map((m) => `- ${m.company} (${m.role} / ${m.mode}): 講評抜粋=${clip(m.feedbackMarkdown, 180)}`)
                .join('\n')
          );
        }

        if (workspace.followUp.company || workspace.followUp.reflectionNotes) {
          sections.push(
            `[Step12 フォローアップ]\n企業: ${workspace.followUp.company} (${workspace.followUp.role}) / 振り返り: ${clip(
              workspace.followUp.reflectionNotes || workspace.followUp.interviewHighlights,
              180
            )}`
          );
        }

        workspaceContext = sections.join('\n\n') || 'まだ各ステップにデータが登録されていません。';
      }

      const existingHistory = Array.isArray(workspace.advisorChat) ? workspace.advisorChat : [];

      const result = await generateCareerCoachReply({
        stepNumber,
        stepTitle: stepInfo.title,
        includeWorkspaceData,
        workspaceContext,
        history: existingHistory.map((m) => ({ role: m.role, text: m.text })),
        message,
      });

      const now = new Date().toISOString();
      const nextChat = [
        ...existingHistory.slice(-40),
        {
          id: crypto.randomUUID(),
          role: 'user' as const,
          text: message,
          stepId: stepNumber as StepId,
          timestamp: now,
        },
        {
          id: crypto.randomUUID(),
          role: 'assistant' as const,
          text: result.reply,
          stepId: stepNumber as StepId,
          timestamp: new Date().toISOString(),
        },
      ];

      setKv('advisorChat', nextChat);
      res.json({ reply: result.reply, workspace: getWorkspace(), stats: getDatabaseStats() });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // ---- Vite Dev Middleware or Static Production Build ----
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, HOST, () => {
    const modeLabel = localOnlyMode ? ' (local-only mode)' : '';
    console.log(`CareerForge AI server listening on http://${HOST}:${PORT}${modeLabel}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
