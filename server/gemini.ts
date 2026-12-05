import { GenerateContentParameters, GenerateContentResponse, GoogleGenAI, LiveServerMessage, Modality, Type } from '@google/genai';
import type { WebSocket } from 'ws';
import type { GroundingSource, MockTurn } from '../src/types.ts';

const TEXT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_TEXT_MODEL = 'gemini-3.1-flash-lite';
const LIVE_MODEL = 'gemini-4-live';

let cachedAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getValidatedApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY が設定されていません。Settings > Secrets パネルでAPIキーを確認してください。'
    );
  }
  return apiKey;
}

function syncClientCacheKey(apiKey: string): void {
  if (cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAi = null;
    cachedLiveAi = null;
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = getValidatedApiKey();
  syncClientCacheKey(apiKey);
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

// Live API (BidiGenerateContent) requires v1beta (@google/genai 3.x defaults to v1 and returns 404).
function getLiveAiClient(): GoogleGenAI {
  const apiKey = getValidatedApiKey();
  syncClientCacheKey(apiKey);
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

function isTransientOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 503 ||
    status === 500 ||
    status === 504 ||
    /\b503\b|UNAVAILABLE|high demand|overloaded|temporarily unavailable|DEADLINE_EXCEEDED/i.test(msg)
  );
}

function formatFriendlyGeminiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (isTransientOverloadError(err)) {
    return new Error(
      'AIモデルが一時的に混雑しています（503）。数秒ほど待ってからもう一度お試しください。'
    );
  }
  if (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return new Error(
      'APIの利用上限（レート制限）に達しました。少し時間をおいてから再度お試しいただくか、Settings > Secrets でAPIキーをご確認ください。'
    );
  }
  if (/\b403\b|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
    return new Error(
      'Gemini APIキーの認証に失敗しました。Settings > Secrets パネルでAPIキーをご確認ください。'
    );
  }
  return err instanceof Error ? err : new Error('AIリクエストの処理中にエラーが発生しました。');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGenerateContent(
  ai: GoogleGenAI,
  params: GenerateContentParameters
): Promise<GenerateContentResponse> {
  const primaryModel = params.model;
  const maxRetries = 2;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastErr = err;
      if (!isTransientOverloadError(err) || attempt === maxRetries) {
        break;
      }
      const backoffMs = 700 * (attempt + 1) + Math.floor(Math.random() * 350);
      await sleep(backoffMs);
    }
  }

  // If primary model is experiencing temporary 503 high demand, try the lightweight active model
  if (isTransientOverloadError(lastErr) && primaryModel === TEXT_MODEL) {
    try {
      return await ai.models.generateContent({
        ...params,
        model: FALLBACK_TEXT_MODEL,
      });
    } catch (fallbackErr) {
      lastErr = fallbackErr;
    }
  }

  throw formatFriendlyGeminiError(lastErr);
}

function parseJsonStrict<T>(rawText: string | undefined): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error('AIから有効な応答が得られませんでした。もう一度お試しください。');
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const cleaned = trimmed.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned) as T;
  }
}

