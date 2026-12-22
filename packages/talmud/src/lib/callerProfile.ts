/**
 * How the Analytics page presents one row of "Who calls the API": a plain
 * name, a one-line description of what kind of caller it is, and the home
 * domain to fetch a logo for.
 *
 * Nothing here guesses who a caller is. It only says what is already known in
 * plainer words: that "curl" is a command-line tool, that "yisouspider" is a
 * search engine's crawler, that a caller named itself. A caller the lists do
 * not know keeps its own name and gets the description of its kind.
 */

/** The kinds of description. Each has one sentence on the page. */
export type CallerWhat =
  | 'site'
  | 'privateSite'
  | 'browser'
  | 'ownJob'
  | 'app'
  | 'named'
  | 'assistant'
  | 'crawler'
  | 'aiCrawler'
  | 'linkPreview'
  | 'tool'
  | 'silent';

export interface CallerProfile {
  /** The name to show. Absent when the page should use its own words for the
   *  kind (a browser with no site on record, a private page, no name). */
  title?: string;
  what: CallerWhat;
  /** Home domain, for a logo. Set only from the lists in this file, and for
   *  a website on record. A name a caller merely claims (in X-App or its
   *  User-Agent) never chooses an image for the page. */
  domain?: string;
}

interface Known {
  title: string;
  domain?: string;
}

/** Tools that say what made the call, not which app. Keyed by the client
 *  family the worker records (uaFamily). */
const TOOLS: Record<string, Known> = {
  curl: { title: 'curl', domain: 'curl.se' },
  wget: { title: 'Wget', domain: 'gnu.org' },
  httpie: { title: 'HTTPie', domain: 'httpie.io' },
  node: { title: 'Node.js', domain: 'nodejs.org' },
  undici: { title: 'Node.js (undici)', domain: 'nodejs.org' },
  axios: { title: 'axios', domain: 'axios-http.com' },
  bun: { title: 'Bun', domain: 'bun.sh' },
  deno: { title: 'Deno', domain: 'deno.com' },
  'python-requests': { title: 'Python (requests)', domain: 'python.org' },
  'python-httpx': { title: 'Python (httpx)', domain: 'python.org' },
  aiohttp: { title: 'Python (aiohttp)', domain: 'python.org' },
  'go-http-client': { title: 'Go', domain: 'go.dev' },
  java: { title: 'Java', domain: 'java.com' },
  okhttp: { title: 'OkHttp (Android or Java)' },
  dalvik: { title: 'Android app', domain: 'android.com' },
  postmanruntime: { title: 'Postman', domain: 'postman.com' },
  insomnia: { title: 'Insomnia', domain: 'insomnia.rest' },
  other: { title: 'Other tools' },
};

/** Programs that name themselves and are widely known. */
const NAMED: Record<string, Known & { what: CallerWhat }> = {
  // Search engines reading the site for their index.
  googlebot: { title: 'Googlebot', domain: 'google.com', what: 'crawler' },
  bingbot: { title: 'Bingbot', domain: 'bing.com', what: 'crawler' },
  duckduckbot: { title: 'DuckDuckBot', domain: 'duckduckgo.com', what: 'crawler' },
  applebot: { title: 'Applebot', domain: 'apple.com', what: 'crawler' },
  baiduspider: { title: 'Baidu spider', domain: 'baidu.com', what: 'crawler' },
  yandexbot: { title: 'YandexBot', domain: 'yandex.com', what: 'crawler' },
  yisouspider: { title: 'Yisou spider (Shenma search)', domain: 'sm.cn', what: 'crawler' },
  sogou: { title: 'Sogou spider', domain: 'sogou.com', what: 'crawler' },
  petalbot: { title: 'PetalBot', domain: 'petalsearch.com', what: 'crawler' },
  ahrefsbot: { title: 'AhrefsBot', domain: 'ahrefs.com', what: 'crawler' },
  semrushbot: { title: 'SemrushBot', domain: 'semrush.com', what: 'crawler' },
  // AI companies reading the site, for training or to answer a question.
  gptbot: { title: 'GPTBot', domain: 'openai.com', what: 'aiCrawler' },
  'oai-searchbot': { title: 'OAI-SearchBot', domain: 'openai.com', what: 'aiCrawler' },
  'chatgpt-user': { title: 'ChatGPT', domain: 'openai.com', what: 'assistant' },
  claudebot: { title: 'ClaudeBot', domain: 'anthropic.com', what: 'aiCrawler' },
  'anthropic-ai': { title: 'Anthropic crawler', domain: 'anthropic.com', what: 'aiCrawler' },
  'claude-user': { title: 'Claude', domain: 'anthropic.com', what: 'assistant' },
  'claude-code': { title: 'Claude Code', domain: 'anthropic.com', what: 'assistant' },
  perplexitybot: { title: 'PerplexityBot', domain: 'perplexity.ai', what: 'aiCrawler' },
  'perplexity-user': { title: 'Perplexity', domain: 'perplexity.ai', what: 'assistant' },
  bytespider: { title: 'Bytespider', domain: 'bytedance.com', what: 'aiCrawler' },
  ccbot: { title: 'Common Crawl', domain: 'commoncrawl.org', what: 'aiCrawler' },
  amazonbot: { title: 'Amazonbot', domain: 'amazon.com', what: 'aiCrawler' },
  'meta-externalagent': { title: 'Meta crawler', domain: 'meta.com', what: 'aiCrawler' },
  // Apps that fetch a page to show a preview of a shared link.
  facebookexternalhit: {
    title: 'Facebook link preview',
    domain: 'facebook.com',
    what: 'linkPreview',
  },
  twitterbot: { title: 'X link preview', domain: 'x.com', what: 'linkPreview' },
  slackbot: { title: 'Slack link preview', domain: 'slack.com', what: 'linkPreview' },
  'slackbot-linkexpanding': {
    title: 'Slack link preview',
    domain: 'slack.com',
    what: 'linkPreview',
  },
  discordbot: { title: 'Discord link preview', domain: 'discord.com', what: 'linkPreview' },
  telegrambot: { title: 'Telegram link preview', domain: 'telegram.org', what: 'linkPreview' },
  whatsapp: { title: 'WhatsApp link preview', domain: 'whatsapp.com', what: 'linkPreview' },
  linkedinbot: { title: 'LinkedIn link preview', domain: 'linkedin.com', what: 'linkPreview' },
};

