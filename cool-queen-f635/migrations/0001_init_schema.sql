-- Migration number: 0001 	 2026-02-17T08:59:33.291Z

-- 启用 WAL 模式，允许读写并发，避免阻塞
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;

-- feeds 表：存储 RSS 订阅源
CREATE TABLE feeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  feed_url TEXT UNIQUE NOT NULL,
  site_url TEXT,
  last_fetched_at INTEGER,
  fetch_count INTEGER DEFAULT 0,
  error_count INTEGER DEFAULT 0,
  status TEXT DEFAULT 'active',
  created_at INTEGER NOT NULL
);

-- articles 表：存储文章
CREATE TABLE articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feed_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  link TEXT UNIQUE NOT NULL,
  description TEXT,
  content TEXT,
  author TEXT,
  pub_date INTEGER,
  guid TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (feed_id) REFERENCES feeds(id)
);

-- fetch_logs 表：抓取日志
CREATE TABLE fetch_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feed_id INTEGER,
  status TEXT NOT NULL,
  message TEXT,
  articles_found INTEGER DEFAULT 0,
  duration_ms INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (feed_id) REFERENCES feeds(id)
);

-- settings 表：存储系统配置
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 插入默认配置
INSERT INTO settings (key, value, updated_at) VALUES 
  ('fetch_interval_hours', '6', strftime('%s', 'now')),
  ('max_articles_per_feed', '20', strftime('%s', 'now'));

-- 创建索引以提升查询性能
CREATE INDEX idx_articles_feed_id ON articles(feed_id);
CREATE INDEX idx_articles_pub_date ON articles(pub_date DESC);
CREATE INDEX idx_fetch_logs_created_at ON fetch_logs(created_at DESC);
CREATE INDEX idx_feeds_status ON feeds(status);
