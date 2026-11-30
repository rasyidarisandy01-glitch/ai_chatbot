import { NextRequest, NextResponse } from 'next/server';
import { normalizeWebSearchResults } from '@/lib/webSearch';

interface TavilySearchResponse {
  results?: Array<{
    title?: string;
    url?: string;
    content?: string;
  }>;
}

interface DuckDuckGoInstantAnswer {
  AbstractText?: string;
  AbstractURL?: string;
  Heading?: string;
  RelatedTopics?: Array<
    | {
        Text?: string;
        FirstURL?: string;
        Topics?: Array<{ Text?: string; FirstURL?: string }>;
      }
    | undefined
  >;
}

type SearchResult = { title: string; uri: string; snippet: string };

function decodeHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, code: string) => decodeCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      decodeCodePoint(parseInt(code, 16))
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeCodePoint(codePoint: number): string {
  return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : '';
}

function resolveSearchUri(href: string, baseUrl: string): string | null {
  const decodedHref = decodeHtml(href);
  try {
    const url = new URL(decodedHref, baseUrl);
    const destination = url.searchParams.get('uddg');
    const resolved = destination ? new URL(destination) : url;
    if (resolved.hostname.endsWith('duckduckgo.com')) return null;
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function parseDuckDuckGoResults(html: string, baseUrl: string) {
  const snippets = Array.from(
    html.matchAll(
      /<(?:a|div|td)[^>]*class=["'][^"']*(?:result__snippet|result-snippet)[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|td)>/gi
    ),
    (match) => decodeHtml(match[1])
  );
  const results: Array<{ title: string; uri: string; snippet: string }> = [];
  const links = html.matchAll(
    /<a\b([^>]*\bclass=["'][^"']*(?:result-link|result__a)[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi
  );

  for (const match of links) {
    const href = match[1].match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    const uri = resolveSearchUri(href, baseUrl);
    const title = decodeHtml(match[2]);
    if (!uri || !title) continue;
    results.push({
      title,
      uri,
      snippet: snippets[results.length] ?? '',
    });
    if (results.length === 5) break;
  }

  return normalizeWebSearchResults(results);
}

async function searchTavily(query: string, apiKey: string) {
  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: 5,
      search_depth: 'basic',
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`Tavily search returned status ${response.status}.`);
  }
  const data = (await response.json()) as TavilySearchResponse;
  return normalizeWebSearchResults(
    data.results?.map((result) => ({
      title: result.title,
      uri: result.url,
      snippet: result.content,
    }))
  );
}

async function searchDuckDuckGoLite(query: string): Promise<SearchResult[]> {
  const baseUrl = 'https://lite.duckduckgo.com/lite/';
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    body: `q=${encodeURIComponent(query)}`,
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`DuckDuckGo Lite returned status ${response.status}.`);
  }
  return parseDuckDuckGoResults(await response.text(), baseUrl);
}

async function searchDuckDuckGoInstantAnswer(
  query: string
): Promise<SearchResult[]> {
  const url = new URL('https://api.duckduckgo.com/');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('no_html', '1');
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`DuckDuckGo Instant Answer returned status ${response.status}.`);
  }

  const data = (await response.json()) as DuckDuckGoInstantAnswer;
  const results: SearchResult[] = [];
  if (data.AbstractText?.trim() && data.AbstractURL?.trim()) {
    results.push({
      title: data.Heading?.trim() || 'DuckDuckGo result',
      uri: data.AbstractURL,
      snippet: data.AbstractText,
    });
  }

  for (const topic of data.RelatedTopics ?? []) {
    const candidates = topic?.Topics ?? [topic];
    for (const result of candidates) {
      if (!result?.Text?.trim() || !result.FirstURL?.trim()) continue;
      const title = result.Text.split(' - ')[0].trim() || 'DuckDuckGo result';
      results.push({
        title,
        uri: result.FirstURL,
        snippet: result.Text,
      });
      if (results.length >= 5) return normalizeWebSearchResults(results);
    }
  }
  return normalizeWebSearchResults(results);
}

async function searchWikipedia(query: string): Promise<SearchResult[]> {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.searchParams.set('action', 'opensearch');
  url.searchParams.set('search', query);
  url.searchParams.set('limit', '5');
  url.searchParams.set('format', 'json');
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'NyxAIChat/1.0 (web search)',
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`Wikipedia search returned status ${response.status}.`);
  }

  const data = (await response.json()) as [
    string,
    string[],
    string[],
    string[],
  ];
  const titles = data[1] ?? [];
  const descriptions = data[2] ?? [];
  const urls = data[3] ?? [];
  return normalizeWebSearchResults(
    titles.map((title, index) => ({
      title,
      uri: urls[index],
      snippet: descriptions[index] ?? '',
    }))
  );
}

async function searchFreeJsonFallback(query: string): Promise<SearchResult[]> {
  const results = await Promise.allSettled([
    searchDuckDuckGoInstantAnswer(query),
    searchWikipedia(query),
  ]);
  return normalizeWebSearchResults(
    results.flatMap((result) =>
      result.status === 'fulfilled' ? result.value : []
    )
  );
}

export async function POST(req: NextRequest) {
  let body: { query?: unknown };
  try {
    body = (await req.json()) as { query?: unknown };
  } catch {
    return NextResponse.json({
      results: [],
      warning: 'The search request was invalid; continuing without web results.',
    });
  }

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (!query || query.length > 500) {
    return NextResponse.json({
      results: [],
      warning: 'A valid search query is required; continuing without web results.',
      date: new Date().toISOString().slice(0, 10),
    });
  }

  const apiKey =
    req.headers.get('x-tavily-api-key')?.trim() ||
    process.env.TAVILY_API_KEY?.trim();

  const warnings: string[] = [];
  if (apiKey) {
    try {
      const results = await searchTavily(query, apiKey);
      if (results.length > 0) {
        return NextResponse.json({
          results,
          date: new Date().toISOString().slice(0, 10),
        });
      }
      warnings.push('Tavily returned no results.');
    } catch {
      warnings.push('Tavily was unavailable; tried free search providers.');
    }
  }

  try {
    const results = await searchDuckDuckGoLite(query);
    if (results.length > 0) {
      return NextResponse.json({
        results,
        ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
        date: new Date().toISOString().slice(0, 10),
      });
    }
    warnings.push('DuckDuckGo Lite returned no results.');
  } catch {
    warnings.push('DuckDuckGo Lite was unavailable; tried JSON search providers.');
  }

  try {
    const results = await searchFreeJsonFallback(query);
    if (results.length === 0) warnings.push('No web results were found.');
    return NextResponse.json({
      results,
      ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
      date: new Date().toISOString().slice(0, 10),
    });
  } catch (error) {
    console.error('Web search fallback failed:', error);
    return NextResponse.json({
      results: [],
      warning: 'Web search is temporarily unavailable; continuing without web results.',
      date: new Date().toISOString().slice(0, 10),
    });
  }
}

export async function GET() {
  return NextResponse.json(
    { tavilyConfigured: Boolean(process.env.TAVILY_API_KEY?.trim()) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
