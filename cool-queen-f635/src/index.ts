import { requireAuth, unauthorizedResponse, jsonResponse, errorResponse } from './auth';
import { parseOPML } from './opml-parser';
import { fetchAllFeeds, fetchSingleFeed } from './fetcher';
import { batchFetchFulltext } from './fulltext-fetcher';
import {
	insertFeedIfNotExists,
	getAllFeeds,
	getArticles,
	getArticleById,
	getLogs,
	getSetting,
	updateSetting,
	getStats
} from './db';

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;

		// CORS headers
		const corsHeaders = {
			'Access-Control-Allow-Origin': '*',
			'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type, Authorization'
		};

		if (request.method === 'OPTIONS') {
			return new Response(null, { headers: corsHeaders });
		}

		// Public routes - 静态资源由 assets 配置自动处理
		if (path === '/' || !path.startsWith('/api/')) {
			// 对于非 API 路径，返回 404 让 assets 处理
			// 如果是根路径或静态文件，会自动从 public 目录提供
		}

		// Auth verification endpoint (no auth required)
		if (path === '/api/auth/verify' && request.method === 'POST') {
			const isValid = requireAuth(request, env);
			return new Response(
				JSON.stringify({ valid: isValid }),
				{ status: isValid ? 200 : 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
			);
		}

		// Protected API routes
		if (path.startsWith('/api/')) {
			if (!requireAuth(request, env)) {
				const response = unauthorizedResponse();
				Object.entries(corsHeaders).forEach(([key, value]) => {
					response.headers.set(key, value);
				});
				return response;
			}

			try {
				let response: Response;

				if (path === '/api/feeds' && request.method === 'GET') {
					const feeds = await getAllFeeds(env.rss_database);
					response = jsonResponse(feeds);
				} else if (path === '/api/feeds/import' && request.method === 'POST') {
					const formData = await request.formData();
					const file = formData.get('file') as File;
					if (!file) {
						return errorResponse('No file provided', 400);
					}

					const opmlContent = await file.text();
					const feeds = parseOPML(opmlContent);

					let imported = 0;
					for (const feed of feeds) {
						const id = await insertFeedIfNotExists(env.rss_database, feed);
						if (id) imported++;
					}

					response = jsonResponse({ imported, total: feeds.length });
				} else if (path === '/api/feeds/fetch' && request.method === 'POST') {
					// 立即返回响应，不等待任何操作
					response = jsonResponse({ message: '抓取任务已启动' });
					// 在后台异步执行抓取
					ctx.waitUntil(fetchAllFeeds(env.rss_database));
				} else if (path.match(/^\/api\/feeds\/fetch\/\d+$/) && request.method === 'POST') {
					const feedId = parseInt(path.split('/').pop()!);
					const feeds = await getAllFeeds(env.rss_database);
					const feed = feeds.find(f => f.id === feedId);
					if (!feed) {
						return errorResponse('Feed not found', 404);
					}
					const maxArticles = parseInt(await getSetting(env.rss_database, 'max_articles_per_feed') || '20');
					ctx.waitUntil(fetchSingleFeed(env.rss_database, feed, maxArticles));
					response = jsonResponse({ message: '抓取任务已启动' });
				} else if (path === '/api/articles' && request.method === 'GET') {
					const limit = parseInt(url.searchParams.get('limit') || '50');
					const feedId = url.searchParams.get('feed_id');
					const articles = await getArticles(
						env.rss_database, 
						limit, 
						feedId ? parseInt(feedId) : undefined
					);
					response = jsonResponse(articles);
				} else if (path.match(/^\/api\/articles\/\d+$/) && request.method === 'GET') {
					const articleId = parseInt(path.split('/').pop()!);
					const article = await getArticleById(env.rss_database, articleId);
					if (!article) {
						return errorResponse('Article not found', 404);
					}
					response = jsonResponse(article);
				} else if (path === '/api/logs' && request.method === 'GET') {
					const limit = parseInt(url.searchParams.get('limit') || '100');
					const logs = await getLogs(env.rss_database, limit);
					response = jsonResponse(logs);
				} else if (path === '/api/stats' && request.method === 'GET') {
					const stats = await getStats(env.rss_database);
					response = jsonResponse(stats);
				} else if (path === '/api/settings' && request.method === 'GET') {
					const fetchInterval = await getSetting(env.rss_database, 'fetch_interval_hours');
					const maxArticles = await getSetting(env.rss_database, 'max_articles_per_feed');
					response = jsonResponse({
						fetch_interval_hours: fetchInterval,
						max_articles_per_feed: maxArticles
					});
				} else if (path === '/api/settings' && request.method === 'PUT') {
					const body = await request.json() as any;
					if (body.fetch_interval_hours) {
						await updateSetting(env.rss_database, 'fetch_interval_hours', body.fetch_interval_hours);
					}
					if (body.max_articles_per_feed) {
						await updateSetting(env.rss_database, 'max_articles_per_feed', body.max_articles_per_feed);
					}
					response = jsonResponse({ message: '设置已更新' });
				} else if (path === '/api/fulltext/fetch' && request.method === 'POST') {
					// 手动触发全文抓取
					ctx.waitUntil(batchFetchFulltext(env.rss_database, 20));
					response = jsonResponse({ message: '全文抓取任务已启动' });
				} else if (path === '/api/clear-all' && request.method === 'POST') {
					// 危险操作：清空所有数据
					await env.rss_database.batch([
						env.rss_database.prepare('DELETE FROM articles'),
						env.rss_database.prepare('DELETE FROM fetch_logs'),
						env.rss_database.prepare('DELETE FROM feeds')
					]);
					response = jsonResponse({ message: '所有数据已清空' });
				} else {
					return errorResponse('Not Found', 404);
				}

				Object.entries(corsHeaders).forEach(([key, value]) => {
					response.headers.set(key, value);
				});
				return response;
			} catch (error: any) {
				const response = errorResponse(error.message || 'Internal Server Error');
				Object.entries(corsHeaders).forEach(([key, value]) => {
					response.headers.set(key, value);
				});
				return response;
			}
		}

		return new Response('Not Found', { status: 404 });
	},

	async scheduled(event, env, ctx): Promise<void> {
		await fetchAllFeeds(env.rss_database);
	}
} satisfies ExportedHandler<Env>;
