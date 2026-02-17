let authToken = localStorage.getItem('rss_auth_token');
let logsInterval = null;

// 检查登录状态
if (authToken) {
  verifyToken();
} else {
  showLogin();
}

// 登录
async function login() {
  const token = document.getElementById('token-input').value;
  const response = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });

  const data = await response.json();
  if (data.valid) {
    authToken = token;
    localStorage.setItem('rss_auth_token', token);
    showApp();
    loadData();
    startLogsPolling();
  } else {
    document.getElementById('login-error').classList.remove('hidden');
  }
}

// 验证 Token
async function verifyToken() {
  const response = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${authToken}`
    }
  });

  const data = await response.json();
  if (data.valid) {
    showApp();
    loadData();
    startLogsPolling();
  } else {
    logout();
  }
}

// 退出登录
function logout() {
  authToken = null;
  localStorage.removeItem('rss_auth_token');
  stopLogsPolling();
  showLogin();
}

// 显示登录界面
function showLogin() {
  document.getElementById('login-screen').classList.remove('hidden');
  document.getElementById('app').classList.add('hidden');
}

// 显示主界面
function showApp() {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
}

// API 请求封装
async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      'Authorization': `Bearer ${authToken}`
    }
  });

  if (response.status === 401) {
    logout();
    throw new Error('Unauthorized');
  }

  return response.json();
}

// 加载所有数据
async function loadData() {
  await Promise.all([
    loadStats(),
    loadLogs(),
    loadArticles(),
    loadSettings(),
    loadFeedFilter(),
    loadPreferences(),
    loadRecommendations()
  ]);
}

// 加载统计数据
async function loadStats() {
  try {
    const stats = await apiRequest('/api/stats');
    document.getElementById('feeds-count').textContent = stats.feeds_count;
    document.getElementById('articles-count').textContent = stats.articles_count;
    
    if (stats.last_fetch_at) {
      const date = new Date(stats.last_fetch_at * 1000);
      const now = new Date();
      const diff = Math.floor((now - date) / 1000 / 60);
      
      if (diff < 60) {
        document.getElementById('last-fetch').textContent = `${diff} 分钟前`;
      } else if (diff < 1440) {
        document.getElementById('last-fetch').textContent = `${Math.floor(diff / 60)} 小时前`;
      } else {
        document.getElementById('last-fetch').textContent = `${Math.floor(diff / 1440)} 天前`;
      }
    }
  } catch (error) {
    console.error('Failed to load stats:', error);
  }
}

// 加载日志
async function loadLogs() {
  try {
    const logs = await apiRequest('/api/logs?limit=50');
    const logsContainer = document.getElementById('logs');
    
    if (logs.length === 0) {
      logsContainer.innerHTML = '<div class="text-gray-500">暂无日志</div>';
      return;
    }

    logsContainer.innerHTML = logs.map(log => {
      const date = new Date(log.created_at * 1000);
      const time = date.toLocaleTimeString('zh-CN');
      const className = log.status === 'success' ? 'log-success' : 
                       log.status === 'error' ? 'log-error' : 'log-info';
      
      return `<div class="${className}">[${time}] ${log.message}</div>`;
    }).join('');

    logsContainer.scrollTop = 0;
  } catch (error) {
    console.error('Failed to load logs:', error);
  }
}

// 加载 feed 筛选列表
async function loadFeedFilter() {
  try {
    const feeds = await apiRequest('/api/feeds');
    const filterSelect = document.getElementById('feed-filter');
    
    filterSelect.innerHTML = '<option value="">全部</option>' + 
      feeds.map(feed => `<option value="${feed.id}">${feed.title}</option>`).join('');
  } catch (error) {
    console.error('Failed to load feed filter:', error);
  }
}

// 筛选文章
async function filterArticles() {
  const feedId = document.getElementById('feed-filter').value;
  await loadArticles(feedId);
}

// 加载文章
async function loadArticles(feedId = '') {
  try {
    const url = feedId ? `/api/articles?limit=50&feed_id=${feedId}` : '/api/articles?limit=50';
    const articles = await apiRequest(url);
    const articlesContainer = document.getElementById('articles');
    
    if (articles.length === 0) {
      articlesContainer.innerHTML = '<div class="text-gray-500">暂无文章</div>';
      return;
    }

    articlesContainer.innerHTML = articles.map(article => {
      const date = new Date(article.pub_date * 1000);
      const dateStr = date.toLocaleDateString('zh-CN');
      const hasContent = article.content && article.content.trim().length > 0;
      
      return `
        <div class="border-b pb-4 hover:bg-gray-50 p-3 rounded cursor-pointer" onclick="viewArticle(${article.id})">
          <h3 class="font-bold text-lg mb-2 text-blue-600 hover:text-blue-800">
            ${article.title}
            ${hasContent ? '<span class="text-xs bg-green-100 text-green-800 px-2 py-1 rounded ml-2">有正文</span>' : ''}
          </h3>
          <p class="text-gray-600 text-sm mb-2">${article.description || '无描述'}</p>
          <div class="flex justify-between text-sm text-gray-500">
            <span>来源: ${article.feed_title || '未知'}</span>
            <span>${dateStr}</span>
          </div>
        </div>
      `;
    }).join('');
  } catch (error) {
    console.error('Failed to load articles:', error);
  }
}

// 查看文章详情
async function viewArticle(articleId) {
  try {
    const article = await apiRequest(`/api/articles/${articleId}`);
    
    document.getElementById('modal-title').textContent = article.title;
    document.getElementById('modal-feed').textContent = article.feed_title || '未知来源';
    
    const date = new Date(article.pub_date * 1000);
    document.getElementById('modal-date').textContent = date.toLocaleString('zh-CN');
    document.getElementById('modal-link').href = article.link;
    
    const contentDiv = document.getElementById('modal-content');
    
    if (article.content && article.content.trim().length > 0) {
      // 有正文，显示正文
      contentDiv.innerHTML = `
        <div class="prose max-w-none">
          ${article.content}
        </div>
      `;
    } else if (article.description && article.description.trim().length > 0) {
      // 只有摘要，显示摘要和跳转提示
      contentDiv.innerHTML = `
        <div class="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
          <p class="text-yellow-800">⚠️ 此文章没有完整正文，仅显示摘要。</p>
        </div>
        <div class="text-gray-700 mb-4">${article.description}</div>
        <a href="${article.link}" target="_blank" class="inline-block bg-blue-500 text-white px-6 py-3 rounded-lg hover:bg-blue-600 transition">
          前往原文查看完整内容 →
        </a>
      `;
    } else {
      // 既没正文也没摘要
      contentDiv.innerHTML = `
        <div class="bg-gray-50 border border-gray-200 rounded-lg p-6 text-center">
          <p class="text-gray-600 mb-4">此文章没有内容预览</p>
          <a href="${article.link}" target="_blank" class="inline-block bg-blue-500 text-white px-6 py-3 rounded-lg hover:bg-blue-600 transition">
            前往原文查看 →
          </a>
        </div>
      `;
    }
    
    document.getElementById('article-modal').classList.remove('hidden');
  } catch (error) {
    alert('加载文章失败：' + error.message);
  }
}

// 关闭文章详情
function closeArticleModal(event) {
  if (event && event.target.id !== 'article-modal') return;
  document.getElementById('article-modal').classList.add('hidden');
}

// 加载设置
async function loadSettings() {
  try {
    const settings = await apiRequest('/api/settings');
    document.getElementById('fetch-interval').value = settings.fetch_interval_hours || 6;
    document.getElementById('max-articles').value = settings.max_articles_per_feed || 20;
  } catch (error) {
    console.error('Failed to load settings:', error);
  }
}

// 保存设置
async function saveSettings() {
  try {
    const fetchInterval = document.getElementById('fetch-interval').value;
    const maxArticles = document.getElementById('max-articles').value;

    await apiRequest('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fetch_interval_hours: fetchInterval,
        max_articles_per_feed: maxArticles
      })
    });

    alert('设置已保存！');
  } catch (error) {
    alert('保存失败：' + error.message);
  }
}

// 切换设置面板
function toggleSettings() {
  const panel = document.getElementById('settings-panel');
  panel.classList.toggle('hidden');
}

// 切换偏好设置面板
function togglePreferences() {
  const panel = document.getElementById('preferences-panel');
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) {
    loadPreferences();
  }
}

// 导入 OPML
async function importOPML() {
  const fileInput = document.getElementById('opml-file');
  const file = fileInput.files[0];
  
  if (!file) return;

  const formData = new FormData();
  formData.append('file', file);

  try {
    const result = await fetch('/api/feeds/import', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${authToken}`
      },
      body: formData
    }).then(r => r.json());

    alert(`成功导入 ${result.imported} 个订阅源（共 ${result.total} 个）`);
    loadData();
  } catch (error) {
    alert('导入失败：' + error.message);
  }

  fileInput.value = '';
}

