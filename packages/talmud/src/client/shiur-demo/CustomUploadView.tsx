/**
 * Custom Source Sheet / Text & Audio Upload view for demo.talmud.dev.
 *
 * Lets a user:
 *   1. Upload a text or source sheet file (.txt, .md, .html, .json), OR
 *   2. Paste any Hebrew, Aramaic, English, or mixed text, OR
 *   3. Load any Sefaria ref directly (with optional Rashi),
 *   + optionally attach a local audio file (.mp3/.wav/.m4a) to follow live,
 *   then jump straight into Live Mic ("My Voice") or Live Audio tracking!
 */

import { createSignal, Show } from 'solid-js';
import type { DemoDocument, DemoItemPayload, DemoSegment } from './catalogTypes';
import { IconArrowLeft, IconMic, IconPlay } from './icons';

const HE_RE = /[\u0590-\u05ff]/;

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCustomDocument(title: string, rawText: string): DemoDocument {
  const blocks = rawText
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  const lines =
    blocks.length >= 2
      ? blocks
      : rawText
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
  const heCount = (rawText.match(/[\u0590-\u05ff]/g) ?? []).length;
  const language = heCount > rawText.length * 0.15 ? 'he' : 'en';

  const segments: DemoSegment[] = lines.map((text, idx) => ({
    id: `custom:${idx + 1}`,
    order: idx,
    ref: `${title} ${idx + 1}`,
    text,
    role: 'main',
  }));

  return {
    id: 'custom-doc',
    title,
    sourceKind: 'custom-upload',
    language,
    segments,
  };
}

function flattenSefariaArray(val: unknown): string[] {
  if (typeof val === 'string') return [stripHtmlTags(val)];
  if (Array.isArray(val)) return val.flatMap(flattenSefariaArray);
  return [];
}

async function fetchSefariaDocument(ref: string, includeRashi: boolean): Promise<DemoDocument[]> {
  const fetchOne = async (r: string, role: 'main' | 'commentary'): Promise<DemoDocument | null> => {
    const url = `https://www.sefaria.org/api/v3/texts/${encodeURIComponent(r)}?version=hebrew&version=english`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      ref?: string;
      versions?: Array<{ language?: string; text?: unknown }>;
    };
    const heVer = data.versions?.find((v) => v.language === 'he');
    const enVer = data.versions?.find((v) => v.language === 'en');
    const heLines = flattenSefariaArray(heVer?.text ?? []).filter(Boolean);
    const enLines = flattenSefariaArray(enVer?.text ?? []);
    const primary = heLines.length > 0 ? heLines : enLines.filter(Boolean);
    if (primary.length === 0) return null;

    const title = data.ref ?? r;
    const segments: DemoSegment[] = primary.map((text, i) => ({
      id: `${title}:${i + 1}`,
      order: i,
      ref: `${title}:${i + 1}`,
      text,
      altText: heLines.length > 0 && enLines[i] ? enLines[i] : undefined,
      role,
    }));

    return {
      id: title,
      title,
      sourceKind: role === 'commentary' ? 'commentary' : 'sefaria-ref',
      language: heLines.length > 0 || HE_RE.test(primary[0]) ? 'he' : 'en',
      segments,
    };
  };

  const docs: DemoDocument[] = [];
  const mainDoc = await fetchOne(ref, 'main');
  if (!mainDoc) throw new Error(`No text found on Sefaria for "${ref}"`);
  docs.push(mainDoc);

  if (includeRashi) {
    const rashiDoc = await fetchOne(`Rashi on ${mainDoc.title}`, 'commentary');
    if (rashiDoc) docs.push(rashiDoc);
  }
  return docs;
}

const SAMPLE_SHEET = `מִשְׁנָה פִּרְקֵי אָבוֹת א׳:י״ד
הוּא הָיָה אוֹמֵר, אִם אֵין אֲנִי לִי, מִי לִי. וּכְשֶׁאֲנִי לְעַצְמִי, מָה אֲנִי. וְאִם לֹא עַכְשָׁיו, אֵימָתָי.

מִשְׁנָה פִּרְקֵי אָבוֹת א׳:ט״ו
שַׁמַּאי אוֹמֵר, עֲשֵׂה תוֹרָתְךָ קֶבַע. אֱמֹר מְעַט וַעֲשֵׂה הַרְבֵּה, וֶהֱוֵי מְקַבֵּל אֶת כָּל הָאָדָם בְּסֵבֶר פָּנִים יָפוֹת.

מִשְׁנָה פִּרְקֵי אָבוֹת ב׳:א׳
רַבִּי אוֹמֵר, אֵיזוֹהִי דֶרֶךְ יְשָׁרָה שֶׁיָּבֹר לוֹ הָאָדָם, כֹּל שֶׁהִיא תִפְאֶרֶת לְעוֹשֶׂיהָ וְתִפְאֶרֶת לוֹ מִן הָאָדָם.`;

