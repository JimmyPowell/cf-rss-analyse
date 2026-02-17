import type { D1Database } from '@cloudflare/workers-types';
import type { Feed, Article, FetchLog, Setting } from './types';

// 初始化数据库连接，启用 WAL 模式
export async function initDatabase(db: D1Database): Promise<void> {
  try {
    await db.batch([
      db.prepare('PRAGMA journal_mode = WAL'),
      db.prepare('PRAGMA synchronous = NORMAL'),
      db.prepare('PRAGMA busy_timeout = 5000')
    ]);
  } catch (error) {
    // 忽略错误，某些环境可能不支持 PRAGMA
    console.log('WAL mode setup:', error);
  }
}

export async function insertFeed(db: D1Database, feed: Feed): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  const result = await db.prepare(`
    INSERT INTO feeds (title, feed_url, site_url, status, fetch_count, error_count, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    feed.title,
    feed.feed_url,
    feed.site_url || '',
    feed.status || 'active',
    feed.fetch_count || 0,
    feed.error_count || 0,
    now
  ).run();

  return result.meta.last_row_id as number;
}

export async function insertFeedIfNotExists(db: D1Database, feed: Feed): Promise<number | null> {
  const existing = await db.prepare('SELECT id FROM feeds WHERE feed_url = ?')
    .bind(feed.feed_url)
    .first<{ id: number }>();

  if (existing) {
    return existing.id;
  }

  return await insertFeed(db, feed);
}

export async function getAllFeeds(db: D1Database): Promise<Feed[]> {
  const result = await db.prepare('SELECT * FROM feeds ORDER BY created_at DESC').all<Feed>();
  return result.results || [];
}

export async function getActiveFeeds(db: D1Database): Promise<Feed[]> {
  const result = await db.prepare('SELECT * FROM feeds WHERE status = ?')
    .bind('active')
    .all<Feed>();
  return result.results || [];
}

export async function updateFeedLastFetched(db: D1Database, feedId: number, success: boolean): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  if (success) {
    await db.prepare(`
      UPDATE feeds 
      SET last_fetched_at = ?, fetch_count = fetch_count + 1, error_count = 0
      WHERE id = ?
    `).bind(now, feedId).run();
  } else {
    await db.prepare(`
      UPDATE feeds 
      SET last_fetched_at = ?, error_count = error_count + 1
      WHERE id = ?
    `).bind(now, feedId).run();
  }
}

export async function insertArticle(db: D1Database, article: Article): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  try {
    await db.prepare(`
      INSERT INTO articles (feed_id, title, link, description, content, author, pub_date, guid, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      article.feed_id,
      article.title,
      article.link,
      article.description || '',
      article.content || '',
      article.author || '',
      article.pub_date || now,
      article.guid || article.link,
      now
    ).run();
  } catch (error: any) {
    if (!error.message?.includes('UNIQUE constraint failed')) {
      throw error;
    }
  }
}

export async function getArticles(db: D1Database, limit: number = 20, feedId?: number): Promise<Article[]> {
  let query = `
    SELECT a.*, f.title as feed_title, f.site_url as feed_site_url
    FROM articles a
    LEFT JOIN feeds f ON a.feed_id = f.id
  `;
  
  if (feedId) {
    query += ` WHERE a.feed_id = ?`;
  }
  
  query += ` ORDER BY a.pub_date DESC LIMIT ?`;
  
  const stmt = feedId 
    ? db.prepare(query).bind(feedId, limit)
    : db.prepare(query).bind(limit);
  
  const result = await stmt.all();
  return result.results as Article[];
}

export async function getArticleById(db: D1Database, articleId: number): Promise<Article | null> {
  const result = await db.prepare(`
    SELECT a.*, f.title as feed_title, f.site_url as feed_site_url
    FROM articles a
    LEFT JOIN feeds f ON a.feed_id = f.id
    WHERE a.id = ?
  `).bind(articleId).first();
  
  return result as Article | null;
}

export async function insertLog(db: D1Database, log: FetchLog): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(`
    INSERT INTO fetch_logs (feed_id, status, message, articles_found, duration_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(
    log.feed_id || null,
    log.status,
    log.message || '',
    log.articles_found || 0,
    log.duration_ms || 0,
    now
  ).run();
}

export async function getLogs(db: D1Database, limit: number = 100): Promise<FetchLog[]> {
  const result = await db.prepare(`
    SELECT * FROM fetch_logs
    ORDER BY created_at DESC
    LIMIT ?
  `).bind(limit).all<FetchLog>();
  return result.results || [];
}

export async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const result = await db.prepare('SELECT value FROM settings WHERE key = ?')
    .bind(key)
    .first<{ value: string }>();
  return result?.value || null;
}

export async function updateSetting(db: D1Database, key: string, value: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = ?
  `).bind(key, value, now, value, now).run();
}

export async function getStats(db: D1Database): Promise<any> {
  const feedsCount = await db.prepare('SELECT COUNT(*) as count FROM feeds').first<{ count: number }>();
  const articlesCount = await db.prepare('SELECT COUNT(*) as count FROM articles').first<{ count: number }>();
  const lastFetch = await db.prepare('SELECT MAX(created_at) as last FROM fetch_logs WHERE status = ?')
    .bind('success')
    .first<{ last: number }>();

  return {
    feeds_count: feedsCount?.count || 0,
    articles_count: articlesCount?.count || 0,
    last_fetch_at: lastFetch?.last || null
  };
}