// 抓取所有 feeds
async function fetchAllFeeds() {
  try {
    await apiRequest('/api/feeds/fetch', { method: 'POST' });
    alert('抓取任务已启动，请查看日志了解进度');
    
    // 立即刷新日志
    setTimeout(() => loadLogs(), 1000);
    setTimeout(() => loadLogs(), 3000);
    setTimeout(() => loadLogs(), 5000);
  } catch (error) {
    alert('启动失败：' + error.message);
  }
}

// 抓取全文内容
async function fetchFulltext() {
  try {
    await apiRequest('/api/fulltext/fetch', { method: 'POST' });
    alert('全文抓取任务已启动，将自动为没有正文的文章抓取完整内容');
    
    // 立即刷新日志
    setTimeout(() => loadLogs(), 1000);
    setTimeout(() => loadLogs(), 3000);
    setTimeout(() => loadLogs(), 5000);
  } catch (error) {
    alert('启动失败：' + error.message);
  }
}

// 清空所有数据（危险操作）
async function clearAllData() {
  const confirmed = confirm('⚠️ 危险操作！\n\n确定要清空所有数据吗？\n这将删除：\n- 所有订阅源（feeds）\n- 所有文章（articles）\n- 所有日志（logs）\n\n此操作不可恢复！');
  
  if (!confirmed) return;

  const doubleConfirm = confirm('⚠️ 最后确认！\n\n真的要删除所有数据吗？\n请再次确认！');
  
  if (!doubleConfirm) return;

  try {
    await apiRequest('/api/clear-all', { method: 'POST' });
    alert('✅ 所有数据已清空！');
    loadData();
  } catch (error) {
    alert('清空失败：' + error.message);
  }
}

