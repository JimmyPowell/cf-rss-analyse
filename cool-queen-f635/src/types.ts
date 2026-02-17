export interface Feed {
  id?: number;
  title: string;
  feed_url: string;
  site_url?: string;
  last_fetched_at?: number;
  fetch_count?: number;
  error_count?: number;
  status?: string;
  created_at?: number;
}

export interface Article {
  id?: number;
  feed_id: number;
  title: string;
  link: string;
  description?: string;
  content?: string;
  author?: string;
  pub_date?: number;
  guid?: string;
  created_at?: number;
}

export interface FetchLog {
  id?: number;
  feed_id?: number;
  status: string;
  message?: string;
  articles_found?: number;
  duration_ms?: number;
  created_at?: number;
}

export interface Setting {
  key: string;
  value: string;
  updated_at?: number;
}

export interface ParsedFeed {
  title: string;
  link?: string;
  articles: ParsedArticle[];
}

export interface ParsedArticle {
  title: string;
  link: string;
  description?: string;
  content?: string;
  author?: string;
  pubDate?: string;
  guid?: string;
}