export async function generateDiscoverSkills(payload: {
  experiences: Array<{ title: string; organization: string; period: string; description: string; achievements: string }>;
  focusNote?: string;
}) {
  const ai = getAiClient();
  const prompt = `あなたは経験豊富なキャリアコーチです。以下の過去の業務・プロジェクト経験から、将来のキャリア機会に幅広く応用できる「汎用スキル（トランスファラブルスキル）」を5〜6個特定し、採用担当者に伝わる明確な日本語表現に言語化してください。

【過去の経験】
${JSON.stringify(payload.experiences, null, 2)}

【補足・意識したい方向性】
${payload.focusNote || '特になし（幅広い可能性を重視）'}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        'すべての出力は自然でプロフェッショナルな日本語で作成し、必ず指定されたJSONスキーマに従ってください。具体的根拠と将来の活かし方を明確に結びつけてください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          skills: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING, description: '汎用スキル名（簡潔で専門的な日本語）' },
                category: {
                  type: Type.STRING,
                  description: 'カテゴリ（例: 課題解決・分析 / リーダーシップ・協働 / 企画・推進 / コミュニケーション / 業務設計）',
                },
                evidence: { type: Type.STRING, description: '過去の経験に基づく具体的根拠' },
                futureApplication: { type: Type.STRING, description: '将来のキャリア・異業種や上位職での活かし方' },
                phrasing: { type: Type.STRING, description: '履歴書や面接でそのまま使える洗練されたアピール表現（1文）' },
              },
              required: ['name', 'category', 'evidence', 'futureApplication', 'phrasing'],
            },
          },
        },
        required: ['skills'],
      },
    },
  });

  return parseJsonStrict<{
    skills: Array<{
      name: string;
      category: string;
      evidence: string;
      futureApplication: string;
      phrasing: string;
    }>;
  }>(response.text);
}

export async function generateIdentityStatement(payload: {
  skills: Array<{ name: string; evidence: string; phrasing: string }>;
  experiences: Array<{ title: string; achievements: string }>;
  targetRole: string;
  targetIndustry: string;
  coreValues: string;
  desiredImpact: string;
  tone: string;
}) {
  const ai = getAiClient();
  const prompt = `以下の情報をもとに、潜在的な雇用主に対して独自の価値提案（UVP）を明確に伝える「プロフェッショナルなキャリアアイデンティティステートメント」を3パターン作成し、30秒エレベーターピッチと3つのコア価値提案も出力してください。

【汎用スキル】
${JSON.stringify(payload.skills, null, 2)}

【主な実績】
${JSON.stringify(payload.experiences, null, 2)}

【希望職種・領域】${payload.targetRole || '未定'} / ${payload.targetIndustry || '未定'}
【大切にする価値観】${payload.coreValues || '顧客価値と再現性'}
【生み出したいインパクト】${payload.desiredImpact || '事業成長とチーム成果の最大化'}
【トーン】${payload.tone || '論理的・プロフェッショナル'}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '日本の転職・キャリア市場で通用する自然で説得力のある表現を使い、抽象的な美辞麗句を避けて実績と価値提案を明快に記述してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedStatement: { type: Type.STRING, description: '最もおすすめのキャリアアイデンティティステートメント（120〜180文字）' },
          elevatorPitch: { type: Type.STRING, description: '30秒自己紹介・エレベーターピッチ（180〜250文字）' },
          valueProps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '独自の価値提案3点',
          },
          alternatives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING, description: 'バリエーション名（例: 実績・定量重視 / ビジョン・推進力重視 / 簡潔ヘッドライン型）' },
                statement: { type: Type.STRING },
                useCase: { type: Type.STRING, description: '適した活用シーン（履歴書要約、LinkedIn、面接冒頭など）' },
              },
              required: ['label', 'statement', 'useCase'],
            },
          },
        },
        required: ['recommendedStatement', 'elevatorPitch', 'valueProps', 'alternatives'],
      },
    },
  });

  return parseJsonStrict<{
    recommendedStatement: string;
    elevatorPitch: string;
    valueProps: string[];
    alternatives: Array<{ label: string; statement: string; useCase: string }>;
  }>(response.text);
}

export async function generateCareerDreamerPaths(payload: {
  skills: Array<{ name: string; category: string; futureApplication: string }>;
  identityStatement: string;
  interests: string;
  workStyle: string;
  priorities: string;
}) {
  const ai = getAiClient();
  const prompt = `Career Dreamer（AIキャリア探索ツール）として、以下の汎用スキル・キャリアアイデンティティ・志向性から、王道の発展ルートから意外性のあるキャリア転換（ピボット）ルートまで含め、実現可能で魅力的なキャリアパスを4件提案してください。

【キャリアアイデンティティ】
${payload.identityStatement || '未作成'}

【汎用スキル】
${JSON.stringify(payload.skills, null, 2)}

【興味・関心領域】${payload.interests || '特になし'}
【希望する働き方】${payload.workStyle || '柔軟に検討'}
【重視する条件・優先事項】${payload.priorities || '成長性と裁量'}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '各キャリアパスについて、なぜ現在のスキルが活きるのか、補うべきスキルギャップは何か、そして90日〜6ヶ月で転換するための具体的な戦略を日本語で提示してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          paths: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: '提案職種・キャリアタイトル' },
                industry: { type: Type.STRING, description: '想定業界・領域' },
                fitReason: { type: Type.STRING, description: '現在のスキル・経験との適合理由' },
                leveragedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                skillGaps: { type: Type.ARRAY, items: { type: Type.STRING }, description: '補強すると強いスキルや知識' },
                transitionPlan: { type: Type.STRING, description: 'キャリア転換のための具体的アクション戦略（90日ロードマップ）' },
              },
              required: ['title', 'industry', 'fitReason', 'leveragedSkills', 'skillGaps', 'transitionPlan'],
            },
          },
        },
        required: ['paths'],
      },
    },
  });

  return parseJsonStrict<{
    paths: Array<{
      title: string;
      industry: string;
      fitReason: string;
      leveragedSkills: string[];
      skillGaps: string[];
      transitionPlan: string;
    }>;
  }>(response.text);
}

export async function generateJobSearchPlan(payload: {
  identityStatement: string;
  targetRoles: string[];
  timelineWeeks: number;
  weeklyHours: number;
  targetStartDate: string;
  currentStatus: string;
}) {
  const ai = getAiClient();
  const prompt = `以下の条件に基づき、戦略的なステップとタイムラインを概説した包括的かつパーソナライズされた求職プランを作成してください。

【キャリアアイデンティティ】${payload.identityStatement || '未設定'}
【ターゲット職種】${payload.targetRoles.join(', ') || '検討中'}
【想定活動期間】${payload.timelineWeeks}週間
【週あたり確保できる時間】${payload.weeklyHours}時間
【希望入社・開始時期】${payload.targetStartDate || '未定'}
【現在の状況】${payload.currentStatus}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '無理なく実行可能な週間タスク（8〜12個）と定量的な活動KPIを日本語で作成してください。書類準備、求人選定、ネットワーキング、面接対策をバランスよく組み込んでください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          strategySummary: { type: Type.STRING, description: '全体の求職戦略サマリー（150〜250文字）' },
          kpis: { type: Type.ARRAY, items: { type: Type.STRING }, description: '週次・月次の定量目標（3〜5個）' },
          tasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                week: { type: Type.STRING, description: '実施時期（例: 第1週 / 第2〜3週）' },
                title: { type: Type.STRING, description: 'タスク名' },
                category: { type: Type.STRING, description: 'カテゴリ（自己分析 / 書類 / 応募 / ネットワーキング / 面接）' },
                detail: { type: Type.STRING, description: '具体的な実施内容と完了基準' },
              },
              required: ['week', 'title', 'category', 'detail'],
            },
          },
        },
        required: ['strategySummary', 'kpis', 'tasks'],
      },
    },
  });

  return parseJsonStrict<{
    strategySummary: string;
    kpis: string[];
    tasks: Array<{ week: string; title: string; category: string; detail: string }>;
  }>(response.text);
}

