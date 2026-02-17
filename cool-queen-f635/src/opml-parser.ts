import { XMLParser } from 'fast-xml-parser';
import type { Feed } from './types';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_'
});

export function parseOPML(opmlContent: string): Feed[] {
  const parsed = parser.parse(opmlContent);
  const feeds: Feed[] = [];

  if (!parsed.opml?.body?.outline) {
    throw new Error('Invalid OPML format');
  }

  const processOutline = (outline: any) => {
    if (outline['@_xmlUrl']) {
      feeds.push({
        title: outline['@_title'] || outline['@_text'] || 'Untitled Feed',
        feed_url: outline['@_xmlUrl'],
        site_url: outline['@_htmlUrl'] || '',
        status: 'active',
        fetch_count: 0,
        error_count: 0
      });
    }

    if (outline.outline) {
      const children = Array.isArray(outline.outline) ? outline.outline : [outline.outline];
      children.forEach(processOutline);
    }
  };

  const outlines = Array.isArray(parsed.opml.body.outline)
    ? parsed.opml.body.outline
    : [parsed.opml.body.outline];

  outlines.forEach(processOutline);

  return feeds;
}
