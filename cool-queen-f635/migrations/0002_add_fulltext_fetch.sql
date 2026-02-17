-- Migration number: 0002 	 2026-02-17T10:51:00.000Z

-- 添加全文抓取状态字段
ALTER TABLE articles ADD COLUMN fulltext_fetched INTEGER DEFAULT 0;
ALTER TABLE articles ADD COLUMN fulltext_fetch_attempts INTEGER DEFAULT 0;
ALTER TABLE articles ADD COLUMN fulltext_fetch_error TEXT;
ALTER TABLE articles ADD COLUMN fulltext_fetched_at INTEGER;

-- 创建索引以提升查询性能
CREATE INDEX idx_articles_fulltext_fetched ON articles(fulltext_fetched);