export async function generateTailoredDocuments(payload: {
  company: string;
  role: string;
  jobDescription: string;
  identityStatement: string;
  experiences: Array<{ title: string; organization: string; period: string; description: string; achievements: string }>;
  skills: Array<{ name: string; phrasing: string }>;
}) {
  const ai = getAiClient();
  const prompt = `以下の応募先企業の求人票（募集要項）に合わせて、候補者の強みを最大限に引き出すカスタマイズ済みの「職務要約」「実績箇条書き（職務経歴書用）」「カバーレター（志望動機・自己PR文）」、および採用システム（ATS）・書類選考で重要となるキーワード一覧を作成してください。

【応募先企業】${payload.company}
【応募ポジション】${payload.role}
【求人票・募集要項】
${payload.jobDescription}

【キャリアアイデンティティ】
${payload.identityStatement || '未設定'}

【候補者の経歴・実績】
${JSON.stringify(payload.experiences, null, 2)}

【汎用スキル】
${JSON.stringify(payload.skills, null, 2)}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '誇張や虚偽の実績は作らず、候補者の実体験を求人要件の文脈に合わせて再構成してください。すべて自然な日本語で出力してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          resumeSummary: { type: Type.STRING, description: 'この求人向けに最適化した職務要約（200〜300文字）' },
          resumeBullets: { type: Type.STRING, description: '成果重視の職務経歴書アピール箇条書き（改行区切りで4〜6項目）' },
          coverLetter: { type: Type.STRING, description: '応募先企業向けの丁寧で説得力のあるカバーレター / 志望動機文（400〜600文字）' },
          atsKeywords: { type: Type.ARRAY, items: { type: Type.STRING }, description: '求人票から抽出した重要キーワード（6〜10個）' },
          customizationTips: { type: Type.ARRAY, items: { type: Type.STRING }, description: '書類をさらに磨くための具体アドバイス（3〜4点）' },
        },
        required: ['resumeSummary', 'resumeBullets', 'coverLetter', 'atsKeywords', 'customizationTips'],
      },
    },
  });

  return parseJsonStrict<{
    resumeSummary: string;
    resumeBullets: string;
    coverLetter: string;
    atsKeywords: string[];
    customizationTips: string[];
  }>(response.text);
}

export async function generateOnlinePresence(payload: {
  platform: string;
  identityStatement: string;
  skills: Array<{ name: string; phrasing: string }>;
  experiences: Array<{ title: string; achievements: string }>;
  goalNote?: string;
}) {
  const ai = getAiClient();
  const prompt = `プラットフォーム「${payload.platform}」において、個人ブランドを効果的にアピールし潜在的な雇用主・リクルーターを引き付けるためのプロフィール文案と運用プランを作成してください。

【キャリアアイデンティティ】
${payload.identityStatement || '未設定'}

【汎用スキル】
${JSON.stringify(payload.skills, null, 2)}

【主な実績】
${JSON.stringify(payload.experiences, null, 2)}

【重視したいポイント】
${payload.goalNote || '採用担当者からのスカウト獲得と専門性の可視化'}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '選択されたプラットフォームの文化・検索アルゴリズムに合った実務的な日本語文案を作成してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING, description: '検索性と魅力を両立した見出し・ヘッドライン' },
          bio: { type: Type.STRING, description: '自己紹介（About / プロフィール本文）' },
          featuredProjects: { type: Type.STRING, description: '注目実績・ポートフォリオ掲載案（箇条書き）' },
          contentCalendar: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4週間分の発信テーマ案（4件）',
          },
          auditItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'プロフィールの完成度を高めるチェック項目（5件）',
          },
        },
        required: ['headline', 'bio', 'featuredProjects', 'contentCalendar', 'auditItems'],
      },
    },
  });

  return parseJsonStrict<{
    headline: string;
    bio: string;
    featuredProjects: string;
    contentCalendar: string[];
    auditItems: string[];
  }>(response.text);
}