/** Whose network an AI assistant's calls came from, by the label the worker
 *  gives them ("AI assistant (Anthropic network)"). */
const ASSISTANT_DOMAINS: Array<[RegExp, string]> = [
  [/anthropic/i, 'anthropic.com'],
  [/openai/i, 'openai.com'],
  [/perplexity/i, 'perplexity.ai'],
];

/** What the worker records for a page on a private network or someone's own
 *  machine (PRIVATE_SITE in @corpus/core/telemetry/surface). */
const PRIVATE_SITE = 'private';

export function callerProfile(caller: { label: string; kind: string }): CallerProfile {
  const key = caller.label.toLowerCase();
  switch (caller.kind) {
    case 'site':
      // The worker keeps only a public website's name, so it is safe to show
      // and to fetch an icon for.
      return key === PRIVATE_SITE
        ? { what: 'privateSite' }
        : { title: caller.label, what: 'site', domain: key };
    case 'browser':
      return { what: 'browser' };
    case 'silent':
      return { what: 'silent' };
    case 'internal':
      return { title: caller.label, what: 'ownJob' };
    case 'assistant':
      return {
        title: caller.label,
        what: 'assistant',
        domain: ASSISTANT_DOMAINS.find(([owner]) => owner.test(caller.label))?.[1],
      };
    case 'unlabeled': {
      // The worker labels these "<tool> (unnamed)".
      const tool = TOOLS[key.replace(/ \(unnamed\)$/, '')];
      return tool ? { ...tool, what: 'tool' } : { title: caller.label, what: 'tool' };
    }
    case 'declared':
      return { title: caller.label, what: 'app' };
    default: {
      const known =
        NAMED[key] ?? (TOOLS[key] ? { ...TOOLS[key], what: 'tool' as const } : undefined);
      return known ?? { title: caller.label, what: 'named' };
    }
  }
}

/** Where a logo for a domain comes from: DuckDuckGo's icon service, which
 *  serves a site's own favicon and sets no cookie. */
export function logoUrl(domain: string): string {
  return `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`;
}

/** Companies whose networks go by several registered names. "Cloudflare
 *  London, LLC" and "Cloudflare, Inc." are one company to a reader. A name is
 *  matched by how it starts, so another firm that only contains the word
 *  ("Apple Bank", "AzureWave") keeps its own name. */
const NETWORK_BRANDS: Array<[RegExp, string]> = [
  [/^cloudflare\b/i, 'Cloudflare'],
  [/^amazon(?:\.com\b|,| technologies\b| data services\b| web services\b|$)/i, 'Amazon'],
  [/^google\b/i, 'Google'],
  [/^microsoft\b/i, 'Microsoft'],
  [/^anthropic\b/i, 'Anthropic'],
  [/^openai\b/i, 'OpenAI'],
  [/^perplexity\b/i, 'Perplexity'],
  [/^hetzner\b/i, 'Hetzner'],
  [/^digitalocean\b/i, 'DigitalOcean'],
  [/^ovh\b/i, 'OVH'],
  [/^(?:linode|akamai)\b/i, 'Akamai'],
  [/^oracle\b/i, 'Oracle'],
  [/^verizon\b/i, 'Verizon'],
  [/^comcast\b/i, 'Comcast'],
  [/^at&t\b/i, 'AT&T'],
  [/^fastly\b/i, 'Fastly'],
  [/^vercel\b/i, 'Vercel'],
  [/^github\b/i, 'GitHub'],
  [/^apple,? inc\b/i, 'Apple'],
];

/** What a company calls its legal self: dropped from a network's name. */
const LEGAL_ENDING =
  /[,.]?\s+(?:llc|l\.l\.c\.|inc|incorporated|ltd|limited|gmbh|pbc|corp|corporation|co|s\.a\.|sas|b\.v\.|ag|plc)\.?$/i;

/** A network owner's name as a reader would say it. A company the list
 *  above does not know keeps its own name without the legal ending. */
export function shortNetwork(name: string): string {
  const brand = NETWORK_BRANDS.find(([pattern]) => pattern.test(name));
  if (brand) return brand[1];
  const plain = name.replace(LEGAL_ENDING, '').trim() || name;
  // A registry handle in capitals ("BROADBAND-CABLES") reads as shouting.
  // Short ones are left alone: they are usually initials.
  return /^[A-Z0-9][A-Z0-9 _-]{5,}$/.test(plain)
    ? plain
        .toLowerCase()
        .replace(/(^|[ _-])([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase())
    : plain;
}

/** The networks a caller came from, each company once, in the order given. */
export function shortNetworks(names: readonly string[]): string[] {
  return [...new Set(names.map(shortNetwork))];
}
