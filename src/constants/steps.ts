import type { StepDefinition, WorkspaceData } from '../types.ts';

export const PHASE_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: 'フェーズ 1：汎用スキルの発見とキャリア探索',
  2: 'フェーズ 2：求職計画・書類・ブランド構築',
  3: 'フェーズ 3：応募管理と戦略的ネットワーキング',
  4: 'フェーズ 4：面接対策・模擬面接・フォローアップ',
};

export const STEPS: StepDefinition[] = [
  {
    id: 1,
    phase: 1,
    phaseTitle: PHASE_LABELS[1],
    shortTitle: '汎用スキルの特定',
    title: '過去の経験から汎用スキルを特定し、明確に表現する',
    objective:
      'これまでの業務・プロジェクト経験を整理し、AIで将来のキャリア機会へ結びつく汎用性の高いスキル（トランスファラブルスキル）を言語化します。',
  },
  {
    id: 2,
    phase: 1,
    phaseTitle: PHASE_LABELS[1],
    shortTitle: 'キャリアアイデンティティ',
    title: '独自の価値提案を伝えるキャリアアイデンティティステートメント',
    objective:
      '抽出した汎用スキルと強みをもとに、潜在的な雇用主へあなたの独自の価値提案（UVP）を端的に伝えるプロフェッショナルな宣言文を作成します。',
  },
  {
    id: 3,
    phase: 1,
    phaseTitle: PHASE_LABELS[1],
    shortTitle: 'キャリア探索・転換戦略',
    title: 'AIキャリア探索（Career Dreamer）で新たな可能性を発見する',
    objective:
      'スキルと志向性の掛け合わせから、従来の枠にとらわれない新たなキャリアの選択肢と、具体的なキャリア転換ロードマップを探索します。',
  },
  {
    id: 4,
    phase: 2,
    phaseTitle: PHASE_LABELS[2],
    shortTitle: '求職プラン策定',
    title: 'パーソナライズされた包括的求職プランとタイムライン',
    objective:
      '目標時期と週次稼働時間に合わせて、戦略的なステップ・週間タスク・KPIを設計し、実行可能な求職アクションプランを運用します。',
  },
  {
    id: 5,
    phase: 2,
    phaseTitle: PHASE_LABELS[2],
    shortTitle: '履歴書・カバーレター',
    title: '特定の求人機会に合わせた履歴書・カバーレターのカスタマイズ',
    objective:
      '応募先企業の求人票を解析し、キーワードと成果実績を最適化した職務要約・実績箇条書き・カバーレターを求人別に生成・管理します。',
  },
  {
    id: 6,
    phase: 2,
    phaseTitle: PHASE_LABELS[2],
    shortTitle: 'オンラインプレゼンス',
    title: '個人ブランドをアピールするオンラインプレゼンス構築・管理',
    objective:
      'LinkedIn・Wantedly・ポートフォリオ等のプロフィール文、注目実績、発信カレンダーを設計し、採用担当者から選ばれるオンライン基盤を整えます。',
  },
  {
    id: 7,
    phase: 3,
    phaseTitle: PHASE_LABELS[3],
    shortTitle: '応募状況トラッカー',
    title: '応募状況と機会を管理する体系的な追跡システム',
    objective:
      '求人プラットフォーム横断で応募進捗・次回アクションを一元管理します。Googleスプレッドシート互換のCSV出力・TSVワンクリック貼付に対応しています。',
  },
  {
    id: 8,
    phase: 3,
    phaseTitle: PHASE_LABELS[3],
    shortTitle: 'ネットワーキング・連絡文',
    title: '専門的なつながり構築とAIアウトリーチメッセージ作成',
    objective:
      '業界のキーパーソンやリファラル候補との接点を記録し、AIで丁寧かつ返信率の高いアウトリーチ文面と関係維持メッセージを作成します。',
  },
  {
    id: 9,
    phase: 3,
    phaseTitle: PHASE_LABELS[3],
    shortTitle: 'ネットワーク拡大戦略',
    title: '従来のオンライン応募を超える戦略的ネットワーキングアプローチ',
    objective:
      '求人サイト頼みの応募から脱却し、コミュニティ・イベント・情報収集面談（カジュアル面談）を活用した非公開求人・紹介ルートを設計します。',
  },
  {
    id: 10,
    phase: 4,
    phaseTitle: PHASE_LABELS[4],
    shortTitle: '面接準備・プレゼン',
    title: '多様な面接形式への対応と説得力のあるプレゼンテーション',
    objective:
      'オンライン・対面・ケース・課題発表など面接形式別の準備チェックリストを整え、強い第一印象を残す1分/3分ピッチと発表構成を作成します。',
  },
  {
    id: 11,
    phase: 4,
    phaseTitle: PHASE_LABELS[4],
    shortTitle: 'STAR回答・企業調査',
    title: 'STARメソッド回答構成と検索連携・企業調査ノート',
    objective:
      '行動面接の回答をSTARフレームワークで磨き上げると同時に、Google検索連携（Gemini Notebook型リサーチ）で最新企業動向と逆質問をまとめます。',
  },
  {
    id: 12,
    phase: 4,
    phaseTitle: PHASE_LABELS[4],
    shortTitle: '模擬面接・フォローアップ',
    title: 'Gemini Live模擬面接と好印象を維持するフォローアップ戦略',
    objective:
      'Gemini Liveリアルタイム音声模擬面接またはチャット模擬面接で実践練習し、フィードバック取得から面接後のお礼・関係継続までを完結させます。',
  },
];

export function createEmptyWorkspace(): WorkspaceData {
  return {
    completedSteps: [],
    experiences: [],
    skills: [],
    identity: {
      targetRole: '',
      targetIndustry: '',
      coreValues: '',
      desiredImpact: '',
      tone: '論理的・プロフェッショナル',
      selectedStatement: '',
      elevatorPitch: '',
      valueProps: [],
      alternatives: [],
    },
    careerExplorerPrefs: {
      interests: '',
      workStyle: '',
      priorities: '',
    },
    careerPaths: [],
    jobPlan: {
      timelineWeeks: 8,
      weeklyHours: 10,
      targetStartDate: '',
      currentStatus: '在職中で転職活動を開始',
      strategySummary: '',
      kpis: [],
      tasks: [],
    },
    documents: [],
    onlinePresence: {},
    applications: [],
    contacts: [],
    strategicApproach: {
      targetCompaniesNote: '',
      networkingGoal: '',
      strategyOverview: '',
      channels: [],
      informationalQuestions: [],
      actionItems: [],
    },
    interviewPrep: {
      selectedFormat: 'オンライン個人面接（構造化・行動面接）',
      targetRoleContext: '',
      formatChecklist: [],
      firstImpressionTips: [],
      pitch1Min: '',
      pitch3Min: '',
      presentationOutline: '',
    },
    starStories: [],
    companyNotebooks: [],
    mockSessions: [],
    followUp: {
      company: '',
      role: '',
      interviewerName: '',
      interviewHighlights: '',
      thankYouEmail: '',
      checkInEmail: '',
      reflectionNotes: '',
      followUpChecklist: [
        { id: 'fu-1', item: '面接終了後24時間以内にお礼メールを送付する', done: false },
        { id: 'fu-2', item: '面接中の会話キーワードと手応え・改善点を記録する', done: false },
        { id: 'fu-3', item: '次回選考のスケジュールと想定質問を確認する', done: false },
        { id: 'fu-4', item: '1週間以上連絡がない場合の丁寧な状況確認メールを準備する', done: false },
      ],
    },
    advisorChat: [],
  };
}