export async function generateTrackerAdvice(payload: {
  applications: Array<{
    company: string;
    role: string;
    platform: string;
    status: string;
    appliedDate: string;
    nextActionDate: string;
    priority: string;
    notes: string;
  }>;
}) {
  const ai = getAiClient();
  const prompt = `以下の応募状況トラッカーのデータ（Googleスプレッドシート互換管理データ）を分析し、今週優先すべきアクション、ボトルネックの改善提案、応募チャネルの偏りに対するアドバイスを簡潔かつ実践的に提示してください。

【現在の応募パイプライン】
${JSON.stringify(payload.applications, null, 2)}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '簡潔な見出しと箇条書きの日本語マークダウン形式で、すぐ実行できる次の一手を提案してください。',
    },
  });

  return { advice: response.text ?? '' };
}

export async function generateOutreachMessage(payload: {
  contactName: string;
  company: string;
  role: string;
  relationship: string;
  channel: string;
  purpose: string;
  notes: string;
  identityStatement: string;
}) {
  const ai = getAiClient();
  const prompt = `以下の相手に対する、丁寧で返信負担が少なくプロフェッショナルなネットワーキング・アウトリーチメッセージを作成してください。

【相手情報】
氏名: ${payload.contactName || '担当者様'}
企業: ${payload.company}
役職: ${payload.role}
関係性: ${payload.relationship}
連絡チャネル: ${payload.channel}
目的: ${payload.purpose}
メモ・共通点: ${payload.notes || 'なし'}

【自分のキャリアアイデンティティ】
${payload.identityStatement || '未設定'}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '押し付けがましさを避け、相手の時間を尊重する日本のビジネスマナーに沿った自然な文面にしてください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subject: { type: Type.STRING, description: '件名（メール等の場合）' },
          message: { type: Type.STRING, description: 'そのまま送信・調整できる本文' },
          followUpMessage: { type: Type.STRING, description: '1週間後に返信がない場合や面談後の関係維持メッセージ案' },
          tips: { type: Type.ARRAY, items: { type: Type.STRING }, description: '返信率・関係構築を高めるコツ（2〜3点）' },
        },
        required: ['subject', 'message', 'followUpMessage', 'tips'],
      },
    },
  });

  return parseJsonStrict<{
    subject: string;
    message: string;
    followUpMessage: string;
    tips: string[];
  }>(response.text);
}