// ========== AI 推荐功能 ==========

// 加载用户偏好列表
async function loadPreferences() {
  try {
    const preferences = await apiRequest('/api/preferences');
    const container = document.getElementById('preferences-list');
    
    if (preferences.length === 0) {
      container.innerHTML = '<div class="text-gray-500">暂无偏好</div>';
      return;
    }
    
    container.innerHTML = preferences.map(pref => `
      <div class="flex justify-between items-center p-3 bg-pink-50 rounded-lg">
        <div class="flex-1">
          <p class="text-gray-800">${pref.preference_text}</p>
          <p class="text-xs text-gray-500 mt-1">创建于 ${new Date(pref.created_at * 1000).toLocaleString('zh-CN')}</p>
        </div>
        <button onclick="deletePreference(${pref.id})" class="text-red-500 hover:text-red-700 ml-2">
          删除
        </button>
      </div>
    `).join('');
  } catch (error) {
    console.error('Failed to load preferences:', error);
  }
}

// 添加用户偏好
async function addPreference() {
  const input = document.getElementById('preference-input');
  const text = input.value.trim();
  
  if (!text) {
    alert('请输入偏好描述');
    return;
  }
  
  try {
    await apiRequest('/api/preferences', {
      method: 'POST',
      body: JSON.stringify({ preference_text: text })
    });
    
    input.value = '';
    alert('✅ 偏好已添加！');
    loadPreferences();
  } catch (error) {
    alert('添加失败：' + error.message);
  }
}

// 删除用户偏好
async function deletePreference(id) {
  if (!confirm('确定要删除这个偏好吗？')) return;
  
  try {
    await apiRequest(`/api/preferences/${id}`, { method: 'DELETE' });
    alert('✅ 偏好已删除！');
    loadPreferences();
  } catch (error) {
    alert('删除失败：' + error.message);
  }
}