export function CustomUploadView(props: {
  onBack: () => void;
  onLaunch: (item: DemoItemPayload, startMode: 'mic' | 'realtime') => void;
}) {
  const [tab, setTab] = createSignal<'text' | 'sefaria'>('text');
  const [title, setTitle] = createSignal('My Source Sheet');
  const [text, setText] = createSignal(SAMPLE_SHEET);
  const [sefariaRef, setSefariaRef] = createSignal('Pirkei Avot 2:1-5');
  const [includeRashi, setIncludeRashi] = createSignal(false);
  const [audioFileUrl, setAudioFileUrl] = createSignal('');
  const [audioFileName, setAudioFileName] = createSignal('');
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal('');

  const handleTextFile = async (e: Event) => {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    setError('');
    try {
      const content = await file.text();
      setTitle(file.name.replace(/\.[^.]+$/, ''));
      if (file.name.endsWith('.html') || file.name.endsWith('.htm')) {
        setText(stripHtmlTags(content));
      } else {
        setText(content);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read file');
    }
  };

  const handleAudioFile = (e: Event) => {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const prev = audioFileUrl();
    if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
    setAudioFileUrl(URL.createObjectURL(file));
    setAudioFileName(file.name);
  };

  const launch = async (startMode: 'mic' | 'realtime') => {
    setError('');
    setLoading(true);
    try {
      let docs: DemoDocument[];
      let finalTitle = title().trim() || 'Custom Source Sheet';
      let refs: string[] = [];

      if (tab() === 'sefaria') {
        const r = sefariaRef().trim();
        if (!r) throw new Error('Enter a Sefaria reference (e.g. Berakhot 2a or Genesis 1:1-10)');
        docs = await fetchSefariaDocument(r, includeRashi());
        finalTitle = docs[0].title;
        refs = [docs[0].title];
      } else {
        const raw = text().trim();
        if (!raw) throw new Error('Upload a file or paste text first');
        docs = [buildCustomDocument(finalTitle, raw)];
        refs = [finalTitle];
      }

      const item: DemoItemPayload = {
        slug: `custom-${Date.now()}`,
        title: finalTitle,
        speaker: startMode === 'mic' ? 'Your Live Voice' : audioFileName() || 'Uploaded Audio',
        bucket: 'structured-text',
        layoutStyle: includeRashi() && docs.length > 1 ? 'mikraot-gedolot' : 'tanach-scroll',
        sourceMode: 'given',
        audioUrl: audioFileUrl(),
        fullDurationSec: 0,
        trackedDurationSec: 0,
        matchedRate: 0,
        clauseCount: 0,
        anchorCounts: { quiet: 0, balanced: 0, aggressive: 0 },
        refs,
        documents: docs,
        clauses: [],
        anchors: [],
      };
      props.onLaunch(item, startMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section class="fa-custom-wrap">
      <div class="fa-custom-card">
        <div class="fa-custom-head">
          <div>
            <h1>Upload a Source Sheet or Custom Text</h1>
            <p>
              Drop in any Hebrew, Aramaic, or English text — or pull any text from Sefaria — then
              read aloud with your own microphone or play an audio file live.
            </p>
          </div>
          <button type="button" class="fa-btn" onClick={props.onBack}>
            <IconArrowLeft size={13} />
            <span>Back to 20 Shiurim</span>
          </button>
        </div>

        <div class="fa-tab-row">
          <button
            type="button"
            class={{ 'fa-btn': true, active: tab() === 'text' }}
            onClick={() => setTab('text')}
          >
            Upload / Paste Text
          </button>
          <button
            type="button"
            class={{ 'fa-btn': true, active: tab() === 'sefaria' }}
            onClick={() => setTab('sefaria')}
          >
            Load Sefaria Ref
          </button>
        </div>

        <Show
          when={tab() === 'text'}
          fallback={
            <div class="fa-form-stack">
              <label class="fa-field">
                <span>Sefaria Reference</span>
                <input
                  type="text"
                  value={sefariaRef()}
                  onInput={(e) => setSefariaRef(e.currentTarget.value)}
                  placeholder="e.g. Pirkei Avot 2:1-5, Genesis 1:1-10, Mishnah Shabbat 1:1"
                />
              </label>
              <label class="fa-check-row">
                <input
                  type="checkbox"
                  checked={includeRashi()}
                  onChange={(e) => setIncludeRashi(e.currentTarget.checked)}
                />
                Include Rashi side-by-side (Mikraot Gedolot view)
              </label>
            </div>
          }
        >
          <div class="fa-form-stack">
            <div class="fa-upload-row">
              <label class="fa-field" style={{ flex: 1 }}>
                <span>Title</span>
                <input
                  type="text"
                  value={title()}
                  onInput={(e) => setTitle(e.currentTarget.value)}
                  placeholder="Source sheet or lecture title"
                />
              </label>
              <label class="fa-file-btn">
                <span>Upload .txt / .md / .html</span>
                <input type="file" accept=".txt,.md,.html,.htm,.text" onChange={handleTextFile} />
              </label>
            </div>
            <label class="fa-field">
              <span>Source Text (blank lines split paragraphs)</span>
              <textarea
                dir="auto"
                rows={9}
                value={text()}
                onInput={(e) => setText(e.currentTarget.value)}
                placeholder="Paste Hebrew, Aramaic, or English source text here..."
              />
            </label>
          </div>
        </Show>

        <div class="fa-audio-drop">
          <div>
            <strong>Optional: attach an audio file (MP3 / WAV / M4A)</strong>
            <span>
              {audioFileName()
                ? `Loaded: ${audioFileName()}`
                : 'Leave blank to test live right away with your microphone.'}
            </span>
          </div>
          <label class="fa-file-btn">
            <span>{audioFileName() ? 'Change Audio' : 'Choose Audio File'}</span>
            <input type="file" accept="audio/*" onChange={handleAudioFile} />
          </label>
        </div>

        <Show when={error()}>
          <div class="fa-error-banner">{error()}</div>
        </Show>

        <div class="fa-custom-actions">
          <button
            type="button"
            class="fa-btn primary"
            disabled={loading()}
            onClick={() => void launch('mic')}
          >
            <IconMic size={13} />
            <span>{loading() ? 'Loading...' : 'Open & Follow My Voice (Mic)'}</span>
          </button>
          <Show when={audioFileUrl()}>
            <button
              type="button"
              class="fa-btn"
              disabled={loading()}
              onClick={() => void launch('realtime')}
            >
              <IconPlay size={12} />
              <span>Play Uploaded Audio Live</span>
            </button>
          </Show>
        </div>
      </div>
    </section>
  );
}
