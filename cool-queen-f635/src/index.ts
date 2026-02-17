import { requireAuth, unauthorizedResponse, jsonResponse, errorResponse } from './auth';
import { parseOPML } from './opml-parser';
import { fetchAllFeeds, fetchSingleFeed } from './fetcher';
import { batchFetchFulltext } from './fulltext-fetcher';
import { analyzeAndRecommend, analyzeAllInBatches, getRecommendedArticles, updateRecommendationStatus } from './ai-analyzer';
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
				} else if (path === '/api/preferences' && request.method === 'GET') {
					// 获取用户偏好列表
					const result = await env.rss_database.prepare(`
						SELECT * FROM user_preferences ORDER BY created_at DESC
					`).all();
					response = jsonResponse(result.results || []);
				} else if (path === '/api/preferences' && request.method === 'POST') {
					// 添加用户偏好
					const body = await request.json() as any;
					const now = Math.floor(Date.now() / 1000);
					await env.rss_database.prepare(`
						INSERT INTO user_preferences (preference_text, active, created_at, updated_at)
						VALUES (?, 1, ?, ?)
					`).bind(body.preference_text, now, now).run();
					response = jsonResponse({ message: '偏好已添加' });
				} else if (path.match(/^\/api\/preferences\/\d+$/) && request.method === 'DELETE') {
					// 删除用户偏好
					const prefId = parseInt(path.split('/').pop()!);
					await env.rss_database.prepare(`
						DELETE FROM user_preferences WHERE id = ?
					`).bind(prefId).run();
					response = jsonResponse({ message: '偏好已删除' });
				} else if (path === '/api/ai/analyze' && request.method === 'POST') {
					// 触发 AI 分析
					const body = await request.json() as any;
					const analyzeAll = body.analyze_all || false;
					const batchSize = body.batch_size || 20;
					const maxBatches = body.max_batches || 50;
					
					const aiConfig = {
						url: 'https://gateway.ai.cloudflare.com/v1/34676da33182ffff9a65471cba87e0c4/rss-analyse/compat/chat/completions',
						token: env.AI_GATEWAY_TOKEN || ''
					};
					
					if (analyzeAll) {
						// 批量分析所有未推荐的文章
						ctx.waitUntil(
							analyzeAllInBatches(env.rss_database, aiConfig, batchSize, maxBatches)
								.catch(error => {
									return env.rss_database.prepare(`
										INSERT INTO fetch_logs (status, message, created_at)
										VALUES ('error', ?, ?)
									`).bind(
										`AI 批量分析失败: ${error.message}`,
										Math.floor(Date.now() / 1000)
									).run();
								})
						);
					} else {
						// 只分析一批
						ctx.waitUntil(
							analyzeAndRecommend(env.rss_database, aiConfig, batchSize)
								.then(result => {
									return env.rss_database.prepare(`
										INSERT INTO fetch_logs (status, message, created_at)
										VALUES ('success', ?, ?)
									`).bind(
										`AI 分析完成！分析 ${result.analyzed} 篇，推荐 ${result.recommended} 篇`,
										Math.floor(Date.now() / 1000)
									).run();
								})
								.catch(error => {
									return env.rss_database.prepare(`
										INSERT INTO fetch_logs (status, message, created_at)
										VALUES ('error', ?, ?)
									`).bind(
										`AI 分析失败: ${error.message}`,
										Math.floor(Date.now() / 1000)
									).run();
								})
						);
					}
					
					response = jsonResponse({ message: 'AI 分析任务已启动' });
				} else if (path === '/api/recommendations' && request.method === 'GET') {
					// 获取推荐文章列表
					const status = url.searchParams.get('status') || 'pending';
					const limit = parseInt(url.searchParams.get('limit') || '50');
					const recommendations = await getRecommendedArticles(env.rss_database, status, limit);
					response = jsonResponse(recommendations);
				} else if (path.match(/^\/api\/recommendations\/\d+\/status$/) && request.method === 'PUT') {
					// 更新推荐状态
					const recId = parseInt(path.split('/')[3]);
					const body = await request.json() as any;
					await updateRecommendationStatus(env.rss_database, recId, body.status);
					response = jsonResponse({ message: '状态已更新' });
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
