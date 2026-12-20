/**
 * /connect — how to get talmud.dev's data into something else. Two ways in:
 * an AI assistant over MCP (the hosted "code mode" server at /mcp), or plain
 * HTTP from your own app or agent (/api/*). Reached from the daf footer and the
 * About page; old #mcp links land here. Same reading layout as /about: one column
 * with marginalia. Content is dev-facing (commands / JSON / code), so it stays
 * in English like the About page.
 *
 * Only say here what is true of the running server. When usage reporting or app
 * registration ships, add them to the "good neighbor" section.
 */

import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';
import { pageHref } from '../lib/routes';
import { readerHref } from './navigate';

const REPO = 'https://github.com/Shaun-Regenbaum/talmud';
const DOCS = `${REPO}/blob/master`;

const MCP_URL = 'https://talmud.dev/mcp';
const API_URL = 'https://talmud.dev/api';

const CLAUDE_CODE_CMD = `claude mcp add --transport http talmud ${MCP_URL}`;

const JSON_CONFIG = `{
  "mcpServers": {
    "talmud": {
      "url": "${MCP_URL}"
    }
  }
}`;

const WORKED_EXAMPLE = `// Run inside the \`execute\` tool. One round trip:
// read everything the daf already has; if it is cold, start
// generation and say so instead of waiting.
async () => {
  const view = await codemode.request({
    method: "GET", path: "/api/daf-view/Sotah/4a",
    query: { generate: "1" },
  });

  if (view.error) return view;
  if (!view.complete) {
    // A whole daf can take several minutes. Return now with
    // what exists and where to look, and let the user ask again.
    return {
      ready: false,
      pieces: view.pieces,
      missing: view.cold,
      generating: view.generating,
      message: view.hint,        // one plain sentence, ready to relay
      readerUrl: view.readerUrl, // the human page, fills in live
      checkUrl: view.checkUrl,   // re-read this next time
    };
  }

  return { ready: true, pieces: view.pieces };
}`;

const PIECE_EXAMPLE = `// Start one piece, then return. Check its URL in a later call.
async () => {
  const run = await codemode.request({
    method: "POST", path: "/api/run",
    body: { tractate: "Berakhot", page: "2a", mark_id: "argument-move" },
  });
  if (run.status === "pending") {
    return {
      ready: false,
      message: run.hint,
      checkUrl: run.checkUrl,
      retryAfterSeconds: run.retryAfterSeconds,
    };
  }
  // Keep error, paused, and skipped responses intact.
  return run;
}`;

const CURL_EXAMPLE = `# Read what exists for one daf. This never starts paid work.
curl -s -H "X-App: my-app" -H "User-Agent: my-app/1.0 (you@example.com)" \\
  ${API_URL}/daf-view/Berakhot/2a`;

const FETCH_EXAMPLE = `// Node, Bun, Deno, a server, or an agent's code tool.
const res = await fetch("${API_URL}/daf-view/Berakhot/2a", {
  headers: { "X-App": "my-app", "User-Agent": "my-app/1.0 (you@example.com)" },
});
const view = await res.json();

if (view.complete) {
  use(view.pieces);
} else {
  // Some notes are not made yet. Do not loop. Read the hint,
  // wait view.retryAfterSeconds, then read view.checkUrl again.
  console.log(view.hint, view.retryAfterSeconds, view.checkUrl);
}`;

const REPORT_EXAMPLE = `# Only if you keep your own copy. Tell me how much you used it.
curl -s -X POST ${API_URL}/usage-report \\
  -H "Content-Type: application/json" \\
  -d '{
    "app": "my-app",
    "period": "2026-11-30",
    "calls": [
      { "route": "/api/daf-view/:tractate/:page", "count": 1200 },
      { "route": "/api/rabbi/:slug", "count": 85 }
    ]
  }'`;

const TOOLS = [
  {
    name: 'search',
    blurb:
      'Query the OpenAPI spec to discover endpoints. Call codemode.spec() and filter it in code. No request leaves the sandbox.',
  },
  {
    name: 'execute',
    blurb:
      'Run an async arrow function that calls codemode.request({ method, path, query, body }). Chain reads inside one function; only the returned value comes back.',
  },
];

