/**
 * 全文抓取模块
 * 用于抓取没有正文的 RSS 文章的完整内容
 */

import type { D1Database } from '@cloudflare/workers-types';

interface FulltextResult {
  success: boolean;
  content?: string;
  error?: string;
}

/**
 * 检测并提取 Obsidian Publish 网站的内容
 */
async function extractObsidianContent(html: string): Promise<string | null> {
  // 检测 Obsidian Publish 标记
  const obsidianMatch = html.match(/window\.preloadPage=f\("([^"]+)"\)/);
  if (obsidianMatch && obsidianMatch[1]) {
    const contentUrl = obsidianMatch[1];
    try {
      const response = await fetch(contentUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        }
      });
      
      if (response.ok) {
        const content = await response.text();
        // Obsidian 返回的是 Markdown 格式，转换为 HTML
        // 简单处理：保留原始 Markdown 或做基本转换
        if (content.length > 200) {
          return content;
        }
      }
    } catch (error) {
      // 抓取失败，继续尝试其他方法
    }
  }
  return null;
}

/**
 * 检测其他 JS 渲染框架的内容源
 */
function detectDynamicContentSource(html: string): string | null {
  // 检测常见的动态内容加载模式
  const patterns = [
    // Next.js / React 数据
    /__NEXT_DATA__[^{]*({[\s\S]*?})<\/script>/,
    // Nuxt.js 数据
    /window\.__NUXT__\s*=\s*({[\s\S]*?});/,
    // API 端点
    /data-api[^"]*"([^"]+)"/,
    /apiUrl[^"]*"([^"]+)"/,
  ];
  
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }
  
  return null;
}

/**
 * 改进的正文提取算法
 * 支持服务端渲染和客户端渲染的网站
 */
async function extractMainContent(html: string, url: string): Promise<string | null> {
  // 1. 首先尝试提取 Obsidian Publish 内容
  const obsidianContent = await extractObsidianContent(html);
  if (obsidianContent) {
    return obsidianContent;
  }
  
  // 2. 检测其他动态内容源
  const dynamicSource = detectDynamicContentSource(html);
  if (dynamicSource) {
    // 可以在这里添加更多处理逻辑
    // 暂时记录但继续尝试静态提取
  }
  
  // 3. 移除 script 和 style 标签
  let cleaned = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  cleaned = cleaned.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  
  // 4. 尝试查找主要内容区域的常见选择器
  const contentPatterns = [
    /<article[^>]*>([\s\S]*?)<\/article>/i,
    /<main[^>]*>([\s\S]*?)<\/main>/i,
    /<div[^>]*class="[^"]*post-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*class="[^"]*article-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*class="[^"]*entry-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*class="[^"]*content[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*id="content"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*id="post-content"[^>]*>([\s\S]*?)<\/div>/i,
  ];
  
  for (const pattern of contentPatterns) {
    const match = cleaned.match(pattern);
    if (match && match[1]) {
      const content = match[1].trim();
      // 确保内容足够长（至少 200 字符）
      if (content.length > 200) {
        return content;
      }
    }
  }
  
  // 5. 如果都没找到，尝试找最大的文本块
  const bodyMatch = cleaned.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    const bodyContent = bodyMatch[1];
    // 移除导航、页脚等
    let mainContent = bodyContent
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
      .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '')
      .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
      .replace(/<aside[^>]*>[\s\S]*?<\/aside>/gi, '');
    
    if (mainContent.length > 500) {
      return mainContent;
    }
  }
  
  return null;
}

/**
 * 抓取单篇文章的全文
 */
export async function fetchFulltext(url: string): Promise<FulltextResult> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      // 设置超时
      signal: AbortSignal.timeout(10000)
    });
    
    if (!response.ok) {
      return {
        success: false,
        error: `HTTP ${response.status}`
      };
    }
    
    const html = await response.text();
    const content = await extractMainContent(html, url);
    
    if (!content) {
      return {
        success: false,
        error: '无法提取正文'
      };
    }
    
    return {
      success: true,
      content
    };
    
  } catch (error: any) {
    return {
      success: false,
      error: error.message || '抓取失败'
    };
  }
}

/**
 * 更新文章的全文内容
 */
export async function updateArticleFulltext(
  db: D1Database,
  articleId: number,
  content: string
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(`
    UPDATE articles 
    SET content = ?, 
        fulltext_fetched = 1,
        fulltext_fetched_at = ?
    WHERE id = ?
  `).bind(content, now, articleId).run();
}

/**
 * 记录全文抓取失败
 */
export async function recordFulltextFetchError(
  db: D1Database,
  articleId: number,
  error: string
): Promise<void> {
  await db.prepare(`
    UPDATE articles 
    SET fulltext_fetch_attempts = fulltext_fetch_attempts + 1,
        fulltext_fetch_error = ?
    WHERE id = ?
  `).bind(error, articleId).run();
}

/**
 * 获取需要抓取全文的文章
 * 条件：没有 content 且重试次数 < 3
 */
export async function getArticlesNeedingFulltext(
  db: D1Database,
  limit: number = 10
): Promise<any[]> {
  const result = await db.prepare(`
    SELECT id, title, link
    FROM articles
    WHERE (content IS NULL OR content = '')
      AND fulltext_fetched = 0
      AND fulltext_fetch_attempts < 3
    ORDER BY pub_date DESC
    LIMIT ?
  `).bind(limit).all();
  
  return result.results || [];
}

/**
 * 批量抓取文章全文
 */
export async function batchFetchFulltext(
  db: D1Database,
  limit: number = 10
): Promise<{ success: number; failed: number }> {
  const articles = await getArticlesNeedingFulltext(db, limit);
  
  let successCount = 0;
  let failedCount = 0;
  
  for (const article of articles) {
    const result = await fetchFulltext(article.link);
    
    if (result.success && result.content) {
      await updateArticleFulltext(db, article.id, result.content);
      successCount++;
    } else {
      await recordFulltextFetchError(db, article.id, result.error || '未知错误');
      failedCount++;
    }
    
    // 避免请求过快
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  return { success: successCount, failed: failedCount };
}
