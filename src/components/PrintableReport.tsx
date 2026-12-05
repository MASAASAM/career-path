import React from 'react';
import { STEPS } from '../constants/steps.ts';
import { hasStepData, type PdfExportOptions } from '../lib/pdfExport.ts';
import type { StepId, TailoredDocument, WorkspaceData } from '../types.ts';
import { SimpleMarkdown } from './SimpleMarkdown.tsx';

interface PrintableReportProps {
  workspace: WorkspaceData;
  options: PdfExportOptions;
}

function PrintDocBlock({ doc }: { doc: TailoredDocument }) {
  return (
    <div className="space-y-4">
      <div className="print-keep border border-slate-300 rounded p-4 space-y-2">
        <div className="text-base font-bold text-slate-900">
          {doc.company} — {doc.role}
        </div>
        {doc.atsKeywords.length > 0 && (
          <div className="text-xs text-slate-700">
            <span className="font-semibold text-slate-900">重要キーワード：</span>
            {doc.atsKeywords.join(' · ')}
          </div>
        )}
      </div>
      {doc.resumeSummary.trim() && (
        <div className="print-keep border border-slate-200 rounded p-4 space-y-1.5">
          <h4 className="text-xs font-bold text-slate-900">職務要約</h4>
          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed break-words">
            {doc.resumeSummary}
          </p>
        </div>
      )}
      {doc.resumeBullets.trim() && (
        <div className="border border-slate-200 rounded p-4 space-y-1.5">
          <h4 className="text-xs font-bold text-slate-900 print-keep-next">職務経歴・主な実績</h4>
          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed break-words">
            {doc.resumeBullets}
          </p>
        </div>
      )}
      {doc.coverLetter.trim() && (
        <div className="border border-slate-200 rounded p-4 space-y-1.5">
          <h4 className="text-xs font-bold text-slate-900 print-keep-next">カバーレター・志望動機</h4>
          <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed break-words">
            {doc.coverLetter}
          </p>
        </div>
      )}
      {doc.customizationTips.length > 0 && (
        <div className="print-keep border border-slate-200 rounded p-4 space-y-1.5">
          <h4 className="text-xs font-bold text-slate-900">通過率改善アドバイス</h4>
          <ul className="list-disc pl-4 space-y-1 text-xs text-slate-800">
            {doc.customizationTips.map((tip, i) => (
              <li key={i} className="break-words">
                {tip}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function PrintableReport({ workspace, options }: PrintableReportProps) {
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (options.scope === 'document') {
    const doc =
      workspace.documents.find((d) => d.id === options.documentId) ?? workspace.documents[0];
    if (!doc) return null;
    return (
      <div className="hidden print:block text-slate-900 bg-white space-y-5">
        <header className="border-b-2 border-blue-700 pb-3 space-y-1">
          <div className="text-xs text-slate-500">CareerForge AI · 作成日 {dateStamp}</div>
          <h1 className="text-xl font-bold text-slate-900">{doc.company} 応募書類セット</h1>
          <div className="text-xs text-slate-600">{doc.role}</div>
        </header>
        <PrintDocBlock doc={doc} />
      </div>
    );
  }

  let stepIds: StepId[] = [];
  if (options.scope === 'current' && options.activeStep) {
    stepIds = [options.activeStep];
  } else if (options.scope === 'selected' && options.selectedSteps && options.selectedSteps.length > 0) {
    stepIds = [...options.selectedSteps].sort((a, b) => a - b);
  } else {
    stepIds = STEPS.map((s) => s.id);
    if (options.skipEmptySteps ?? true) {
      const populated = stepIds.filter((id) => hasStepData(workspace, id));
      if (populated.length > 0) stepIds = populated;
    }
  }

  const includeTranscripts = options.includeTranscripts ?? true;

  return (
    <div className="hidden print:block text-slate-900 bg-white space-y-6">
      <header className="print-keep border border-slate-300 rounded p-4 bg-slate-50 space-y-1.5">
        <h1 className="text-xl font-bold text-slate-900">CareerForge AI — キャリア設計・就職活動レポート</h1>
        <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
          <span>作成日: {dateStamp}</span>
          <span>
            進捗: {workspace.completedSteps.length} / {STEPS.length} ステップ完了
          </span>
          {(workspace.identity.targetRole || workspace.identity.targetIndustry) && (
            <span>
              ターゲット:{' '}
              {[workspace.identity.targetRole, workspace.identity.targetIndustry]
                .filter(Boolean)
                .join(' / ')}
            </span>
          )}
        </div>
      </header>

      {stepIds.map((stepId) => {
        const def = STEPS.find((s) => s.id === stepId);
        if (!def) return null;
        const done = workspace.completedSteps.includes(stepId);

        return (
          <section key={stepId} className="space-y-3 pt-2">
            <div className="print-keep-next border-t-2 border-blue-700 pt-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-semibold text-blue-700">{def.phaseTitle}</span>
                <span>{done ? '完了済み' : '進行中'}</span>
              </div>
              <h2 className="text-base font-bold text-slate-900 mt-0.5">
                {String(def.id).padStart(2, '0')}. {def.title}
              </h2>
              <p className="text-xs text-slate-600">{def.objective}</p>
            </div>

            {stepId === 1 && (
              <div className="space-y-3">
                {workspace.experiences.map((exp) => (
                  <div key={exp.id} className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">{exp.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {[exp.organization, exp.period].filter(Boolean).join(' · ')}
                    </div>
                    {exp.description && (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">{exp.description}</p>
                    )}
                    {exp.achievements && (
                      <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                        <span className="font-semibold">成果：</span>
                        {exp.achievements}
                      </p>
                    )}
                  </div>
                ))}
                {workspace.skills.map((sk) => (
                  <div key={sk.id} className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">
                      {sk.name} <span className="font-normal text-slate-500">· {sk.category}</span>
                    </div>
                    {sk.evidence && <p className="text-xs text-slate-700 break-words">根拠：{sk.evidence}</p>}
                    {sk.futureApplication && (
                      <p className="text-xs text-slate-700 break-words">応用：{sk.futureApplication}</p>
                    )}
                    {sk.phrasing && <p className="text-xs text-slate-800 break-words">表現：{sk.phrasing}</p>}
                  </div>
                ))}
              </div>
            )}

            {stepId === 2 && (
              <div className="space-y-3">
                {workspace.identity.selectedStatement && (
                  <div className="print-keep border border-slate-200 rounded p-3 space-y-1.5">
                    <div className="text-xs font-bold text-slate-900">キャリアアイデンティティステートメント</div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                      {workspace.identity.selectedStatement}
                    </p>
                    {workspace.identity.elevatorPitch && (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">
                        <span className="font-semibold">30秒ピッチ：</span>
                        {workspace.identity.elevatorPitch}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {stepId === 3 && (
              <div className="space-y-3">
                {workspace.careerPaths.map((cp) => (
                  <div key={cp.id} className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">
                      {cp.bookmarked ? '★ ' : ''}
                      {cp.title}（{cp.industry}）
                    </div>
                    <p className="text-xs text-slate-700 break-words">{cp.fitReason}</p>
                    {cp.transitionPlan && (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">
                        <span className="font-semibold">90日移行プラン：</span>
                        {cp.transitionPlan}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {stepId === 4 && (
              <div className="space-y-3">
                {workspace.jobPlan.strategySummary && (
                  <div className="print-keep border border-slate-200 rounded p-3 text-xs text-slate-800 whitespace-pre-wrap break-words">
                    {workspace.jobPlan.strategySummary}
                  </div>
                )}
                {workspace.jobPlan.tasks.length > 0 && (
                  <table className="w-full border-collapse text-xs table-fixed">
                    <thead>
                      <tr className="bg-slate-50 border border-slate-300">
                        <th className="p-2 text-left w-[10%] border border-slate-300">状態</th>
                        <th className="p-2 text-left w-[14%] border border-slate-300">時期</th>
                        <th className="p-2 text-left w-[16%] border border-slate-300">区分</th>
                        <th className="p-2 text-left w-[60%] border border-slate-300">タスク</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.jobPlan.tasks.map((t) => (
                        <tr key={t.id} className="print-keep border border-slate-200 align-top">
                          <td className="p-2 border border-slate-200 font-mono">{t.completed ? '[済]' : '[未]'}</td>
                          <td className="p-2 border border-slate-200 font-mono">{t.week}</td>
                          <td className="p-2 border border-slate-200 break-words">{t.category}</td>
                          <td className="p-2 border border-slate-200 break-words">
                            <div className="font-medium text-slate-900">{t.title}</div>
                            {t.detail && <div className="text-slate-600 mt-0.5">{t.detail}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {stepId === 5 && (
              <div className="space-y-4">
                {workspace.documents.map((doc) => (
                  <PrintDocBlock key={doc.id} doc={doc} />
                ))}
              </div>
            )}

            {stepId === 6 && (
              <div className="space-y-3">
                {Object.values(workspace.onlinePresence).map((p) => (
                  <div key={p.platform} className="print-keep border border-slate-200 rounded p-3 space-y-1.5">
                    <div className="text-xs font-bold text-slate-900">{p.platform}</div>
                    {p.headline && <p className="text-xs text-slate-800 break-words">見出し：{p.headline}</p>}
                    {p.bio && (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">{p.bio}</p>
                    )}
                    {p.featuredProjects && (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">
                        実績：{p.featuredProjects}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {stepId === 7 && workspace.applications.length > 0 && (
              <table className="w-full border-collapse text-xs table-fixed">
                <thead>
                  <tr className="bg-slate-50 border border-slate-300">
                    <th className="p-2 text-left w-[28%] border border-slate-300">企業名 / ポジション</th>
                    <th className="p-2 text-left w-[20%] border border-slate-300">ステータス / 経路</th>
                    <th className="p-2 text-left w-[18%] border border-slate-300">応募日 / 次回</th>
                    <th className="p-2 text-left w-[34%] border border-slate-300">メモ・URL</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace.applications.map((a) => (
                    <tr key={a.id} className="print-keep border border-slate-200 align-top">
                      <td className="p-2 border border-slate-200 break-words">
                        <div className="font-semibold text-slate-900">{a.company}</div>
                        <div className="text-slate-600">{a.role}</div>
                      </td>
                      <td className="p-2 border border-slate-200 break-words">
                        <div>
                          {a.status}（優先:{a.priority}）
                        </div>
                        <div className="text-slate-600">{a.platform}</div>
                      </td>
                      <td className="p-2 border border-slate-200 font-mono text-[11px] break-words">
                        <div>応募: {a.appliedDate || '-'}</div>
                        <div>次回: {a.nextActionDate || '-'}</div>
                      </td>
                      <td className="p-2 border border-slate-200 break-all">
                        {a.notes && <div className="text-slate-700">{a.notes}</div>}
                        {a.url && <div className="text-[11px] text-slate-500 mt-0.5">{a.url}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {stepId === 8 && (
              <div className="space-y-3">
                {workspace.contacts.map((c) => (
                  <div key={c.id} className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">
                      {c.name} {c.company ? `（${c.company}）` : ''}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {[c.role, c.relationship, c.channel, c.status].filter(Boolean).join(' · ')}
                    </div>
                    {c.notes && <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">{c.notes}</p>}
                    {c.outreachDraft && (
                      <p className="text-xs text-slate-800 whitespace-pre-wrap break-words pt-1 border-t border-slate-100">
                        {c.outreachDraft}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {stepId === 9 && (
              <div className="space-y-3">
                {workspace.strategicApproach.strategyOverview && (
                  <div className="print-keep border border-slate-200 rounded p-3 text-xs text-slate-800 whitespace-pre-wrap break-words">
                    {workspace.strategicApproach.strategyOverview}
                  </div>
                )}
                {workspace.strategicApproach.channels.map((ch, idx) => (
                  <div key={idx} className="print-keep border border-slate-200 rounded p-3 text-xs space-y-1">
                    <div className="font-bold text-slate-900">
                      {ch.name}（{ch.frequency}）
                    </div>
                    <p className="text-slate-700 break-words">{ch.tactics}</p>
                  </div>
                ))}
              </div>
            )}

            {stepId === 10 && (
              <div className="space-y-3">
                {workspace.interviewPrep.pitch1Min && (
                  <div className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">1分自己紹介スクリプト</div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                      {workspace.interviewPrep.pitch1Min}
                    </p>
                  </div>
                )}
                {workspace.interviewPrep.pitch3Min && (
                  <div className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">3分キャリアプレゼン</div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                      {workspace.interviewPrep.pitch3Min}
                    </p>
                  </div>
                )}
                {workspace.interviewPrep.presentationOutline && (
                  <div className="border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900 print-keep-next">5分プレゼン構成案</div>
                    <SimpleMarkdown content={workspace.interviewPrep.presentationOutline} />
                  </div>
                )}
              </div>
            )}

            {stepId === 11 && (
              <div className="space-y-3">
                {workspace.starStories.map((s) => (
                  <div key={s.id} className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">Q. {s.question}</div>
                    {s.polishedAnswer && (
                      <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">{s.polishedAnswer}</p>
                    )}
                  </div>
                ))}
                {workspace.companyNotebooks.map((nb) => (
                  <div key={nb.id} className="border border-slate-200 rounded p-3 space-y-2">
                    <div className="text-xs font-bold text-slate-900 print-keep-next">
                      {nb.company} — {nb.role}
                    </div>
                    <SimpleMarkdown content={nb.researchMarkdown} />
                    {nb.reverseQuestions.length > 0 && (
                      <div className="print-keep pt-1">
                        <div className="text-xs font-bold text-slate-900">逆質問リスト</div>
                        <ul className="list-disc pl-4 text-xs text-slate-800 space-y-0.5 mt-1">
                          {nb.reverseQuestions.map((q, i) => (
                            <li key={i} className="break-words">
                              {q}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {stepId === 12 && (
              <div className="space-y-3">
                {workspace.mockSessions.map((ms) => (
                  <div key={ms.id} className="border border-slate-200 rounded p-3 space-y-2">
                    <div className="text-xs font-bold text-slate-900 print-keep-next">
                      {ms.company} — {ms.role}（{ms.persona}）
                    </div>
                    {ms.feedbackMarkdown && <SimpleMarkdown content={ms.feedbackMarkdown} />}
                    {includeTranscripts && ms.transcript.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                        <div className="font-bold text-slate-900 print-keep-next">対話ログ</div>
                        {ms.transcript.map((t, idx) => (
                          <div key={idx} className="print-keep break-words text-slate-700">
                            <span className="font-semibold text-slate-900">
                              {t.role === 'interviewer' ? '【面接官】' : '【候補者】'}
                            </span>{' '}
                            {t.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {workspace.followUp.thankYouEmail && (
                  <div className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">お礼メール文案</div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                      {workspace.followUp.thankYouEmail}
                    </p>
                  </div>
                )}
                {workspace.followUp.checkInEmail && (
                  <div className="print-keep border border-slate-200 rounded p-3 space-y-1">
                    <div className="text-xs font-bold text-slate-900">状況確認メール文案</div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                      {workspace.followUp.checkInEmail}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