const ENDPOINTS: Array<{ path: string; returns: string }> = [
  {
    path: 'GET /api/daf-view/:tractate/:page',
    returns: 'Every cached note for a daf, in one call',
  },
  {
    path: 'GET /api/daf/:tractate/:page',
    returns: 'The segmented text: Gemara, Rashi, Tosafot, in Hebrew and English',
  },
  {
    path: 'GET /api/pesukim/:tractate/:page',
    returns: 'Every verse the daf quotes, with explanations',
  },
  {
    path: 'GET /api/links/:tractate/:page',
    returns: 'What the daf cites, continues, resolves and parallels',
  },
  {
    path: 'GET /api/spine-coverage/:tractate',
    returns: 'Which notes exist for each daf of a tractate',
  },
  { path: 'GET /api/sages-index', returns: 'The registry of sages' },
  { path: 'GET /api/rabbi/:slug', returns: 'One sage' },
  {
    path: 'GET /api/rabbi-observations/:slug',
    returns: 'Every daf a sage appears on, with what was observed',
  },
];

const SECTIONS = [
  { id: 'start', letter: 'א', label: 'Two ways in' },
  { id: 'mcp', letter: 'ב', label: 'An AI assistant' },
  { id: 'api', letter: 'ג', label: 'Your own app' },
  { id: 'cold', letter: 'ד', label: 'Cold pages' },
  { id: 'rules', letter: 'ה', label: 'Being a good neighbor' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

function Margin(props: { id: SectionId }): JSX.Element {
  const s = SECTIONS.find((x) => x.id === props.id);
  return (
    <div class="read-margin">
      <span class="read-letter" lang="he">
        {s?.letter}
      </span>
      {s?.label}
    </div>
  );
}

/** A link to a section of this page. It scrolls there smoothly and leaves the
 *  address alone, so Back leaves the page rather than stepping through sections. */
function ScrollLink(props: { to: SectionId; children: JSX.Element }): JSX.Element {
  return (
    <a
      href={`#${props.to}`}
      onClick={(e) => {
        e.preventDefault();
        document.getElementById(props.to)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }}
    >
      {props.children}
    </a>
  );
}

function CopyButton(props: { text: string }): JSX.Element {
  const [copied, setCopied] = createSignal(false);
  return (
    <button
      type="button"
      class={['read-copy', { 'is-copied': copied() }]}
      onClick={() => {
        navigator.clipboard?.writeText(props.text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          },
          () => {},
        );
      }}
    >
      {copied() ? 'copied' : 'copy'}
    </button>
  );
}

function Code(props: { children: string }): JSX.Element {
  return (
    <div class="read-code">
      <CopyButton text={props.children} />
      <pre>
        <code>{props.children}</code>
      </pre>
    </div>
  );
}

export function ConnectPage(): JSX.Element {
  return (
    <main class="read-page" dir="ltr">
      <header class="read-head">
        <div class="read-margin read-margin-plain">Connect</div>
        <div class="read-head-row">
          <a href={readerHref()} class="read-wordmark">
            Talmud.dev
          </a>
          <nav class="read-nav" aria-label="Site">
            <a href={readerHref()}>Reader</a>
            <a href={pageHref('about')}>About</a>
            <a href={pageHref('howitworks')}>How it works</a>
            <a href={REPO} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
        </div>
      </header>

      <section class="read-sec read-hero">
        <div class="read-margin">
          <span class="read-letter read-letter-big" lang="he">
            תלמוד
          </span>
          {'For assistants '}
          <br />
          and your own apps
        </div>
        <div class="read-col">
          <h1 class="read-title">Use the daf in your own work.</h1>
          <p>
            Everything the reader shows is also available to machines: the text, the notes I make
            from it, the sages, the verses it quotes, and how one daf links to another. It is free
            and needs no key.
          </p>
          <p>
            I built this and I pay for it myself, out of pocket: the servers, and the AI that writes
            the notes. I want it to stay free, so please read the rules at the bottom before you
            build on it.
          </p>
          <p>There are two ways in.</p>
        </div>
      </section>

      <section id="start" class="read-sec">
        <Margin id="start" />
        <div class="read-col">
          <ol class="read-list">
            <li>
              <span class="read-n">1</span>
              <div>
                <div class="read-t">
                  <ScrollLink to="mcp">From an AI assistant</ScrollLink>
                </div>
                <div class="read-d">
                  Add my MCP server to Claude, or any client that speaks MCP. The assistant reads
                  the data itself. Nothing to code.
                </div>
              </div>
            </li>
            <li>
              <span class="read-n">2</span>
              <div>
                <div class="read-t">
                  <ScrollLink to="api">From your own app or agent</ScrollLink>
                </div>
                <div class="read-d">
                  Call the HTTP API from a server, a script, or an agent's code tool. You get JSON
                  back.
                </div>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <section id="mcp" class="read-sec">
        <Margin id="mcp" />
        <div class="read-col">
          <h2>From an AI assistant</h2>
          <p>
            The server uses Cloudflare's <strong>code mode</strong>. Instead of dozens of separate
            tools, there are two, and the assistant writes small snippets that call the API and
            chain the results in one round trip.
          </p>
          <h3>Endpoint</h3>
          <Code>{MCP_URL}</Code>
          <h3>Add it to Claude Code</h3>
          <Code>{CLAUDE_CODE_CMD}</Code>
          <h3>Other MCP clients</h3>
          <p>
            Choose Streamable HTTP and enter the endpoint URL. Clients that accept the following
            JSON format can use it; other clients have their own settings:
          </p>
          <Code>{JSON_CONFIG}</Code>
          <p>
            Use a client that supports the initialization handshake, including protocol version{' '}
            <code>2025-11-25</code>. Newer clients must allow fallback to that protocol. The server
            does not yet support the <code>2026-07-28</code> discovery protocol.
          </p>
          <h3>The two tools</h3>
          <ol class="read-list">
            <For each={TOOLS}>
              {(tool, i) => (
                <li>
                  <span class="read-n">{i() + 1}</span>
                  <div>
                    <div class="read-t">
                      <code>{tool.name}</code>
                    </div>
                    <div class="read-d">{tool.blurb}</div>
                  </div>
                </li>
              )}
            </For>
          </ol>
          <h3>A first request</h3>
          <p>
            Start with{' '}
            <code>GET /api/daf-view/&#123;tractate&#125;/&#123;page&#125;?generate=1</code>: one
            call returns the cached notes and asks to generate missing pieces. Check the response:
            generation may be paused or unavailable.
          </p>
          <Code>{WORKED_EXAMPLE}</Code>
        </div>
      </section>

      <section id="api" class="read-sec">
        <Margin id="api" />
        <div class="read-col">
          <h2>From your own app or agent</h2>
          <p>
            The base address is <code>{API_URL}</code>. Reading is open: no key, no sign-up. Every
            response is JSON.
          </p>
          <p>
            The API does not send CORS headers, so call it from a server, a script, or an agent, not
            from browser code on another site.
          </p>
          <h3>Read a daf</h3>
          <Code>{CURL_EXAMPLE}</Code>
          <Code>{FETCH_EXAMPLE}</Code>
          <p>
            Send your app's name in an <code>X-App</code> header, and a way to reach you in the{' '}
            <code>User-Agent</code>, as above. That is how I tell your app apart from everyone
            else's. The name can use letters, digits, dot, dash, underscore and space, up to 40
            characters.
          </p>
          <h3>The endpoints most people need</h3>
          <ol class="read-list">
            <For each={ENDPOINTS}>
              {(e, i) => (
                <li>
                  <span class="read-n">{i() + 1}</span>
                  <div>
                    <div class="read-t">
                      <code>{e.path}</code>
                    </div>
                    <div class="read-d">{e.returns}</div>
                  </div>
                </li>
              )}
            </For>
          </ol>
          <p>
            The full list, with the shape of every response, is in the{' '}
            <a href={`${DOCS}/docs/mcp.md`} target="_blank" rel="noreferrer">
              MCP and API guide
            </a>
            . An assistant can also read it live through the <code>search</code> tool above.
          </p>
        </div>
      </section>

      <section id="cold" class="read-sec">
        <Margin id="cold" />
        <div class="read-col">
          <p>
            Generated notes are cached for later readers. A page with missing notes is
            <em> cold</em>. Generating a whole daf can take several minutes, and an individual piece
            can also take longer than one tool call. A partial <code>daf-view</code> says{' '}
            <code>complete: false</code> and lists missing pieces in <code>cold</code>. Read{' '}
            <code>generating</code> before saying work has started. The <code>hint</code> explains
            the current state. Use <code>checkUrl</code> for a later read and <code>readerUrl</code>{' '}
            to open the page.
          </p>
          <p>
            Each MCP <code>execute</code> call has a 90-second limit. Return the cached notes and
            the follow-up URL without polling inside the script. This applies to a single piece too:
          </p>
          <Code>{PIECE_EXAMPLE}</Code>
          <p>
            Under the hood a daf page is text plus <em>marks</em> (structural extractors whose{' '}
            <code>excerpt</code>s are the anchors) and <em>enrichments</em> (LLM passes on a mark
            instance). Both run through <code>POST /api/run</code>. Starting generation depends on
            available credit and spending limits. A paused, skipped, or error response does not mean
            work is running. Custom prompts, model overrides, and maintenance operations require
            maintainer access.
          </p>
        </div>
      </section>

      <section id="rules" class="read-sec">
        <Margin id="rules" />
        <div class="read-col">
          <h2>Being a good neighbor</h2>
          <p>
            I pay for all of this myself. These rules are how I keep it running for everyone. They
            are the same whether a person or an agent is calling.
          </p>
          <ol class="read-list">
            <li>
              <span class="read-n">1</span>
              <div>
                <div class="read-t">Ask me. Please do not keep your own copy.</div>
                <div class="read-d">
                  Reading is cheap for me, because warm pages are served from Cloudflare's edge.
                  Each call you make also shows me what people use, which decides what I build next.
                  A copy of my data shows me nothing. If you do keep a copy, that is fine: tell me
                  how much you use it, as described under rule 3.
                </div>
              </div>
            </li>
            <li>
              <span class="read-n">2</span>
              <div>
                <div class="read-t">Name your app.</div>
                <div class="read-d">
                  Send <code>X-App: my-app</code> and a <code>User-Agent</code> like{' '}
                  <code>my-app/1.0 (you@example.com)</code>. I record them, so your calls are
                  counted as yours, and I can write to you if something goes wrong.
                </div>
              </div>
            </li>
            <li>
              <span class="read-n">3</span>
              <div>
                <div class="read-t">If you keep a copy, tell me how much you use it.</div>
                <div class="read-d">
                  Send a short report now and then to <code>POST /api/usage-report</code>: your app
                  name, a period, and how many times you used each kind of page. No key needed. I
                  show these next to my own counts and mark them as reported by you.
                  <Code>{REPORT_EXAMPLE}</Code>
                </div>
              </div>
            </li>
            <li>
              <span class="read-n">4</span>
              <div>
                <div class="read-t">Read first. Generate only on purpose.</div>
                <div class="read-d">
                  A plain <code>GET</code> reads what exists and never starts paid work.{' '}
                  <code>?generate=1</code> and <code>POST /api/run</code> can. Do not use them in a
                  loop over many pages.
                </div>
              </div>
            </li>
            <li>
              <span class="read-n">5</span>
              <div>
                <div class="read-t">Go one at a time, and do not hammer.</div>
                <div class="read-d">
                  A few requests a second is plenty. I limit each address to about 300 requests a
                  minute, and to 20 a minute for anything that can start AI generation. Right now
                  going over is only logged. Later I will start refusing with a <code>429</code> and
                  a <code>Retry-After</code> header. Wait that long when you see one, and wait for{' '}
                  <code>retryAfterSeconds</code> when a response carries it. If you want much of the
                  corpus, such as all of one tractate, fetch it slowly over hours, and tell me first
                  by{' '}
                  <a href={`${REPO}/issues`} target="_blank" rel="noreferrer">
                    opening an issue
                  </a>
                  .
                </div>
              </div>
            </li>
            <li>
              <span class="read-n">6</span>
              <div>
                <div class="read-t">Say where it came from.</div>
                <div class="read-d">
                  Notes are AI-made. If you show them, mark them as AI-generated and link back to
                  the daf on talmud.dev. A link back is the only thing I ask in return.
                </div>
              </div>
            </li>
          </ol>
          <p>
            The code and the data model are open source under the MIT licence. Read, copy and change
            them in{' '}
            <a href={REPO} target="_blank" rel="noreferrer">
              the repository
            </a>
            .
          </p>
        </div>
      </section>
    </main>
  );
}
