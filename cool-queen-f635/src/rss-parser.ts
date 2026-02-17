import { XMLParser } from 'fast-xml-parser';
import type { ParsedFeed, ParsedArticle } from './types';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_'
});

export async function fetchAndParseFeed(feedUrl: string): Promise<ParsedFeed> {
  const response = await fetch(feedUrl, {
    headers: {
      'User-Agent': 'RSS-Aggregator/1.0'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch feed: ${response.status} ${response.statusText}`);
  }

  const xmlText = await response.text();
  const parsed = parser.parse(xmlText);

  if (parsed.rss) {
    return parseRSS(parsed.rss);
  } else if (parsed.feed) {
    return parseAtom(parsed.feed);
  } else {
    throw new Error('Unknown feed format');
  }
}

function parseRSS(rss: any): ParsedFeed {
  const channel = rss.channel;
  const items = Array.isArray(channel.item) ? channel.item : [channel.item].filter(Boolean);

  return {
    title: channel.title || 'Untitled Feed',
    link: channel.link,
    articles: items.map((item: any) => ({
      title: item.title || 'Untitled',
      link: item.link || item.guid?.['#text'] || item.guid || '',
      description: item.description || item.summary || '',
      content: item['content:encoded'] || item.content || '',
      author: item.author || item['dc:creator'] || '',
      pubDate: item.pubDate || item.published || '',
      guid: item.guid?.['#text'] || item.guid || item.link || ''
    }))
  };
}

function parseAtom(feed: any): ParsedFeed {
  const entries = Array.isArray(feed.entry) ? feed.entry : [feed.entry].filter(Boolean);

  return {
    title: feed.title?.['#text'] || feed.title || 'Untitled Feed',
    link: feed.link?.['@_href'] || feed.link || '',
    articles: entries.map((entry: any) => {
      const link = Array.isArray(entry.link)
        ? entry.link.find((l: any) => l['@_rel'] === 'alternate')?.['@_href'] || entry.link[0]?.['@_href']
        : entry.link?.['@_href'] || entry.link || '';

      return {
        title: entry.title?.['#text'] || entry.title || 'Untitled',
        link,
        description: entry.summary?.['#text'] || entry.summary || '',
        content: entry.content?.['#text'] || entry.content || '',
        author: entry.author?.name || entry.author || '',
        pubDate: entry.published || entry.updated || '',
        guid: entry.id || link
      };
    })
  };
}

export function parseDateToTimestamp(dateStr: string): number {
  if (!dateStr) return Date.now();
  const timestamp = Date.parse(dateStr);
  return isNaN(timestamp) ? Date.now() : timestamp;
}
