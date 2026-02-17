/**
 * AI 分析模块
 * 使用 Cloudflare AI Gateway 分析文章并生成推荐
 */

import type { D1Database } from '@cloudflare/workers-types';

interface AIGatewayConfig {
  url: string;
  token: string;
}

interface Article {
  id: number;
  title: string;
  description?: string;
  content?: string;
}

interface UserPreference {
  id: number;
  preference_text: string;
}

interface RecommendationResult {
  article_id: number;
  preference_id: number;
  score: number;
  reason: string;
}

/**
 * 调用 AI Gateway 进行分析
 */
async function callAIGateway(
  config: AIGatewayConfig,
  prompt: string
): Promise<string> {
  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      'cf-aig-authorization': `Bearer ${config.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'openrouter/stepfun/step-3.5-flash:free',
      messages: [
        {
          role: 'system',
          content: '你是一个智能内容推荐助手，擅长分析文章内容并匹配用户兴趣。'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('AI Gateway 错误响应:', errorText);
    console.error('Token 长度:', config.token?.length || 0);
    throw new Error(`AI Gateway 请求失败: ${response.status} - ${errorText.substring(0, 200)}`);
  }

  const data = await response.json() as any;
  return data.choices[0]?.message?.content || '';
}

/**
 * 构建分析 Prompt
 */
function buildAnalysisPrompt(
  preferences: UserPreference[],
  articles: Article[]
): string {
  const preferencesText = preferences
    .map((p, i) => `${i + 1}. ${p.preference_text} (ID: ${p.id})`)
    .join('\n');

  const articlesText = articles
    .map((a, i) => {
      const content = a.content || a.description || '';
      const preview = content.substring(0, 300);
      return `${i + 1}. 标题: ${a.title}\n   ID: ${a.id}\n   内容预览: ${preview}...`;
    })
    .join('\n\n');

  return `请分析以下文章与用户偏好的匹配度。

用户偏好：
${preferencesText}

文章列表：
${articlesText}

请为每篇文章评估与用户偏好的相关度（0-1分），并返回 JSON 格式：
[
  {
    "article_id": 文章ID,
    "preference_id": 最匹配的偏好ID,
    "score": 相关度分数(0-1),
    "reason": "推荐理由（中文，50字以内）"
  }
]

只返回相关度 >= 0.6 的文章。如果文章与所有偏好都不相关，返回空数组 []。
只返回 JSON，不要其他文字。`;
}

/**
 * 解析 AI 返回的 JSON
 */
function parseAIResponse(response: string): RecommendationResult[] {
  try {
    // 提取 JSON 部分（可能包含在代码块中）
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      return [];
    }
    
    const results = JSON.parse(jsonMatch[0]);
    return Array.isArray(results) ? results : [];
  } catch (error) {
    console.error('解析 AI 响应失败:', error);
    return [];
  }
}

/**
 * 保存推荐结果到数据库
 */
async function saveRecommendations(
  db: D1Database,
  results: RecommendationResult[]
): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  let savedCount = 0;

  for (const result of results) {
    try {
      await db.prepare(`
        INSERT INTO recommended_articles 
        (article_id, preference_id, relevance_score, ai_reason, status, recommended_at)
        VALUES (?, ?, ?, ?, 'pending', ?)
      `).bind(
        result.article_id,
        result.preference_id,
        result.score,
        result.reason,
        now
      ).run();
      
      savedCount++;
    } catch (error) {
      // 忽略重复插入错误
      console.error(`保存推荐失败 (article ${result.article_id}):`, error);
    }
  }

  return savedCount;
}

/**
 * 获取活跃的用户偏好
 */
async function getActivePreferences(db: D1Database): Promise<UserPreference[]> {
  const result = await db.prepare(`
    SELECT id, preference_text
    FROM user_preferences
    WHERE active = 1
    ORDER BY created_at DESC
  `).all();

  return result.results as UserPreference[];
}

/**
 * 获取未推荐的文章
 */
async function getUnrecommendedArticles(
  db: D1Database,
  limit: number = 50
): Promise<Article[]> {
  const result = await db.prepare(`
    SELECT a.id, a.title, a.description, a.content
    FROM articles a
    WHERE a.id NOT IN (
      SELECT article_id FROM recommended_articles
    )
    ORDER BY a.pub_date DESC
    LIMIT ?
  `).bind(limit).all();

  return result.results as Article[];
}

/**
 * 主函数：分析文章并生成推荐
 */
export async function analyzeAndRecommend(
  db: D1Database,
  config: AIGatewayConfig,
  batchSize: number = 20
): Promise<{ analyzed: number; recommended: number }> {
  // 1. 获取用户偏好
  const preferences = await getActivePreferences(db);
  
  if (preferences.length === 0) {
    throw new Error('没有设置用户偏好，请先添加偏好');
  }

  // 2. 获取未推荐的文章
  const articles = await getUnrecommendedArticles(db, batchSize);
  
  if (articles.length === 0) {
    return { analyzed: 0, recommended: 0 };
  }

  // 3. 构建 Prompt 并调用 AI
  const prompt = buildAnalysisPrompt(preferences, articles);
  const aiResponse = await callAIGateway(config, prompt);

  // 4. 解析结果
  const results = parseAIResponse(aiResponse);

  // 5. 保存推荐
  const savedCount = await saveRecommendations(db, results);

  return {
    analyzed: articles.length,
    recommended: savedCount
  };
}

/**
 * 获取推荐文章列表
 */
export async function getRecommendedArticles(
  db: D1Database,
  status: string = 'pending',
  limit: number = 50
): Promise<any[]> {
  const result = await db.prepare(`
    SELECT 
      r.*,
      a.title,
      a.link,
      a.description,
      a.pub_date,
      f.title as feed_title,
      p.preference_text
    FROM recommended_articles r
    JOIN articles a ON r.article_id = a.id
    LEFT JOIN feeds f ON a.feed_id = f.id
    LEFT JOIN user_preferences p ON r.preference_id = p.id
    WHERE r.status = ?
    ORDER BY r.relevance_score DESC, r.recommended_at DESC
    LIMIT ?
  `).bind(status, limit).all();

  return result.results || [];
}

/**
 * 更新推荐状态
 */
export async function updateRecommendationStatus(
  db: D1Database,
  recommendationId: number,
  status: string
): Promise<void> {
  await db.prepare(`
    UPDATE recommended_articles
    SET status = ?
    WHERE id = ?
  `).bind(status, recommendationId).run();
}

/**
 * 获取未分析的文章数量
 */
async function getUnanalyzedCount(db: D1Database): Promise<number> {
  const result = await db.prepare(`
    SELECT COUNT(*) as count
    FROM articles a
    WHERE a.id NOT IN (
      SELECT article_id FROM recommended_articles
    )
  `).first();
  
  return (result?.count as number) || 0;
}

/**
 * 循环批量分析所有未推荐的文章
 */
export async function analyzeAllInBatches(
  db: D1Database,
  config: AIGatewayConfig,
  batchSize: number = 20,
  maxBatches: number = 50
): Promise<{ totalAnalyzed: number; totalRecommended: number }> {
  
  let totalAnalyzed = 0;
  let totalRecommended = 0;
  let batchCount = 0;
  
  // 记录开始
  const startTime = Date.now();
  await db.prepare(`
    INSERT INTO fetch_logs (status, message, created_at)
    VALUES ('info', ?, ?)
  `).bind(
    '开始批量 AI 分析...',
    Math.floor(startTime / 1000)
  ).run();
  
  while (batchCount < maxBatches) {
    // 获取未推荐的文章数量
    const unanalyzedCount = await getUnanalyzedCount(db);
    
    if (unanalyzedCount === 0) {
      break; // 没有更多文章了
    }
    
    try {
      // 分析一批
      const result = await analyzeAndRecommend(db, config, batchSize);
      
      totalAnalyzed += result.analyzed;
      totalRecommended += result.recommended;
      batchCount++;
      
      // 记录进度日志
      await db.prepare(`
        INSERT INTO fetch_logs (status, message, created_at)
        VALUES ('info', ?, ?)
      `).bind(
        `AI 分析进度: 第 ${batchCount} 批完成，本批推荐 ${result.recommended}/${result.analyzed} 篇，剩余 ${unanalyzedCount - result.analyzed} 篇`,
        Math.floor(Date.now() / 1000)
      ).run();
      
      // 如果本批没有分析到文章，说明都分析完了
      if (result.analyzed === 0) {
        break;
      }
      
      // 间隔 1 秒，避免 API 限流
      await new Promise(resolve => setTimeout(resolve, 1000));
      
    } catch (error: any) {
      // 记录错误但继续处理
      await db.prepare(`
        INSERT INTO fetch_logs (status, message, created_at)
        VALUES ('error', ?, ?)
      `).bind(
        `第 ${batchCount + 1} 批分析失败: ${error.message}`,
        Math.floor(Date.now() / 1000)
      ).run();
      
      break; // 出错就停止
    }
  }
  
  // 记录完成
  const duration = Math.floor((Date.now() - startTime) / 1000);
  await db.prepare(`
    INSERT INTO fetch_logs (status, message, created_at)
    VALUES ('success', ?, ?)
  `).bind(
    `AI 批量分析完成！总共分析 ${totalAnalyzed} 篇，推荐 ${totalRecommended} 篇，耗时 ${duration} 秒`,
    Math.floor(Date.now() / 1000)
  ).run();
  
  return { totalAnalyzed, totalRecommended };
}