export async function generateNetworkingStrategy(payload: {
  identityStatement: string;
  targetRoles: string[];
  targetCompaniesNote: string;
  networkingGoal: string;
}) {
  const ai = getAiClient();
  const prompt = `従来の求人サイトからのオンライン応募だけにとどまらず、ネットワーク活動の拡大を通じて非公開求人やリファラル機会を開拓する「戦略的求職アプローチ」を設計してください。

【キャリアアイデンティティ】${payload.identityStatement || '未設定'}
【ターゲット職種】${payload.targetRoles.join(', ') || '検討中'}
【関心企業・業界メモ】${payload.targetCompaniesNote || '成長中のSaaS・テクノロジー企業'}
【ネットワーキング目標】${payload.networkingGoal || '月4件のカジュアル面談・情報収集インタビューを実現'}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '実践的なチャネル別戦略、情報収集面談（カジュアル面談）で聞くべき質問リスト、具体的な週間アクション項目を日本語で生成してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          strategyOverview: { type: Type.STRING, description: 'ネットワーク主導の求職アプローチ全体戦略' },
          channels: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING, description: 'アプローチ経路（例: アルムナイ/元同僚、業界勉強会・コミュニティ、LinkedInダイレクト、カジュアル面談など）' },
                tactics: { type: Type.STRING, description: '具体的な動き方と価値提供のポイント' },
                frequency: { type: Type.STRING, description: '推奨ペース（例: 週2件）' },
              },
              required: ['name', 'tactics', 'frequency'],
            },
          },
          informationalQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '情報収集インタビューで信頼を深める質問集（5〜6個）',
          },
          actionItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '今すぐ着手できるネットワーク拡大アクション（6個）',
          },
        },
        required: ['strategyOverview', 'channels', 'informationalQuestions', 'actionItems'],
      },
    },
  });

  return parseJsonStrict<{
    strategyOverview: string;
    channels: Array<{ name: string; tactics: string; frequency: string }>;
    informationalQuestions: string[];
    actionItems: string[];
  }>(response.text);
}

export async function generateInterviewPrep(payload: {
  selectedFormat: string;
  targetRoleContext: string;
  identityStatement: string;
  experiences: Array<{ title: string; achievements: string }>;
  skills: Array<{ name: string; phrasing: string }>;
}) {
  const ai = getAiClient();
  const prompt = `面接形式「${payload.selectedFormat}」に向けて強い第一印象を与え、説得力のあるプロフェッショナルなプレゼンテーションを行うための準備セットを作成してください。

【想定企業・ポジション】${payload.targetRoleContext || '志望ポジション全般'}
【キャリアアイデンティティ】${payload.identityStatement || '未設定'}
【汎用スキル】${JSON.stringify(payload.skills, null, 2)}
【主な経歴・実績】${JSON.stringify(payload.experiences, null, 2)}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '話し言葉として自然で印象に残る1分ピッチ、3分経歴プレゼン、および5分プレゼン（スライド構成案）と面接形式別の実践チェックリストを作成してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          formatChecklist: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'この面接形式特有の事前準備チェック項目（6個）' },
          firstImpressionTips: { type: Type.ARRAY, items: { type: Type.STRING }, description: '開始3分で強い第一印象を与える実践ポイント（4個）' },
          pitch1Min: { type: Type.STRING, description: '1分自己紹介スクリプト（約280〜330文字）' },
          pitch3Min: { type: Type.STRING, description: '3分キャリアプレゼンスクリプト（過去→現在→未来の構成）' },
          presentationOutline: { type: Type.STRING, description: '課題発表・ポートフォリオ説明に使える5分プレゼン構成案（スライド5枚構成）' },
        },
        required: ['formatChecklist', 'firstImpressionTips', 'pitch1Min', 'pitch3Min', 'presentationOutline'],
      },
    },
  });

  return parseJsonStrict<{
    formatChecklist: string[];
    firstImpressionTips: string[];
    pitch1Min: string;
    pitch3Min: string;
    presentationOutline: string;
  }>(response.text);
}

