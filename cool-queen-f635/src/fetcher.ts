import { fetchAndParseFeed, parseDateToTimestamp } from './rss-parser';
import { getActiveFeeds, updateFeedLastFetched, insertArticle, insertLog, getSetting } from './db';
import { batchFetchFulltext } from './fulltext-fetcher';
import type { Feed, Article } from './types';

// 并发控制：限制同时执行的任务数量
async function runWithConcurrencyLimit<T>(
  tasks: (() => Promise<T>)[],
  limit: number
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = [];
  const executing: Promise<void>[] = [];

  for (const task of tasks) {
    const promise = task()
      .then(value => {
        results.push({ status: 'fulfilled', value });
      })
      .catch(reason => {
        results.push({ status: 'rejected', reason });
      });

    executing.push(promise);

    if (executing.length >= limit) {
      await Promise.race(executing);
      executing.splice(
        executing.findIndex(p => p === promise),
        1
      );
    }
  }

  await Promise.all(executing);
  return results;
}

export async function fetchAllFeeds(db: D1Database): Promise<{ success: number; failed: number }> {
  const startTime = Date.now();
  await insertLog(db, {
    status: 'info',
    message: '开始抓取所有 RSS feeds...'
  });

  const feeds = await getActiveFeeds(db);
  const maxArticles = parseInt(await getSetting(db, 'max_articles_per_feed') || '20');

  let successCount = 0;
  let failedCount = 0;

  // 限制并发数为 10，避免卡顿
  const CONCURRENCY_LIMIT = 10;
  const tasks = feeds.map(feed => () => fetchSingleFeed(db, feed, maxArticles));
  
  const results = await runWithConcurrencyLimit(tasks, CONCURRENCY_LIMIT);

  results.forEach((result) => {
    if (result.status === 'fulfilled' && result.value) {
      successCount++;
    } else {
      failedCount++;
    }
  });

  const duration = Date.now() - startTime;
  await insertLog(db, {
    status: 'success',
    message: `抓取完成！成功 ${successCount}/${feeds.length}，失败 ${failedCount}`,
    duration_ms: duration
  });

  // 自动触发全文抓取（异步执行，不阻塞）
  try {
    await insertLog(db, {
      status: 'info',
      message: '开始抓取缺失的全文内容...'
    });
    
    const fulltextResult = await batchFetchFulltext(db, 20);
    
    await insertLog(db, {
      status: 'success',
      message: `全文抓取完成！成功 ${fulltextResult.success}，失败 ${fulltextResult.failed}`
    });
  } catch (error: any) {
    await insertLog(db, {
      status: 'error',
      message: `全文抓取失败: ${error.message}`
    });
  }

  return { success: successCount, failed: failedCount };
}

export async function fetchSingleFeed(
  db: D1Database,
  feed: Feed,
  maxArticles: number = 20
): Promise<boolean> {
  const startTime = Date.now();
  
  try {
    const parsed = await fetchAndParseFeed(feed.feed_url);
    const articles = parsed.articles.slice(0, maxArticles);

    // 批量准备插入语句，减少数据库操作
    const now = Math.floor(Date.now() / 1000);
    const insertStatements = [];
    
    for (const article of articles) {
      insertStatements.push(
        db.prepare(`
          INSERT OR IGNORE INTO articles (feed_id, title, link, description, content, author, pub_date, guid, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          feed.id!,
          article.title,
          article.link,
          article.description || '',
          article.content || '',
          article.author || '',
          parseDateToTimestamp(article.pubDate || ''),
          article.guid || article.link,
          now
        )
      );
    }

    // 批量执行插入
    if (insertStatements.length > 0) {
      await db.batch(insertStatements);
    }

    // 更新 feed 状态
    await updateFeedLastFetched(db, feed.id!, true);

    const duration = Date.now() - startTime;
    // 只记录成功的日志
    await insertLog(db, {
      feed_id: feed.id,
      status: 'success',
      message: `✅ ${feed.title} - ${articles.length} 篇`,
      articles_found: articles.length,
      duration_ms: duration
    });

    return true;
  } catch (error: any) {
    await updateFeedLastFetched(db, feed.id!, false);

    const duration = Date.now() - startTime;
    // 只记录错误日志
    await insertLog(db, {
      feed_id: feed.id,
      status: 'error',
      message: `❌ ${feed.title} - ${error.message}`,
      duration_ms: duration
    });

    return false;
  }
}