// 触发 AI 分析
async function triggerAIAnalysis(analyzeAll = false) {
  const batchSize = parseInt(document.getElementById('batch-size')?.value || '20');
  const maxBatches = parseInt(document.getElementById('max-batches')?.value || '50');
  
  if (analyzeAll) {
    const estimatedTime = Math.ceil(maxBatches * 1.5 / 60); // 估算分钟数
    const confirmed = confirm(
      `🔥 批量分析全部文章\n\n` +
      `配置：\n` +
      `- 每批: ${batchSize} 篇\n` +
      `- 最多: ${maxBatches} 批\n` +
      `- 预计: ${estimatedTime} 分钟\n\n` +
      `将分析所有未推荐的文章，确定继续吗？`
    );
    
    if (!confirmed) return;
  }
  
  try {
    await apiRequest('/api/ai/analyze', {
      method: 'POST',
      body: JSON.stringify({
        analyze_all: analyzeAll,
        batch_size: batchSize,
        max_batches: maxBatches
      })
    });
    
    if (analyzeAll) {
      alert('🔥 AI 批量分析已启动！\n\n请查看日志了解实时进度。\n分析完成后会自动显示在推荐列表中。');
      
      // 启动日志轮询
      startLogsPolling();
      
      // 定时刷新推荐
      const refreshInterval = setInterval(() => {
        loadRecommendations();
      }, 10000);
      
      // 2 分钟后停止自动刷新
      setTimeout(() => {
        clearInterval(refreshInterval);
        stopLogsPolling();
      }, 120000);
    } else {
      alert('🚀 AI 分析任务已启动！\n\n请查看日志了解进度，分析完成后刷新推荐列表。');
      
      // 定时刷新日志和推荐
      setTimeout(() => loadLogs(), 2000);
      setTimeout(() => loadLogs(), 5000);
      setTimeout(() => loadLogs(), 10000);
      setTimeout(() => loadRecommendations(), 12000);
    }
  } catch (error) {
    alert('启动失败：' + error.message);
  }
}

// 加载推荐文章
async function loadRecommendations() {
  try {
    const recommendations = await apiRequest('/api/recommendations?status=pending&limit=20');
    const container = document.getElementById('recommendations');
    
    if (recommendations.length === 0) {
      container.innerHTML = '<div class="text-gray-500">暂无推荐，请先设置偏好并运行 AI 分析</div>';
      return;
    }
    
    container.innerHTML = recommendations.map(rec => {
      const date = new Date(rec.pub_date * 1000);
      const dateStr = date.toLocaleDateString('zh-CN');
      const scorePercent = (rec.relevance_score * 100).toFixed(0);
      
      return `
        <div class="border-l-4 border-pink-500 bg-white p-4 rounded-lg hover:shadow-md transition cursor-pointer" onclick="viewArticle(${rec.article_id})">
          <div class="flex justify-between items-start mb-2">
            <h3 class="font-bold text-lg text-blue-600 hover:text-blue-800 flex-1">
              ${rec.title}
            </h3>
            <span class="bg-pink-100 text-pink-800 text-xs px-2 py-1 rounded ml-2">
              ${scorePercent}% 匹配
            </span>
          </div>
          <p class="text-sm text-gray-600 mb-2">${rec.ai_reason}</p>
          <div class="flex justify-between text-xs text-gray-500">
            <span>📌 ${rec.preference_text}</span>
            <span>来源: ${rec.feed_title || '未知'} · ${dateStr}</span>
          </div>
        </div>
      `;
    }).join('');
  } catch (error) {
    console.error('Failed to load recommendations:', error);
  }
}

// 开始轮询日志
function startLogsPolling() {
  if (logsInterval) return;
  logsInterval = setInterval(() => {
    loadLogs();
    loadStats();
  }, 5000);
}

// 停止轮询日志
function stopLogsPolling() {
  if (logsInterval) {
    clearInterval(logsInterval);
    logsInterval = null;
  }
}

// 回车登录
document.addEventListener('DOMContentLoaded', () => {
  const tokenInput = document.getElementById('token-input');
  if (tokenInput) {
    tokenInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        login();
      }
    });
  }
});