export async function generateStarPolish(payload: {
  question: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  targetRole?: string;
}) {
  const ai = getAiClient();
  const prompt = `以下の面接質問に対するメモを、STARメソッド（Situation / Task / Action / Result）に沿って構造化・ブラッシュアップしてください。面接官が深掘りしたくなるポイントと想定追加質問も出力してください。

【面接質問】${payload.question}
【ターゲット職種】${payload.targetRole || '全般'}
【S: 状況】${payload.situation}
【T: 課題・役割】${payload.task}
【A: 具体的な行動】${payload.action}
【R: 成果・学び】${payload.result}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '「私（自分）」が主体的に何を決断し実行したかが際立つように構成してください。1分30秒〜2分で話せる自然な日本語にしてください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          situation: { type: Type.STRING, description: '整理されたSituation' },
          task: { type: Type.STRING, description: '整理されたTask' },
          action: { type: Type.STRING, description: '整理されたAction' },
          result: { type: Type.STRING, description: '整理されたResult' },
          polishedAnswer: { type: Type.STRING, description: '面接でそのまま話せる完成版STAR回答' },
          followUpQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '面接官から来やすい深掘り質問（3〜4個）',
          },
        },
        required: ['situation', 'task', 'action', 'result', 'polishedAnswer', 'followUpQuestions'],
      },
    },
  });

  return parseJsonStrict<{
    situation: string;
    task: string;
    action: string;
    result: string;
    polishedAnswer: string;
    followUpQuestions: string[];
  }>(response.text);
}

export async function generateCompanyResearchNotebook(payload: {
  company: string;
  role: string;
  userNotes: string;
  identityStatement: string;
}) {
  const ai = getAiClient();
  const prompt = `企業調査ノート（Gemini Notebook型リサーチ）として、以下の応募先企業とポジションについて最新のWeb情報を調査し、面接対策ブリーフィングを作成してください。

【企業名】${payload.company}
【応募ポジション】${payload.role || '総合職・専門職'}
【候補者のキャリアアイデンティティ】${payload.identityStatement || '未設定'}
【候補者のメモ・関心事項】${payload.userNotes || '特になし'}

以下の見出し構成（Markdown）でまとめてください：
1. 企業概要・事業モデルと強み
2. 最近のニュース・重点戦略・市場動向
3. 応募ポジションで期待されるミッションと課題
4. 候補者の強みをどう接続できるか（アピール切り口）
5. 面接で差がつく「逆質問」5選（最後に「---REVERSE_QUESTIONS---」の行を置き、その下に1行1質問で5つ列挙してください）`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      systemInstruction:
        '必ずGoogle検索で最新の事実を確認し、推測と事実を区別して簡潔な日本語で整理してください。',
    },
  });

  const fullText = response.text ?? '';
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources: GroundingSource[] = [];
  const seen = new Set<string>();
  for (const chunk of chunks) {
    const web = chunk.web;
    if (web?.uri && !seen.has(web.uri)) {
      seen.add(web.uri);
      sources.push({
        title: web.title || web.uri,
        uri: web.uri,
      });
    }
  }

  let researchMarkdown = fullText;
  let reverseQuestions: string[] = [];
  const marker = '---REVERSE_QUESTIONS---';
  if (fullText.includes(marker)) {
    const parts = fullText.split(marker);
    researchMarkdown = parts[0].trim();
    reverseQuestions = parts[1]
      .split('\n')
      .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((line) => line.length > 4);
  }

  return { researchMarkdown, sources, reverseQuestions };
}

export async function generateMockInterviewTurn(payload: {
  company: string;
  role: string;
  persona: string;
  identityStatement: string;
  starSummary: string;
  history: MockTurn[];
  userMessage?: string;
}) {
  const ai = getAiClient();
  const systemInstruction = `あなたは「${payload.company || '志望企業'}」の「${payload.role || '募集ポジション'}」選考を担当する面接官（ペルソナ: ${payload.persona}）です。
実践的な日本語の模擬面接を行います。
ルール:
- 1回の発言につき質問は1つ（必要に応じて短い相槌や前の回答への具体的な反応を1〜2文添える）。
- 候補者の回答が抽象的な場合は、STARメソッド（具体的な行動や定量成果）を引き出す深掘り質問を行う。
- 面接官として自然な敬語で会話する。
- 候補者の背景情報: ${payload.identityStatement || '未提供'}
- 候補者の主な実績メモ: ${payload.starSummary || '未提供'}`;

  const contents =
    payload.history.length === 0
      ? '模擬面接を開始してください。面接官として挨拶し、最初の質問を1つ投げかけてください。'
      : [
          ...payload.history.map((turn) => ({
            role: turn.role === 'interviewer' ? 'model' : 'user',
            parts: [{ text: turn.text }],
          })),
          ...(payload.userMessage
            ? [{ role: 'user', parts: [{ text: payload.userMessage }] }]
            : []),
        ];

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents,
    config: {
      systemInstruction,
    },
  });

  return { reply: (response.text ?? '').trim() };
}

export async function generateMockFeedback(payload: {
  company: string;
  role: string;
  persona: string;
  transcript: MockTurn[];
}) {
  const ai = getAiClient();
  const transcriptText = payload.transcript
    .map((t) => `[${t.role === 'interviewer' ? '面接官' : '候補者'}] ${t.text}`)
    .join('\n');

  const prompt = `以下の模擬面接の対話ログをプロのキャリアコーチとして講評してください。

【企業・職種】${payload.company || '未指定'} / ${payload.role || '未指定'}
【面接官タイプ】${payload.persona}

【対話ログ】
${transcriptText}

以下の構成で日本語のフィードバックを作成してください：
1. 総合評価と印象（強み・説得力）
2. STAR構造・具体性の評価
3. 改善するとさらに良くなるポイント（具体的な言い換え例付き）
4. 本番に向けた次の一歩`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction: '建設的かつ具体的で、次の面接ですぐ活かせるフィードバックを日本語で作成してください。',
    },
  });

  return { feedbackMarkdown: (response.text ?? '').trim() };
}

export async function generateInterviewerPersonas(payload: {
  company: string;
  role: string;
  careerSummary: string;
}) {
  const ai = getAiClient();
  const prompt = `以下の候補者のこれまでのキャリア・スキル・志向性および志望ポジションを踏まえ、この候補者の面接本番で実際に登場しそうな「職種・キャリアに沿ったリアルな面接官ペルソナ」をちょうど3タイプ設計してください。

【想定企業・ポジション】
企業: ${payload.company || '未指定'}
ポジション: ${payload.role || '候補者の経歴・希望職種に適合するポジション'}

【候補者のこれまでのキャリア・入力データ】
${payload.careerSummary}

条件:
- 汎用的な「人事」「現場マネージャー」「役員」の単なる言い換えにせず、候補者の業界・職種・強みやキャリア転換ポイントに即した専門性の高い3人（例：現場の専門領域リード、協働部門の責任者、事業・プロダクト統括責任者など）にする。
- それぞれ明確に異なる評価観点・深掘りスタイルを持たせる。`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '自然で実務的な日本語で、ちょうど3つの面接官ペルソナを指定JSONスキーマで出力してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          personas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: {
                  type: Type.STRING,
                  description: 'プルダウンに表示する簡潔な面接官タイプ名（20〜35文字程度）',
                },
                focus: {
                  type: Type.STRING,
                  description: 'この面接官が重視する評価観点・確認したい実務力（50〜90文字）',
                },
                questioningStyle: {
                  type: Type.STRING,
                  description: '質問の進め方・口調・深掘りの特徴（50〜90文字）',
                },
              },
              required: ['label', 'focus', 'questioningStyle'],
            },
          },
        },
        required: ['personas'],
      },
    },
  });

  const parsed = parseJsonStrict<{
    personas: Array<{ label: string; focus: string; questioningStyle: string }>;
  }>(response.text);

  return {
    personas: (parsed.personas ?? []).slice(0, 3),
  };
}

export async function generateFollowUpEmails(payload: {
  company: string;
  role: string;
  interviewerName: string;
  interviewHighlights: string;
  identityStatement: string;
}) {
  const ai = getAiClient();
  const prompt = `以下の面接情報をもとに、雇用主に好印象を与え続けるための「面接後お礼メール（24時間以内送付用）」と「1週間後の丁寧な選考状況確認・フォローアップメール」を作成してください。

【企業名】${payload.company}
【ポジション】${payload.role}
【面接官のお名前・役職】${payload.interviewerName || '採用ご担当者様'}
【面接で印象に残った話題・確認できた点】${payload.interviewHighlights || 'チームの課題解決スタンスと今後の事業展開'}
【自分の価値提案】${payload.identityStatement || '未設定'}`;

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        '定型文に見えないよう、面接中の具体的な話題に触れつつ簡潔で礼儀正しい日本語ビジネスメールを作成してください。',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          thankYouEmail: { type: Type.STRING, description: '件名付きの面接後お礼メール全文' },
          checkInEmail: { type: Type.STRING, description: '件名付きの選考状況フォローアップメール全文' },
        },
        required: ['thankYouEmail', 'checkInEmail'],
      },
    },
  });

  return parseJsonStrict<{ thankYouEmail: string; checkInEmail: string }>(response.text);
}

export async function generateCareerCoachReply(payload: {
  stepNumber: number;
  stepTitle: string;
  includeWorkspaceData: boolean;
  workspaceContext: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  message: string;
}) {
  const ai = getAiClient();
  const contextBlock = payload.includeWorkspaceData
    ? `【各ステップの入力内容（ユーザー許可済み・参照可）】
${payload.workspaceContext}

回答ルール:
- 簡潔で読みやすい日本語（必要に応じ短い箇条書き・見出しを使用）で回答する。
- 上記のユーザー入力内容（経歴・スキル・アイデンティティ・書類・応募先・STAR・調査ノート等）を具体的に踏まえ、すぐ次のアクションや改善に活かせるパーソナライズされたアドバイスを行う。
- 情報が不足している場合は、一度に1〜2点だけ優しく確認する。`
    : `【入力データの参照設定】
ユーザーは各ステップの入力内容の参照をオフにしています。個人入力データは提供されていないため、一般的なキャリア・就職活動のアドバイスとして回答してください。もし入力内容に基づいた具体的な添削・提案が有効な場合は、「画面上部の『入力内容を参照する』にチェックを入れると、登録済みの経歴や書類を踏まえて具体的にアドバイスできます」と一言添えても構いません。

回答ルール:
- 簡潔で読みやすい日本語（必要に応じ短い箇条書き・見出しを使用）で回答する。`;

  const systemInstruction = `あなたは「CareerForge AI」に常駐する専属AIキャリアコンサルタントです。
現在ユーザーが取り組んでいるステップに合わせて、実践的で具体的、かつ温かく寄り添う日本語で相談に答えてください。

【現在表示中のステップ】
ステップ ${String(payload.stepNumber).padStart(2, '0')}：${payload.stepTitle}

${contextBlock}`;

  const contents = [
    ...payload.history.slice(-16).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }],
    })),
    {
      role: 'user',
      parts: [{ text: payload.message }],
    },
  ];

  const response = await callGenerateContent(ai, {
    model: TEXT_MODEL,
    contents,
    config: {
      systemInstruction,
    },
  });

  return { reply: (response.text ?? '').trim() };
}

// Gemini Live API WebSocket bridge for real-time voice mock interview
export function attachLiveInterviewBridge(
  clientWs: WebSocket,
  params: { company: string; role: string; persona: string; identityStatement: string }
): void {
  let liveAi: GoogleGenAI;
  try {
    liveAi = getLiveAiClient();
  } catch (err) {
    clientWs.send(
      JSON.stringify({
        type: 'error',
        message: err instanceof Error ? err.message : 'APIキー設定エラー',
      })
    );
    clientWs.close();
    return;
  }

  let closed = false;

  const systemInstruction = `あなたは「${params.company || '志望企業'}」の「${params.role || '募集ポジション'}」の採用面接官（タイプ: ${params.persona || '丁寧で構造的な面接官'}）です。
今から日本語でリアルタイム音声模擬面接を実施します。
ルール:
- 最初に簡潔に挨拶して最初の質問を1つだけ投げかけてください。
- 候補者の回答に対して短い共感やフィードバックを返し、STARメソッドを深掘りする質問を1つずつ行ってください。
- 音声会話なので1回の発話は簡潔（20〜35秒程度）にしてください。
- 候補者のキャリアアイデンティティ: ${params.identityStatement || '未設定'}`;

  const sessionPromise = liveAi.live
    .connect({
      model: LIVE_MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction,
      },
      callbacks: {
        onopen: () => {
          if (!closed && clientWs.readyState === clientWs.OPEN) {
            clientWs.send(JSON.stringify({ type: 'ready' }));
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed || clientWs.readyState !== clientWs.OPEN) return;
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            clientWs.send(
              JSON.stringify({
                type: 'inputTranscript',
                text: content.inputTranscription.text,
              })
            );
          }
          if (content?.outputTranscription?.text) {
            clientWs.send(
              JSON.stringify({
                type: 'outputTranscript',
                text: content.outputTranscription.text,
              })
            );
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(
                JSON.stringify({
                  type: 'audio',
                  audio: part.inlineData.data,
                })
              );
            }
          }
          if (content?.interrupted) {
            clientWs.send(JSON.stringify({ type: 'interrupted' }));
          }
          if (content?.turnComplete) {
            clientWs.send(JSON.stringify({ type: 'turnComplete' }));
          }
        },
        onerror: (errorEvent) => {
          if (!closed && clientWs.readyState === clientWs.OPEN) {
            const msg =
              errorEvent && typeof errorEvent === 'object' && 'message' in errorEvent
                ? String((errorEvent as { message: unknown }).message)
                : 'Gemini Liveセッションでエラーが発生しました。';
            clientWs.send(JSON.stringify({ type: 'error', message: msg }));
          }
        },
        onclose: () => {
          if (!closed && clientWs.readyState === clientWs.OPEN) {
            clientWs.send(JSON.stringify({ type: 'closed' }));
          }
        },
      },
    })
    .catch((err) => {
      if (!closed && clientWs.readyState === clientWs.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message: err instanceof Error ? err.message : 'Gemini Live接続に失敗しました。',
          })
        );
        clientWs.close();
      }
      return null;
    });

  // Trigger opening interviewer greeting once connected
  sessionPromise.then((session) => {
    if (session && !closed) {
      try {
        session.sendRealtimeInput({
          text: '模擬面接を開始してください。面接官として挨拶し、最初の質問を1つお願いします。',
        });
      } catch {
        // ignore if closed early
      }
    }
  });

  clientWs.on('message', (raw) => {
    sessionPromise.then((session) => {
      if (!session || closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; audio?: string; text?: string };
        if (msg.audio && typeof msg.audio === 'string') {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && typeof msg.text === 'string') {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // ignore malformed message
      }
    });
  });

  clientWs.on('close', () => {
    closed = true;
    sessionPromise.then((session) => {
      try {
        session?.close();
      } catch {
        // ignore
      }
    });
  });
}
