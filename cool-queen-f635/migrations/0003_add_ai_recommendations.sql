-- Migration number: 0003 	 2026-02-17T11:13:00.000Z

-- 用户偏好表：存储用户的兴趣偏好（自然语言描述）
CREATE TABLE user_preferences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  preference_text TEXT NOT NULL,
  keywords TEXT,
  active INTEGER DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 推荐文章表：存储 AI 分析后的推荐结果
CREATE TABLE recommended_articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id INTEGER NOT NULL,
  preference_id INTEGER,
  relevance_score REAL,
  ai_reason TEXT,
  status TEXT DEFAULT 'pending',
  recommended_at INTEGER NOT NULL,
  FOREIGN KEY (article_id) REFERENCES articles(id),
  FOREIGN KEY (preference_id) REFERENCES user_preferences(id)
);

-- AI 分析缓存表：缓存文章的 AI 分析结果
CREATE TABLE ai_analysis_cache (
  article_id INTEGER PRIMARY KEY,
  summary TEXT,
  tags TEXT,
  language TEXT,
  analyzed_at INTEGER NOT NULL,
  FOREIGN KEY (article_id) REFERENCES articles(id)
);

-- 创建索引
CREATE INDEX idx_recommended_articles_article_id ON recommended_articles(article_id);
CREATE INDEX idx_recommended_articles_status ON recommended_articles(status);
CREATE INDEX idx_recommended_articles_score ON recommended_articles(relevance_score DESC);
CREATE INDEX idx_user_preferences_active ON user_preferences(active);
