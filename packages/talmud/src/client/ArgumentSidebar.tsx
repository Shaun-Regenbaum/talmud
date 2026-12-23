import type { ContentLang } from '@corpus/core/cache/lang';
import { sanitizeHtml } from '@corpus/core/text/sanitizeHtml';
import { PersonConnections } from './PersonConnections';
import { PersonEra } from './PersonEra';
import { PersonStatus } from './PersonStatus';
import { usePagePins } from './pagePins';
import { SourcePerson } from './SourcePerson';
// Recipes now live in the shared lib (carried on the worker mark def too).
// Re-exported so existing importers (CARD_DEFS, tests) keep their `from
// './ArgumentSidebar'` path.

import {
  AGGADATA_RECIPE,
  ARGUMENT_OVERVIEW_MAP_FIRST_RECIPE,
  ARGUMENT_RECIPE,
  BIYUN_RECIPE,
  CHART_RECIPE,
  DAF_BACKGROUND_RECIPE,
  GEOGRAPHY_RECIPE,
  HALACHA_RECIPE,
  PASUK_RECIPE,
  QUESTIONS_RECIPE,
  RABBI_RECIPE,
  RISHONIM_RECIPE,
  TIDBIT_RECIPE,
  YERUSHALMI_RECIPE,
} from '@corpus/core/sidebar/recipe';
import { noteAiResponse } from '@corpus/ui/aiStatus';
import {
  fitBbox,
  GEO_BBOX,
  GeoMap,
  type GeoPoint,
  type GeoTrajectoryStop,
} from '@corpus/ui/GeoMap';
import { createResource } from '@corpus/ui/resource';
import { revealInPanel, scrollParent } from '@corpus/ui/reveal';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  onCleanup,
  onSettled,
  Show,
  Switch,
} from 'solid-js';
import { selectSectionMoves } from '../lib/argumentMoves';
import type { SectionExit } from '../lib/context/sectionExits';
import { type DafGeoModel, summarizeSplit } from '../lib/geographyModel';
import { lineRangeOf, type TopicCodeRef, type TopicCodifier } from '../lib/halacha/codifiers';
import { adjacentAmud } from '../lib/sefref/amudim';
import { dafRefHe, pageLabelHe } from '../lib/sefref/tractates';
import type { Term } from '../lib/terms/registry';
import { mergeFlows } from '../lib/typing/flowMerge';
import {
  buildStatementSpine,
  type StatementNode,
  type StatementSpine as StatementSpineData,
} from '../lib/typing/statementSpine';
import type { ArgumentVoicesData } from '../lib/typing/voices';
import { deriveVoiceEdges } from '../lib/typing/voices';
import ArgumentFlowGraph, { type FlowConnection, stmtRelKind } from './ArgumentFlowGraph';
import ArgumentNarrative from './ArgumentNarrative';
import {
  type BackgroundCategory,
  type BackgroundGroup,
  type BackgroundTerm,
  orderBackgroundGroups,
  partitionBackgroundTerms,
} from './backgroundGroups';
import { ChartTableView } from './ChartTableView';
import { buildConceptMatcher, ConceptLinkProvider } from './conceptLinks';
import DafShapeVisual from './DafShapeVisual';
import type { IdentifiedRabbi } from './dafContext';
import {
  buildDafPhysicalSummary,
  type DafPhysicalSummary,
  type OverviewContextItem,
  REGION_STYLE,
  readDafOverviewBrief,
  type SectionTypeProfileLite,
  type WeightLens,
} from './dafPhysicalModel';
import { dafViewVersion, dafViewWholeDafResult } from './dafViewStore';
import GeographySplit from './GeographySplit';
import { GENERATION_BY_ID, type GenerationId } from './generations';
import { GEO_CITIES } from './geoShapes';
import { Hebraized } from './Hebraized';
import {
  CODIFIER_LABEL_KEY,
  type CodificationData,
  fetchTopicCodes,
  remaSummaryFor,
  SIDE_COLOR,
  sefariaUrl,
  summaryFor,
  visibleCodes,
} from './halachaCodes';
import { type CatalogKey, lang, t } from './i18n';
import { InspectDot, registerMarkRenderer, runEnrichment } from './MarkEnrichmentCards';
import { nameText, proseText } from './prose';
import { QUESTIONS_BLOCKS } from './QuestionsPanel';
import type { GeographyData, GeographyEvidence } from './RabbiGeographyCard';
import RabbiObservations from './RabbiObservations';
import RabbiTrajectoryMap, { type LocationInference } from './RabbiTrajectoryMap';
import { HebraizedWithRabbis, RabbiLinkProvider } from './rabbiLinks';
import { StatementSpine } from './StatementSpine';
import { interactionsSlugForName } from './sageInteractions';
import type {
  AggadataStory,
  ChartTable,
  HalachaTopic,
  Pasuk,
  Rabbi,
  Section,
  YerushalmiParallel,
} from './shapes';
import {
  ACCENTS,
  HE_FONT,
  HebrewProse,
  type HighlightRange,
  kindLabelKey,
  Panel,
  QASection,
  SectionCard,
  SidebarCardFromHint,
  type SidebarHint,
  SidebarPanelFromHint,
  type SidebarRecipe,
  type SpecialBlockProps,
  Synthesis,
  setActiveCard,
} from './sidebar/primitives';

export { AGGADATA_RECIPE, HALACHA_RECIPE, PASUK_RECIPE, RABBI_RECIPE, RISHONIM_RECIPE };

/** Translate an argument move-kind to the active language, falling back to the
 *  raw kind string when the catalog has no entry. */
function moveKindLabel(kind: string): string {
  const key = `move.kind.${kind}`;
  const v = t(key);
  return v === key ? kind : v;
}

/** Translate a halacha dispute axis (rishonim / acharonim / …), falling back to
 *  the raw axis string when the catalog has no entry. */
function axisLabel(axis: string): string {
  const key = `axis.${axis}`;
  const v = t(key);
  return v === key ? axis : v;
}

export interface RishonComment {
  work: string;
  workHe: string;
  textHe: string;
  textEn: string;
  sourceRef: string;
}

export interface RishonimInstance {
  segIdx: number;
  fields: {
    works: string[];
    commentCount: number;
    comments: RishonComment[];
  };
}

/** A `places` mark instance, as emitted by the LLM extractor. */
export interface PlaceInstance {
  excerpt?: string;
  fields: {
    name: string;
    nameHe: string;
    kind: string;
    region: string;
    knownAs?: string[];
  };
}

/** Section-typing gate for the voice-dispute map (Track C, P2). The voices
 *  graph models a מחלוקת; rendering it on a story or a one-sided Stam Q&A is the
 *  "Demons"/"Stam questioner→respondent" pathology. We compute the section's
 *  TypeProfile (deterministic, cached marks, via /api/type-profiles).
 *
 *  Two signals, deliberately split by where they're reliable:
 *   - DETERMINISTIC (from the profile, always available): `primary` (a story is
 *     never a dispute map) and `hasNamedSpeaker` (a fabricated dispute on an
 *     anonymous Stam section has no named move-speaker to ground it). These form
 *     `mapEligible` — could this section EVER show the map.
 *   - LIVE (from the loaded voices graph, passed in at render): real opposition
 *     (`hasOpposingVoices`). We read this from the just-loaded graph rather than
 *     the profile's cached `isDispute` because `isDispute` suffers a warming
 *     race — on a cold daf the profile reports `false` until the (LLM) voices
 *     warm, which silently hid the map on genuine disputes (e.g. Gittin 90a's
 *     Beit Hillel/Shammai). The live graph is present exactly when we'd draw. */
interface SectionTypeProfile {
  unit: { startSegIdx: number; endSegIdx: number };
  primary: string;
  isDispute: boolean;
  hasNamedSpeaker?: boolean;
}
function useVoicesGate(
  tractate: () => string,
  page: () => string,
  section: () => { startSegIdx?: number; endSegIdx?: number } | undefined,
) {
  const [profiles] = createResource(
    () => `${tractate()}|${page()}`,
    async (): Promise<SectionTypeProfile[]> => {
      try {
        const r = await fetch(
          `/api/type-profiles/${encodeURIComponent(tractate())}/${encodeURIComponent(page())}`,
        );
        if (!r.ok) return [];
        return ((await r.json()) as { profiles?: SectionTypeProfile[] }).profiles ?? [];
      } catch {
        return [];
      }
    },
  );
  const profile = (): SectionTypeProfile | undefined => {
    const s = section();
    if (!s || typeof s.startSegIdx !== 'number' || typeof s.endSegIdx !== 'number')
      return undefined;
    return (profiles() ?? []).find(
      (p) => p.unit.startSegIdx === s.startSegIdx && p.unit.endSegIdx === s.endSegIdx,
    );
  };
  // Only `primary` (the aggadata-vs-dialectic split) is consumed now that the
  // statement spine replaced the old voice-map / dialectic-flow gate. The pure
  // gate functions (voicesMapEligible / voicesShowMap / voicesShowFallback) stay
  // in profile.ts with their tests, for the day the spine itself reads them.
  return { profile };
}

export type SidebarContent =
  | { kind: 'argument'; section: Section; index: number }
  | { kind: 'halacha'; topic: HalachaTopic; index: number }
  | { kind: 'chart'; chart: ChartTable; index: number }
  | { kind: 'aggadata'; story: AggadataStory; index: number }
  | { kind: 'yerushalmi'; parallel: YerushalmiParallel; index: number }
  | { kind: 'pesuk'; pasuk: Pasuk; index: number }
  | { kind: 'rabbi'; rabbi: IdentifiedRabbi }
  | { kind: 'source-person'; id: string }
  | { kind: 'place'; place: PlaceInstance }
  | { kind: 'voice-group'; group: { name: string; nameHe: string; bio: string } }
  | { kind: 'rishonim'; instance: RishonimInstance; index: number }
  /** `mapFirst`: opened from a section's Argument icon in the margin. The map
   *  leads, with the focused section's summary under it, and the whole-daf
   *  summary is left to the Overview button. */
  | { kind: 'argument-overview'; focus?: number; mapFirst?: boolean }
  | { kind: 'argument-map'; focus?: number }
  | { kind: 'daf-background' }
  | { kind: 'tidbit' }
  | { kind: 'questions' }
  | { kind: 'biyun' }
  | { kind: 'geography' };

export interface ArgumentSidebarProps {
  content: SidebarContent | null;
  tractate: string;
  page: string;
  activeRabbi: string | null;
  onClose: () => void;
  onHighlightRabbi: (name: string | null) => void;
  /** Push a rabbi onto the sidebar stack (called by chips, voice nodes,
   *  and prose mentions). Distinct from onHighlightRabbi (which only
   *  toggles daf highlights without changing the sidebar). */
  onPushRabbi: (name: string) => void;
  /** Label of the previous stack entry — null when the stack is at depth 1
   *  (no back available). When non-null, the sidebar renders a back chip. */
  previousLabel: string | null;
  onBack: () => void;
  /** Daf-wide identified rabbis. Used to resolve display names mentioned
   *  in enrichment prose to clickable links. */
  dafRabbis: IdentifiedRabbi[];
  /** Bare rabbi names from LLM-extracted structured fields (move.rabbiNames,
   *  section.rabbiNames, voice nodes) that may not be in dafRabbis (the
   *  rabbi-places dataset has gaps). Matched in prose; routing falls
   *  through pushRabbi's name-lookup chain. */
  dafRabbiNames: string[];
  /** The daf's glossary pool: the always-known global terms ∪ this daf's
   *  background concepts (src/lib/terms/registry). Mentions of any of these in a
   *  card's prose — in Hebrew or English — get a gloss tooltip. */
  glossaryTerms: Term[];
  /** Highlights a contiguous segment range on the daf. Used when the user
   *  clicks an argument-move card so the corresponding sub-range of the
   *  section is painted. Pass null to clear. `key` is a stable id (e.g. the
   *  move's fields.id) so DafViewer can dedupe overlapping highlight reqs. */
  onHighlightRange?: (
    range: {
      start: number;
      end: number;
      key: string;
      tokenStart?: number;
      tokenEnd?: number;
    } | null,
  ) => void;
  onOpenRabbiSlug?: (slug: string) => void;
  generationByName: Map<string, GenerationId>;
  /** The daf's ordered argument sections (from the `argument` mark). Feeds the
   *  whole-daf overview's flow graph — its nodes are these sections. */
  dafSections?: Section[];
  /** Open the in-depth `argument` card for a section (by index). Lets the
   *  whole-daf overview hand off into the full per-section argument. */
  onOpenArgument?: (index: number) => void;
  /** The overview map moved its focus to another section (a map click). */
  onFocusSection?: (index: number) => void;
  /** Open the dedicated Argument Map pill (optionally focused on a section). */
  onOpenMap?: (focus?: number) => void;
  /** Physical topography summary of the daf (coverage, complexity, kind). */
  physicalSummary?: DafPhysicalSummary;
  /** Active weight lens shared with the stepped Gemara margin spine. */
  weightLens?: WeightLens;
  onWeightLensChange?: (lens: WeightLens) => void;
  /** Quick-jump callbacks used by the upgraded Daf Overview brief. */
  onOpenBackground?: () => void;
  onOpenTidbit?: () => void;
  onOpenHalacha?: (index: number, topic?: string) => void;
  onOpenStory?: (index: number, title?: string) => void;
  /** The whole-daf geography card's model + interaction callbacks. The model
   *  comes from the computed `geography` mark run; the callbacks drive in-text
   *  highlighting. Forwarded to the geography-map special block via extras. */
  geography?: GeographyExtras;
}

// Parse markdown-style links out of a bio string. Sefaria `/topics/<slug>`
// links become internal buttons that swap the sidebar to that rabbi's bio
// (via `onOpenSlug`); every other link stays as an external anchor. Links
// whose URL doesn't parse fall back to the raw bracketed text.
const BIO_LINK_RE = /\[([^\]]+)\]\(([^)]+)\)/g;
const SEFARIA_TOPIC_RE = /^https?:\/\/(?:www\.)?sefaria\.org\/topics\/([^/?#]+)/i;

function _renderBioWithLinks(bio: string, onOpenSlug?: (slug: string) => void): JSX.Element[] {
  const out: JSX.Element[] = [];
  let last = 0;
  BIO_LINK_RE.lastIndex = 0;
  for (let m = BIO_LINK_RE.exec(bio); m !== null; m = BIO_LINK_RE.exec(bio)) {
    if (m.index > last) out.push(bio.slice(last, m.index));
    const [, text, rawUrl] = m;
    const url = rawUrl.replace(/&amp;/g, '&');
    const topic = url.match(SEFARIA_TOPIC_RE);
    if (topic && onOpenSlug) {
      const slug = topic[1];
      out.push(
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onOpenSlug(slug);
          }}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            margin: 0,
            color: '#34506f',
            cursor: 'pointer',
            'text-decoration': 'underline',
            font: 'inherit',
          }}
        >
          {text}
        </button>,
      );
    } else {
      out.push(
        <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#34506f' }}>
          {text}
        </a>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < bio.length) out.push(bio.slice(last));
  return out;
}

function _RabbiRow(props: {
  rabbi: Rabbi;
  active: boolean;
  generationId?: GenerationId;
  onToggle: () => void;
}): JSX.Element {
  const genInfo = () => (props.generationId ? GENERATION_BY_ID[props.generationId] : null);
  return (
    <button
      type="button"
      onClick={props.onToggle}
      style={{
        width: '100%',
        'text-align': 'left',
        display: 'block',
        padding: '0.55rem 0.7rem',
        margin: '0 0 0.4rem',
        background: props.active ? '#fef3c7' : 'var(--bg)',
        border: `1px solid ${props.active ? '#eab308' : '#eae8e0'}`,
        'border-radius': '4px',
        cursor: 'pointer',
        'font-family': 'inherit',
        'font-size': '0.85rem',
      }}
      title={props.active ? t('rabbi.row.unhighlight') : t('rabbi.row.highlight')}
    >
      <div style={{ 'font-weight': 600, color: '#333' }}>
        {nameText(props.rabbi.name)}{' '}
        <span
          dir="rtl"
          lang="he"
          style={{
            'font-family': '"Mekorot Vilna", serif',
            color: '#888',
            'font-weight': 'normal',
          }}
        >
          {props.rabbi.nameHe}
        </span>
      </div>
      <Show when={genInfo()}>
        {(g) => (
          <div
            style={{
              'margin-top': '0.25rem',
              display: 'flex',
              'align-items': 'center',
              gap: '0.4rem',
              'font-size': '0.72rem',
              color: '#666',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: '1.4rem',
                height: '0.35rem',
                'background-color': g().color,
                'border-radius': '2px',
              }}
            />
            <span>
              {g().label} · {g().era}
            </span>
          </div>
        )}
      </Show>
      <div style={{ color: '#666', 'margin-top': '0.2rem', 'font-size': '0.78rem' }}>
        {props.rabbi.period} · {props.rabbi.location}
      </div>
      <div style={{ color: '#444', 'margin-top': '0.35rem', 'line-height': 1.45 }}>
        <Hebraized text={props.rabbi.role} />
      </div>
    </button>
  );
}

// ===========================================================================
// Argument body
// -------------
// Top    : title + Hebrew excerpt + section synthesis (4-5 sentences from
//          `argument.synthesis`).
// Below  : per-move cards. Each move comes from the `argument-move` mark
//          (one daf-wide LLM extraction; surfaced via the section synthesis
//          run's `anchors_resolved.argument-move`). Each card mounts its
//          OWN MarkEnrichmentCards markId="argument-move" so the per-move
//          synthesis renders independently with its own "built from" tray.
// Click  : clicking a move calls `onHighlightRange(start,end)` to paint the
//          move's segment range on the daf.
// ===========================================================================

export interface ArgumentMoveInstance {
  startSegIdx: number;
  endSegIdx: number;
  fields: {
    id: string;
    sectionStartSegIdx: number;
    sectionEndSegIdx: number;
    moveOrder: number;
    role: string;
    voice: string;
    rabbiNames: string[];
    excerpt: string;
    summary: string;
    /** Word offsets within startSegIdx / endSegIdx, set by the worker's
     *  postProcessArgumentMove for sub-segment-precise highlighting.
     *  Critical for sections that pack multiple moves into one Sefaria
     *  segment (e.g. the opening Mishnah of a tractate). */
    tokenStart?: number;
    tokenEnd?: number;
  };
}

const ROLE_COLORS: Record<string, string> = {
  opening: '#5b5f66',
  question: '#3b5a78',
  answer: '#4c6b48',
  objection: '#9c4a36',
  rejection: '#8a2a2b',
  'supporting-evidence': '#3f6b73',
  resolution: '#4c6b48',
  digression: '#a16207',
  shift: '#6a4a78',
  other: '#7a7d82',
};

export function ArgumentMoveCard(props: {
  move: ArgumentMoveInstance;
  tractate: string;
  page: string;
  highlightedMoveId: string | null;
  onHighlightMove: (move: ArgumentMoveInstance | null) => void;
}): JSX.Element {
  const f = props.move.fields;
  const roleColor = () => ROLE_COLORS[f.role] ?? '#7a7d82';
  const isActive = () => props.highlightedMoveId === f.id;
  const toggleHighlight = () => props.onHighlightMove(isActive() ? null : props.move);

  return (
    <div
      style={{
        border: `1px solid ${isActive() ? '#eab308' : '#eae8e0'}`,
        'border-left': `3px solid ${roleColor()}`,
        'border-radius': '4px',
        padding: '0.55rem 0.7rem',
        'margin-bottom': '0.55rem',
        background: isActive() ? '#fefce8' : 'var(--bg)',
      }}
    >
      {/* Click target: the role/voice header + Hebrew excerpt act as a single
          button that toggles the daf-side range highlight. The synthesis card
          and rabbi chips below are NOT inside this button so dropdowns and
          chip clicks work normally. */}
      <button
        type="button"
        onClick={toggleHighlight}
        title={isActive() ? t('move.highlight.clear') : t('move.highlight.set')}
        style={{
          all: 'unset',
          display: 'block',
          cursor: 'pointer',
          width: '100%',
          'box-sizing': 'border-box',
          'padding-bottom': '0.4rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            'align-items': 'center',
            gap: '0.5rem',
            'margin-bottom': '0.3rem',
            'font-size': '0.7rem',
          }}
        >
          <span
            style={{
              'text-transform': 'uppercase',
              'letter-spacing': '0.06em',
              'font-weight': 600,
              color: roleColor(),
            }}
          >
            {moveKindLabel(f.role)}
          </span>
          <span style={{ color: '#999' }}>·</span>
          <span style={{ color: '#555' }}>{nameText(f.voice)}</span>
          <span
            style={{
              color: '#bbb',
              'font-size': '0.65rem',
              'font-family': 'ui-monospace, Menlo, monospace',
            }}
          >
            {t('move.segment')}{' '}
            {props.move.startSegIdx === props.move.endSegIdx
              ? props.move.startSegIdx
              : `${props.move.startSegIdx}–${props.move.endSegIdx}`}
          </span>
          <Show when={isActive()}>
            <span style={{ color: '#a16207', 'font-size': '0.65rem', 'margin-left': 'auto' }}>
              {t('move.highlighted')}
            </span>
          </Show>
        </div>
        <Show when={f.excerpt}>
          <p
            dir="rtl"
            lang="he"
            style={{
              margin: 0,
              'font-family': '"Mekorot Vilna", serif',
              'font-size': '0.9rem',
              color: '#555',
            }}
          >
            {f.excerpt}…
          </p>
        </Show>
      </button>
      {/* Per-move synthesis. Mounts its own MarkEnrichmentCards so each move
          gets its own "built from" tray. The wrapping div extends the move
          card's click-to-highlight target to the synthesis body — clicks
          on rabbi-link buttons + chips stopPropagation so they don't toggle
          the highlight. */}
      {/* biome-ignore lint/a11y/useSemanticElements: wraps the synthesis prose block, which nests rabbi-link buttons and chips; a native button cannot contain them */}
      <div
        onClick={toggleHighlight}
        onKeyDown={(e) => {
          // Only the wrapper itself toggles — a keydown bubbled up from a
          // focused rabbi-link button or chip inside must not also toggle.
          if (e.currentTarget !== e.target) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleHighlight();
          }
        }}
        role="button"
        tabindex={0}
        title={isActive() ? t('move.highlight.clear') : t('move.highlight.set')}
        style={{ cursor: 'pointer' }}
      >
        <Synthesis
          markId="argument-move"
          instance={props.move}
          instanceKey={f.id}
          tractate={props.tractate}
          page={props.page}
        />
      </div>
      {/* Explore-deeper Q&A panel — collapsed by default; the first expand
          lazily loads suggested questions + community-asked registry, and
          per-question answers stream in via shared KV-cached
          argument-move.qa runs. */}
      <QASection
        mark="argument-move"
        instanceId={f.id}
        instance={props.move}
        tractate={props.tractate}
        page={props.page}
      />
    </div>
  );
}

// ===========================================================================
// Argument (in-depth, per-section) card — recipe blocks.
// ---------------------------------------------------------------------------
// The recipe header renders the section title; the synthesis section renders the
// orienting paragraph. These two blocks cover the rest: the Hebrew excerpt above
// the synthesis, and below it the voice-dispute map / dialectic-or-narrative
// fallback / per-move cards (one block because they share the highlighted-move
// state and the section-typing gate, and read both the `argument.voices` leaf
// and the `argument-move` anchors). The full Section + onPushRabbi arrive via
// `extras` (the projected instance.fields can't carry the rabbis array).
// ===========================================================================

/** The Hebrew section excerpt (RTL), shown above the synthesis. */
function ArgumentExcerpt(props: SpecialBlockProps): JSX.Element {
  const excerpt = (): string =>
    typeof props.instance.fields.excerpt === 'string' ? props.instance.fields.excerpt : '';
  return (
    <Show when={excerpt()}>
      <HebrewProse size="0.95rem" color="#555" margin="0 0 0.75rem">
        {excerpt()}…
      </HebrewProse>
    </Show>
  );
}

/** Everything below the synthesis: the voice-dispute map, the dialectic /
 *  narrative fallback, and the per-move cards. */
function ArgumentDetail(props: SpecialBlockProps): JSX.Element {
  const section = (): Section => props.extras?.section as Section;
  const onPushRabbi = (): ((name: string) => void) =>
    (props.extras?.onPushRabbi as (name: string) => void) ?? (() => {});
  const [highlightedMoveId, setHighlightedMoveId] = createSignal<string | null>(null);
  // Section-typing gate: hide the voice-dispute map on non-dispute sections.
  const voicesGate = useVoicesGate(
    () => props.tractate,
    () => props.page,
    () => section(),
  );

  // argument.voices leaf → structured voices graph. Edges may be absent on older
  // cached entries (default []); deriveVoiceEdges repairs directions / drops
  // malformed edges so even pre-transform cached graphs render right.
  const voicesData = createMemo<ArgumentVoicesData | null>(() => {
    const v = props.deps['argument.voices'] as ArgumentVoicesData | undefined;
    if (!v || !Array.isArray(v.voices)) return null;
    return deriveVoiceEdges({
      voices: v.voices,
      edges: Array.isArray(v.edges) ? v.edges : [],
    }) as ArgumentVoicesData;
  });

  // argument-move anchors → this section's moves. selectSectionMoves dedupes by
  // move id and prefers an exact parent-section match, so a stale / doubled
  // argument-move cache (the Shabbat 126a bug) renders as one clean set.
  const sectionMoves = createMemo<ArgumentMoveInstance[] | null>(() => {
    const all = props.anchors['argument-move'] as ArgumentMoveInstance[] | undefined;
    if (!Array.isArray(all)) return null;
    return selectSectionMoves(all, {
      startSegIdx: section().startSegIdx,
      endSegIdx: section().endSegIdx,
    });
  });

  // The unified statement spine: this section's moves + voices folded into ONE
  // graph (typing/statementSpine). It degenerates by topology — a linear chain
  // when there's no dispute (the old "dialectic" view), branching where two named
  // statements oppose (the old "voices" view) — so one renderer replaces the
  // former voice-map / dialectic-flow gate. Built client-side from the already-
  // resolved deps/anchors (no extra fetch); null until the moves anchor lands.
  const statementSpine = createMemo(() => {
    const moves = sectionMoves();
    if (!moves || moves.length === 0) return null;
    return buildStatementSpine({ moves, voices: voicesData() });
  });

  // Clear the highlighted move + reader range when the section changes.
  createEffect(
    () => [props.instanceKey, props.onHighlightRange] as const,
    ([, onHighlightRange]) => {
      setHighlightedMoveId(null);
      onHighlightRange?.(null);
    },
  );

  const handleHighlightMove = (move: ArgumentMoveInstance | null) => {
    if (!move) {
      setHighlightedMoveId(null);
      props.onHighlightRange?.(null);
      return;
    }
    setHighlightedMoveId(move.fields.id);
    props.onHighlightRange?.({
      start: move.startSegIdx,
      end: move.endSegIdx,
      key: move.fields.id,
      tokenStart: move.fields.tokenStart,
      tokenEnd: move.fields.tokenEnd,
    });
  };

  return (
    <>
      {/* One view, two topologies. An aggadata section stays a NARRATIVE (a story
          isn't a dispute or a שקלא-וטריא); everything else renders as the single
          statement spine — linear when it's a progression, branching when named
          voices oppose. This replaces the old voice-map / dialectic-flow gate. */}
      <Show
        when={voicesGate.profile()?.primary === 'aggadata'}
        fallback={
          <Show when={statementSpine()}>
            {(sp) => (
              <div style={{ position: 'relative' }}>
                <InspectDot
                  instanceKey={props.instanceKey}
                  leafId="argument.voices"
                  style={{ position: 'absolute', top: '0.2rem', right: 0, 'z-index': 2 }}
                />
                <StatementSpine
                  spine={sp()}
                  onPushRabbi={onPushRabbi()}
                  onHighlight={(r) =>
                    props.onHighlightRange?.(
                      r
                        ? {
                            start: r.start,
                            end: r.end,
                            key: `stmt-${r.start}-${r.tokenStart ?? 0}`,
                            tokenStart: r.tokenStart,
                            tokenEnd: r.tokenEnd,
                          }
                        : null,
                    )
                  }
                />
              </div>
            )}
          </Show>
        }
      >
        <ArgumentNarrative
          section={section()}
          tractate={props.tractate}
          page={props.page}
          onHighlight={(r) =>
            props.onHighlightRange?.(
              r
                ? {
                    start: r.start,
                    end: r.end,
                    key: `beat-${r.start}-${r.tokenStart ?? 0}`,
                    tokenStart: r.tokenStart,
                    tokenEnd: r.tokenEnd,
                  }
                : null,
            )
          }
        />
      </Show>
      {/* Per-move detail cards (with Q&A) — kept below the spine for non-narrative
          sections; folding the Q&A into the spine is a follow-up. */}
      <Show when={voicesGate.profile()?.primary !== 'aggadata' && sectionMoves()}>
        {(moves) => (
          <div style={{ 'margin-top': '1rem' }}>
            <div
              style={{
                'font-size': '0.7rem',
                'text-transform': 'uppercase',
                'letter-spacing': '0.08em',
                color: '#999',
                'margin-bottom': '0.5rem',
              }}
            >
              {t('argument.moves')}
            </div>
            <For each={moves()}>
              {(move) => (
                <ArgumentMoveCard
                  move={move}
                  tractate={props.tractate}
                  page={props.page}
                  highlightedMoveId={highlightedMoveId()}
                  onHighlightMove={handleHighlightMove}
                />
              )}
            </For>
          </div>
        )}
      </Show>
    </>
  );
}

export const ARGUMENT_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'argument-excerpt': ArgumentExcerpt,
  'argument-detail': ArgumentDetail,
};

/** Display instance for the argument card: the section's projected fields (the
 *  heading + excerpt block read these). The full Section (rabbis array, etc.)
 *  travels via `extras`. */
export function argumentDisplayInstance(section: Section): { fields: Record<string, unknown> } {
  return {
    fields: {
      title: section.title,
      summary: section.summary,
      excerpt: section.excerpt,
      rabbiNames: section.rabbis.map((r) => r.name),
    },
  };
}

/** The exact shape sent to the `argument` synthesis as mark_input — unchanged
 *  from the old ArgumentBody so the run cache stays warm across this conversion. */
export function argumentSynthInstance(section: Section): unknown {
  return {
    startSegIdx: section.startSegIdx,
    endSegIdx: section.endSegIdx,
    fields: {
      title: section.title,
      summary: section.summary,
      excerpt: section.excerpt,
      rabbiNames: section.rabbis.map((r) => r.name),
    },
  };
}

/** The argument card's stable client-side run key. The overview reuses the
 *  exact same key when it surfaces a focused section's existing synthesis, so
 *  a paragraph already loaded/prefetched for the full argument card is reused
 *  in memory as well as hitting the same server-side cache entry. */
export function argumentInstanceKey(section: Section): string {
  return `${section.startSegIdx}-${section.endSegIdx}-${section.title}`;
}

/** Parent-section focus shows the section synthesis; selecting a nested
 *  statement swaps that slot to the move-specific synthesis + Q&A. */
export function overviewShowsSectionSummary(selectedStatementId: string | null): boolean {
  return selectedStatementId == null;
}

/** Clicking a parent section always returns selection to the parent level,
 *  including when the user re-clicks the already-focused section. */
export function overviewSelectionForSection(sectionIndex: number): {
  focusedSectionIndex: number;
  selectedStatementId: null;
  highlightedMoveId: null;
} {
  return {
    focusedSectionIndex: sectionIndex,
    selectedStatementId: null,
    highlightedMoveId: null,
  };
}

// Flow kinds that bind two sections into ONE continuous discussion (sugya).
// The others (parallels / contrasts / generalizes / cites) are cross-references
// between DISTINCT sugyot, so they don't merge sections into the same map.
const SUGYA_BINDING_KINDS = new Set(['continues', 'resolves', 'depends-on']);

// Muted "nothing here yet" line. A plain paragraph, NOT HebrewProse: the copy is
// localized (English in the EN UI), and HebrewProse's hard dir="rtl" pushed the
// English sentence's period to the wrong side. dir="auto" follows the language.
const EMPTY_STATE_STYLE: JSX.CSSProperties = {
  margin: '0.6rem 0 0',
  color: '#999',
  'font-size': '0.85rem',
};

/** Partition a daf's argument sections into discussion groups (sugyot) as
 *  CONTIGUOUS runs in daf order. The daf is linear, so a sugya is a run of
 *  consecutive sections; a boundary falls between section b-1 and b only where
 *  NO binding edge spans that point (a clean cut). This keeps maps in reading
 *  order and never orphans a passed-over section (e.g. a section the flow
 *  skipped over with a 2→4 edge stays inside the surrounding discussion).
 *  Returns contiguous groups of section indices, top-to-bottom. */
export function groupSectionsBySugya(
  sectionCount: number,
  connections: FlowConnection[],
): number[][] {
  if (sectionCount <= 0) return [];
  const bindings = connections.filter(
    (c) =>
      SUGYA_BINDING_KINDS.has(c.kind) &&
      c.from >= 0 &&
      c.to >= 0 &&
      c.from < sectionCount &&
      c.to < sectionCount &&
      c.from !== c.to,
  );
  // A binding edge spans the gap before section b iff min(endpoints) < b <= max.
  const spans = (b: number) =>
    bindings.some((c) => Math.min(c.from, c.to) < b && b <= Math.max(c.from, c.to));
  const groups: number[][] = [];
  let cur = [0];
  for (let b = 1; b < sectionCount; b++) {
    if (spans(b)) cur.push(b);
    else {
      groups.push(cur);
      cur = [b];
    }
  }
  groups.push(cur);
  return groups;
}

/** What the overview's maps region should render. A map is a flow graph whose
 *  edges are the daf's connections; before the flow enrichment resolves there
 *  are no connections, so rendering the maps then would show disconnected,
 *  link-less nodes. Gate on resolution: 'loading' until the flow resolves,
 *  'ready' after (a daf may legitimately resolve to zero edges), 'empty' when
 *  the daf has no sections at all. Pure + exported for tests. */
export function mapsState(
  sectionCount: number,
  flowResolved: boolean,
  derivedFlowResolved = true,
): 'empty' | 'loading' | 'ready' {
  if (sectionCount <= 0) return 'empty';
  return flowResolved && derivedFlowResolved ? 'ready' : 'loading';
}

// Fetch the daf's argument FLOW (section→section edges) directly. The maps need
// only the flow — it's cheap and independently cacheable — yet the recipe used
// to deliver it ONLY bundled inside the synthesis's deps_resolved, so the whole
// map waited on the expensive synthesis prose LLM call (a cold/stale/limited
// synthesis left the map spinning on "Mapping the discussion…" forever). This
// decouples them: the map renders as soon as the flow lands (a cache hit on warm
// dapim), and the synthesis prose resolves on its own. POST /api/run, poll if the
// job is still pending. Request shape matches the warmed cache key (no mark_input
// — the whole-daf flow key doesn't depend on one). Returns null on miss/error so
// the caller stops the spinner and shows the (edgeless) nodes rather than hang.
async function fetchOverviewFlow(
  tractate: string,
  page: string,
  langCode: string,
): Promise<FlowConnection[] | null> {
  const read = (result: unknown): FlowConnection[] | null => {
    const parsed = (result as { parsed?: { connections?: FlowConnection[] } } | undefined)?.parsed;
    return parsed && Array.isArray(parsed.connections) ? parsed.connections : null;
  };
  const fromView = read(
    dafViewWholeDafResult('argument-overview.flow', tractate, page, langCode as ContentLang),
  );
  if (fromView !== null) return fromView;
  const r = await fetch('/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enrichment_id: 'argument-overview.flow',
      tractate,
      page,
      lang: langCode,
    }),
  });
  const j = (await r.json()) as {
    status?: string;
    result?: unknown;
    runId?: string;
    cacheKey?: string;
  };
  // Raise the shared AI-paused banner on a refused/failed run (this bespoke
  // poll predates runProducer, which does this for every other surface).
  noteAiResponse(j);
  if (j.status === 'ok') return read(j.result);
  if (j.status === 'pending' && j.runId) {
    const start = Date.now();
    const qs = j.cacheKey ? `?k=${encodeURIComponent(j.cacheKey)}` : '';
    while (Date.now() - start < 90_000) {
      await new Promise((res) => setTimeout(res, 1500));
      const s = await fetch(`/api/run-status/${encodeURIComponent(j.runId)}${qs}`);
      const sj = (await s.json()) as { status?: string; result?: unknown };
      noteAiResponse(sj);
      if (sj.status === 'ok') return read(sj.result);
      if (sj.status === 'error') return null;
    }
  }
  return null;
}

/** A section→section connection derived deterministically from the statement
 *  dialectic (GET /api/derived-flow, read-only). Used to CONNECT sections the AI
 *  flow producer left disconnected — see the endpoint comment. The relation is a
 *  StatementRelation; the consumer maps it onto a FlowConnection kind. */
interface DerivedFlowEdge {
  fromSection: number;
  toSection: number;
  relation: string;
}
const derivedFlowCache = new Map<string, DerivedFlowEdge[]>();
const DERIVED_FLOW_CACHE_MAX = 60;

async function fetchDerivedFlow(tractate: string, page: string): Promise<DerivedFlowEdge[]> {
  const key = `${tractate}|${page}`;
  const cached = derivedFlowCache.get(key);
  if (cached) return cached;
  try {
    const r = await fetch(
      `/api/derived-flow/${encodeURIComponent(tractate)}/${encodeURIComponent(page)}`,
    );
    if (!r.ok) return [];
    const j = (await r.json()) as { derived?: DerivedFlowEdge[] };
    const edges = Array.isArray(j.derived) ? j.derived : [];
    if (derivedFlowCache.size >= DERIVED_FLOW_CACHE_MAX) {
      const oldest = derivedFlowCache.keys().next().value;
      if (oldest !== undefined) derivedFlowCache.delete(oldest);
    }
    derivedFlowCache.set(key, edges);
    return edges;
  } catch {
    return [];
  }
}

// ===========================================================================
// Whole-daf argument OVERVIEW card — recipe block.
// ---------------------------------------------------------------------------
// The recipe header renders the localized "Overview" title; the synthesis
// section renders the one-paragraph daf orientation. This block renders the
// rest: the daf's argument sections as flow-graph MAPS — one map per discussion
// (sugya), split where the sections stop binding to each other; maps whose
// discussion carries over from the previous daf, or continues onto the next, are
// flagged; clicking a section node drills straight into that section's full
// argument card (pushed onto the Overview, with a back chip returning here).
// Each section node also carries its off-node connections (cross-daf parallels,
// cites, pesukim, halacha) as click-to-expand exit markers. The daf `sections`
// and `onOpenArgument` arrive via `extras`.
// ===========================================================================
function ArgumentOverviewMaps(props: SpecialBlockProps): JSX.Element {
  const sections = (): Section[] => (props.extras?.sections as Section[]) ?? [];

  // The focused section (array index) whose statement spine shows below the map.
  // Clicking a map node sets it — the deep-dive happens IN PLACE under the map
  // (the "extra"), not in a separate pushed card. Seeded from the incoming `focus`
  // (a gutter marker / reader chip that opened a specific section) or the first
  // section; re-syncs when a new section is opened from the daf, while a local map
  // click (which doesn't change `focus`/daf) is left alone.
  const incomingFocus = (): number | undefined => props.extras?.focus as number | undefined;
  const [focused, setFocused] = createSignal(incomingFocus() ?? 0);
  createEffect(
    () => [props.tractate, props.page, incomingFocus() ?? 0] as const,
    ([, , f]) => {
      setFocused(f);
    },
  );
  // Opened from a section's Argument icon: the map leads the panel. The reader
  // keeps the icon's active ring on whichever section the map is focused on,
  // so a map click reports its section back up.
  const mapFirst = (): boolean => !!props.extras?.mapFirst;
  const reportFocus = (index: number): void =>
    (props.extras?.onFocusSection as ((index: number) => void) | undefined)?.(index);
  // The text that describes the focused section, below the map. Revealed
  // (centered in the panel, one soft pulse) whenever the reader picks
  // something, so they see where to read.
  let summaryEl: HTMLElement | undefined;
  const afterPaint = (fn: () => void): void => {
    if (typeof requestAnimationFrame === 'function')
      requestAnimationFrame(() => requestAnimationFrame(fn));
    else fn();
  };
  // A margin-icon open (a new incoming focus that is not the echo of a map
  // click) shows the panel from the top: the map, then the summary. The
  // summary pulses, and scrolls into view only if the map pushed it off.
  let echoedFocus: number | null = null;
  createEffect(
    () => [incomingFocus(), mapFirst()] as const,
    ([f, first]) => {
      if (!first || f == null) return;
      if (f === echoedFocus) {
        echoedFocus = null;
        return;
      }
      afterPaint(() => {
        const el = summaryEl;
        if (!el?.isConnected) return;
        const panel = scrollParent(el);
        panel?.scrollTo?.({ top: 0 });
        const hidden =
          !!panel && el.getBoundingClientRect().top > panel.getBoundingClientRect().bottom - 40;
        revealInPanel(el, { scroll: hidden });
      });
    },
  );

  // Synchronous hit when the daf's cached view already holds the flow leaf,
  // avoiding a redundant /api/run round-trip on warm dapim.
  const viewFlow = createMemo<FlowConnection[] | null>(() => {
    void dafViewVersion();
    const res = dafViewWholeDafResult('argument-overview.flow', props.tractate, props.page, lang());
    const parsed = res?.parsed as { connections?: FlowConnection[] } | undefined;
    return parsed && Array.isArray(parsed.connections) ? parsed.connections : null;
  });

  // The flow, fetched directly when not already in the daf view or bundled in
  // synthesis deps.
  const [flowRun] = createResource(
    () =>
      viewFlow() !== null || props.deps['argument-overview.flow']
        ? false
        : `${props.tractate}|${props.page}|${lang()}`,
    () => fetchOverviewFlow(props.tractate, props.page, lang()).catch(() => null),
  );
  // Section connections derived from the statement dialectic — they CONNECT the
  // sections the AI flow producer left disconnected (often all of them on a long
  // technical sugya). Merged UNDER the AI flow below (AI keeps final say).
  const [derivedFlow] = createResource(
    () => `${props.tractate}|${props.page}`,
    () => fetchDerivedFlow(props.tractate, props.page),
  );

  // Wait for BOTH the AI flow and the statement-derived connections to settle
  // before rendering the map, so sections never flash disconnected and then
  // jump together once arrows arrive. Note: a synthesis-less card (Argument Map)
  // starts with `props.synthesisResolved === true` and no bundled flow dep, so
  // we must require actual flow resolution rather than trusting synthesisResolved alone.
  const aiFlowReady = (): boolean =>
    viewFlow() !== null ||
    Boolean(props.deps['argument-overview.flow']) ||
    flowRun.state === 'ready' ||
    flowRun.state === 'errored';
  const derivedFlowReady = (): boolean =>
    derivedFlow.state === 'ready' || derivedFlow.state === 'errored';

  // Once the maps have rendered for THIS daf, never flicker back to the
  // "Mapping the discussion…" spinner mid-interaction. Latch readiness per
  // daf-key; it resets when the daf or language changes.
  const dafKey = (): string => `${props.tractate}|${props.page}|${lang()}`;
  const [readyKey, setReadyKey] = createSignal<string | null>(null);
  createEffect(
    () =>
      mapsState(sections().length, aiFlowReady(), derivedFlowReady()) === 'ready' ? dafKey() : null,
    (key) => {
      if (key) setReadyKey(key);
    },
  );
  const mapsReady = (): boolean =>
    readyKey() === dafKey() ||
    mapsState(sections().length, aiFlowReady(), derivedFlowReady()) === 'ready';

  // The daf-level flow leaf's section connections. Start from the AI flow — the
  // bundled-in-synthesis copy, the daf view copy, or the direct fetch — then
  // ADD the deterministic statement-derived edges for any section pair the AI flow
  // didn't already cover (AI authoritative; deterministic fills its silence).
  const connections = createMemo<FlowConnection[]>(() => {
    const flow = props.deps['argument-overview.flow'] as
      | { connections?: FlowConnection[] }
      | undefined;
    const ai: FlowConnection[] =
      flow && Array.isArray(flow.connections) ? flow.connections : (viewFlow() ?? flowRun() ?? []);
    const det: FlowConnection[] = (derivedFlow() ?? []).map((d) => ({
      from: d.fromSection,
      to: d.toSection,
      kind: stmtRelKind(d.relation),
      derived: true,
    }));
    return mergeFlows(ai, det);
  });

  // The daf's statement spines (one per section), built server-side from the
  // cached moves + voices (GET /api/statement-spine). The map's "extra" reads the
  // focused section's spine from here — the single source the #spine view pulls.
  type SectionSpine = {
    index: number;
    title: string;
    spine: StatementSpineData;
    moves: ArgumentMoveInstance[];
  };
  type SpinesResp = { sections: SectionSpine[]; movesComputed: boolean; failed?: boolean };
  const [spines] = createResource(
    () => `${props.tractate}|${props.page}|${lang()}`,
    async (): Promise<SpinesResp> => {
      try {
        const r = await fetch(
          `/api/statement-spine/${encodeURIComponent(props.tractate)}/${encodeURIComponent(props.page)}?lang=${lang()}`,
        );
        if (!r.ok) return { sections: [], movesComputed: false, failed: true };
        const j = (await r.json()) as { sections?: SectionSpine[]; movesComputed?: boolean };
        return { sections: j.sections ?? [], movesComputed: !!j.movesComputed };
      } catch {
        return { sections: [], movesComputed: false, failed: true };
      }
    },
  );
  const focusedSpine = (): SectionSpine | undefined =>
    (spines()?.sections ?? []).find((s) => s.index === focused());
  // A focused section with no statement nodes: distinguish a fetch failure / cold
  // (moves not computed) from a section that genuinely has none — so the band is
  // never just silently empty when you click it.
  const focusedEmptyReason = (): 'loading' | 'failed' | 'cold' | 'none' | null => {
    if (focused() == null || !focusedSpine() || (focusedSpine()?.spine.nodes.length ?? 0) > 0)
      return null;
    if (spines.loading) return 'loading';
    if (spines()?.failed) return 'failed';
    return spines()?.movesComputed ? 'none' : 'cold';
  };
  // The selected statement WITHIN the focused section — its per-move detail
  // (synthesis + Q&A) renders below the map. Clears when the focused section
  // changes; the daf-side highlight is owned by the detail card's header.
  const [selectedStmt, setSelectedStmt] = createSignal<string | null>(null);
  const [highlightedMove, setHighlightedMove] = createSignal<string | null>(null);
  // The focused section drives the daf highlight. Two effects, deliberately
  // split so they don't fight:
  //
  //  1. Reset the per-statement selection when the FOCUS changes (a map-node
  //     click). Depends ONLY on focused(), so a mere sections() reload (SWR /
  //     daf-view refresh) can't wipe a statement the reader just picked.
  //
  //  2. Paint the WHOLE focused section on the daf — unless a statement is
  //     selected, in which case its narrower move-range highlight (set by
  //     onHighlightMove) owns the band. The reader sits in the Overview (kind
  //     'argument-overview'), where DafViewer's own section-wide paint never
  //     runs (that's gated to the legacy 'argument' card), so this is the only
  //     section-highlight path. The paint is deferred one animation frame: on
  //     the very first open, DafViewer.setSidebar clears the move band as the
  //     card switches in, and that synchronous clear would otherwise wipe the
  //     section highlight before it ever rendered. The frame is cancelled on
  //     cleanup so a pending paint can't fire after the card closes or focus
  //     moves on. The section's seg range carries no token offsets, so the
  //     full span lights up.
  createEffect(
    () => focused(),
    () => {
      setSelectedStmt(null);
      setHighlightedMove(null);
    },
  );
  createEffect(
    () => {
      const fi = focused();
      if (selectedStmt() != null) return null; // a selected statement owns the highlight
      return { fi, sec: sections()[fi] };
    },
    (v) => {
      if (!v) return;
      const { fi, sec } = v;
      const range =
        sec && typeof sec.startSegIdx === 'number' && typeof sec.endSegIdx === 'number'
          ? { start: sec.startSegIdx, end: sec.endSegIdx, key: `section-${fi}` }
          : null;
      const paint = () => {
        if (focused() === fi && selectedStmt() == null) props.onHighlightRange?.(range);
      };
      if (typeof requestAnimationFrame !== 'function') {
        paint();
        return;
      }
      const id = requestAnimationFrame(paint);
      return () => cancelAnimationFrame(id);
    },
  );
  const selectedMove = (): ArgumentMoveInstance | undefined =>
    focusedSpine()?.moves.find((m) => m.fields.id === selectedStmt());
  const onHighlightMove = (m: ArgumentMoveInstance | null): void => {
    setHighlightedMove(m ? m.fields.id : null);
    props.onHighlightRange?.(
      m
        ? {
            start: m.startSegIdx,
            end: m.endSegIdx,
            key: m.fields.id,
            tokenStart: m.fields.tokenStart,
            tokenEnd: m.fields.tokenEnd,
          }
        : null,
    );
  };
  // Clicking a statement node selects it (its detail shows below) AND highlights
  // its range on the daf in one gesture — the move carries tokenStart/tokenEnd
  // for word-precise highlighting.
  const selectStatement = (id: string): void => {
    setSelectedStmt(id);
    onHighlightMove(focusedSpine()?.moves.find((m) => m.fields.id === id) ?? null);
  };
  const selectSection = (sectionIndex: number): void => {
    const selection = overviewSelectionForSection(sectionIndex);
    setFocused(selection.focusedSectionIndex);
    setSelectedStmt(selection.selectedStatementId);
    setHighlightedMove(selection.highlightedMoveId);
    if (incomingFocus() !== selection.focusedSectionIndex) {
      echoedFocus = selection.focusedSectionIndex;
      reportFocus(selection.focusedSectionIndex);
    }
    afterPaint(() => {
      if (summaryEl?.isConnected) revealInPanel(summaryEl);
    });
  };
  // A selected statement's detail mounts below the map: center it in the
  // panel and pulse it once (desktop aside and phone sheet alike).
  const revealDetail = (el?: HTMLElement): void => {
    if (el) afterPaint(() => el.isConnected && revealInPanel(el));
  };

  // Hovering a map node previews its text on the daf; leaving restores the
  // selection's highlight. Touch never hovers (GraphView skips it): a tap
  // selects, which highlights the same way.
  const sectionRange = (index: number): HighlightRange | null => {
    const sec = sections()[index];
    return sec && typeof sec.startSegIdx === 'number' && typeof sec.endSegIdx === 'number'
      ? { start: sec.startSegIdx, end: sec.endSegIdx, key: `section-${index}` }
      : null;
  };
  const selectionRange = (): HighlightRange | null => {
    const m = selectedMove();
    return m
      ? {
          start: m.startSegIdx,
          end: m.endSegIdx,
          key: m.fields.id,
          tokenStart: m.fields.tokenStart,
          tokenEnd: m.fields.tokenEnd,
        }
      : sectionRange(focused());
  };
  // Only a live preview is restored on leave, and never after the panel has
  // closed: a map that unmounts under the pointer reports its last "leave"
  // afterwards, and must not repaint a highlight the reader just cleared.
  let previewing = false;
  let open = true;
  onCleanup(() => {
    open = false;
  });
  const hoverMap = (target: { section: number; statement?: StatementNode } | null): void => {
    if (!open || (!target && !previewing)) return;
    previewing = !!target;
    const s = target?.statement;
    props.onHighlightRange?.(
      !target
        ? selectionRange()
        : s
          ? {
              start: s.startSegIdx,
              end: s.endSegIdx,
              key: s.id,
              tokenStart: s.tokenStart,
              tokenEnd: s.tokenEnd,
            }
          : sectionRange(target.section),
    );
  };

  // Split the daf's sections into discussion maps. With no flow yet (cold), each
  // section is its own group; once the flow loads they merge into real sugyot.
  const groups = () => groupSectionsBySugya(sections().length, connections());

  // Cross-page continuation: does the previous daf continue INTO this one (so
  // the first map carries over), and does this daf continue onto the next (so
  // the last map spills forward)? Read from the cached cross-daf bridges.
  const [bridge] = createResource(
    () => `${props.tractate}|${props.page}`,
    async (): Promise<{
      prev: string | null;
      next: string | null;
      fromPrev: boolean;
      toNext: boolean;
    }> => {
      // The tractate-spine neighborhood in one read (GET /api/spine assembles
      // both cross-daf bridges server-side). Falls back to local page
      // arithmetic + no-continuation on any failure.
      const fallback = {
        prev: adjacentAmud(props.tractate, props.page, -1),
        next: adjacentAmud(props.tractate, props.page, 1),
        fromPrev: false,
        toNext: false,
      };
      try {
        const r = await fetch(
          `/api/spine/${encodeURIComponent(props.tractate)}/${encodeURIComponent(props.page)}`,
        );
        if (!r.ok) return fallback;
        const d = (await r.json()) as {
          prev: string | null;
          next: string | null;
          fromPrev?: boolean;
          toNext?: boolean;
        };
        return { prev: d.prev, next: d.next, fromPrev: !!d.fromPrev, toNext: !!d.toNext };
      } catch {
        return fallback;
      }
    },
  );

  // The daf's per-section exit marks (GET /api/links computes them from the
  // unified link graph): the off-node connections — cross-daf parallels, cites,
  // pesukim, halacha — anchored to each section, keyed by section start seg. Each
  // section node in the maps places them as click-to-expand exit markers, so the
  // cross-references live ON the section that owns them (retiring the old
  // detached chip list).
  const [sectionExits] = createResource(
    () => `${props.tractate}|${props.page}`,
    async (): Promise<Record<number, SectionExit[]>> => {
      try {
        const r = await fetch(
          `/api/links/${encodeURIComponent(props.tractate)}/${encodeURIComponent(props.page)}`,
        );
        if (!r.ok) return {};
        return (
          ((await r.json()) as { sectionExits?: Record<number, SectionExit[]> }).sectionExits ?? {}
        );
      } catch {
        return {};
      }
    },
  );

  // Adjacent-amud page label for the continuation caption: Hebrew daf form
  // ('ב.') in he mode, the raw '2a' slug in en.
  const pageRef = (p: string | null): string => (p ? (lang() === 'he' ? pageLabelHe(p) : p) : '');

  // Cross-page continuation hint: a muted caption, not a chip. Subtle on
  // purpose — it's an aside, not a heading (no fill, no border, no bold).
  const crossLabel = (text: string): JSX.Element => (
    <div
      style={{
        'font-size': '0.66rem',
        'font-weight': 400,
        color: '#9ca3af',
        'letter-spacing': '0.02em',
        padding: '0.1rem 0.15rem',
        margin: '0.05rem 0',
      }}
    >
      {text}
    </div>
  );

  const activeSummary = createMemo<DafPhysicalSummary>(() => {
    const passed = props.extras?.physicalSummary as DafPhysicalSummary | undefined;
    if (passed && passed.regions.length === sections().length) return passed;
    return buildDafPhysicalSummary({
      tractate: props.tractate,
      page: props.page,
      sections: sections(),
      spines: spines()?.sections ?? [],
      profiles: [] as SectionTypeProfileLite[],
    });
  });

  const regionColorByIdx = createMemo(() => {
    const map = new Map<number, string>();
    for (const r of activeSummary().regions) {
      map.set(r.index, REGION_STYLE[r.kind].fill);
    }
    return map;
  });

  return (
    <Show
      when={sections().length > 0}
      fallback={
        <p dir="auto" style={EMPTY_STATE_STYLE}>
          {t('overview.empty')}
        </p>
      }
    >
      {/* One flow-graph map per discussion. Multiple maps = multiple sugyot on
            the daf; the cross-page flags show where a discussion runs past the
            page break. Until the flow resolves we have no connections, so we
            show a loading state rather than disconnected, link-less nodes. */}
      <Show
        when={mapsReady()}
        fallback={
          <div
            style={{
              display: 'flex',
              'align-items': 'center',
              gap: '0.6rem',
              padding: '0.7rem 0.2rem',
              color: '#666',
              'font-size': '0.82rem',
              'font-style': 'italic',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: '0.85rem',
                height: '0.85rem',
                'border-radius': '50%',
                border: '2px solid #d6d3d1',
                'border-top-color': 'var(--accent)',
                animation: 'daf-spin 0.8s linear infinite',
                'flex-shrink': 0,
              }}
            />
            {t('overview.mapping')}
          </div>
        }
      >
        <DafShapeVisual
          summary={activeSummary()}
          sugyaGroups={groups()}
          activeIndex={focused()}
          bridge={bridge()}
          weightLens={props.extras?.weightLens as WeightLens | undefined}
          onWeightLensChange={
            props.extras?.onWeightLensChange as ((l: WeightLens) => void) | undefined
          }
          onSelect={selectSection}
          onHover={(idx) => hoverMap(idx == null ? null : { section: idx })}
        />

        <For each={groups()}>
          {(grp) => {
            const hasFirst = grp.includes(0);
            const hasLast = grp.includes(sections().length - 1);
            // Cached spines may arrive after the section list. The horizontal
            // view uses every loaded spine; compact mode opens one section.
            const grpNodes = createMemo(() =>
              grp.map((i) => ({
                index: i,
                title: sections()[i].title,
                badgeColor: regionColorByIdx().get(i),
                exits: sectionExits()?.[sections()[i].startSegIdx ?? -1] ?? [],
                statements: spines()?.sections.find((s) => s.index === i)?.spine.nodes,
                statementLinks: spines()?.sections.find((s) => s.index === i)?.spine.links,
              })),
            );
            return (
              <div style={{ 'margin-bottom': '0.7rem' }}>
                <Show when={hasFirst && bridge()?.fromPrev}>
                  {crossLabel(t('overview.continuesFrom', { page: pageRef(bridge()!.prev) }))}
                </Show>
                <ArgumentFlowGraph
                  passage={{ tractate: props.tractate, page: props.page }}
                  nodes={grpNodes()}
                  connections={connections()}
                  activeIndex={focused()}
                  onSelect={selectSection}
                  selectedStatementId={selectedStmt()}
                  onSelectStatement={selectStatement}
                  onHover={hoverMap}
                />
                <Show when={hasLast && bridge()?.toNext}>
                  {crossLabel(t('overview.continuesOnto', { page: pageRef(bridge()!.next) }))}
                </Show>
              </div>
            );
          }}
        </For>
        {/* The "extra" follows the map's selection level. Parent-section focus
            gets the existing argument.synthesis paragraph — already prefetched
            and explicitly written as a section overview, not a move recap.
            Selecting a nested statement swaps this slot to its per-move
            synthesis + Q&A. */}
        <Show
          keyed
          when={overviewShowsSectionSummary(selectedStmt()) ? sections()[focused()] : undefined}
        >
          {(section) => (
            <div
              data-overview-detail="section"
              ref={(el) => {
                summaryEl = el;
              }}
              style={{
                'margin-top': '0.5rem',
                'padding-top': '0.7rem',
                'border-top': '1px solid #ece9df',
              }}
            >
              <Synthesis
                markId="argument"
                instance={argumentSynthInstance(section)}
                instanceKey={argumentInstanceKey(section)}
                tractate={props.tractate}
                page={props.page}
              />
            </div>
          )}
        </Show>
        {/* keyed: re-mount ArgumentMoveCard per selected statement so its synthesis
            + Q&A (which capture the move at setup) update when the selection changes. */}
        <Show keyed when={selectedMove()}>
          {(m) => (
            <div
              data-overview-detail="move"
              ref={(el) => revealDetail(el)}
              style={{
                'margin-top': '0.5rem',
                'padding-top': '0.7rem',
                'border-top': '1px solid #ece9df',
              }}
            >
              <ArgumentMoveCard
                move={m}
                tractate={props.tractate}
                page={props.page}
                highlightedMoveId={highlightedMove()}
                onHighlightMove={onHighlightMove}
              />
            </div>
          )}
        </Show>
        {/* A focused section with no statements is never silently blank — say why. */}
        <Show when={focusedEmptyReason()}>
          {(reason) => (
            <div
              style={{
                'margin-top': '0.5rem',
                'padding-top': '0.7rem',
                'border-top': '1px solid #ece9df',
                color: '#999',
                'font-style': 'italic',
                'font-size': '0.85rem',
              }}
            >
              {t(`overview.stmt.${reason()}`)}
            </div>
          )}
        </Show>
      </Show>
    </Show>
  );
}

function ArgumentOverviewPreview(props: SpecialBlockProps): JSX.Element {
  const sections = (): Section[] => (props.extras?.sections as Section[]) ?? [];
  const onOpenMap = (): ((focus?: number) => void) | undefined =>
    props.extras?.onOpenMap as ((focus?: number) => void) | undefined;
  const onOpenBackground = (): (() => void) | undefined =>
    props.extras?.onOpenBackground as (() => void) | undefined;
  const onOpenTidbit = (): (() => void) | undefined =>
    props.extras?.onOpenTidbit as (() => void) | undefined;
  const onOpenHalacha = (): ((index: number, topic?: string) => void) | undefined =>
    props.extras?.onOpenHalacha as ((index: number, topic?: string) => void) | undefined;
  const onOpenStory = (): ((index: number, title?: string) => void) | undefined =>
    props.extras?.onOpenStory as ((index: number, title?: string) => void) | undefined;

  const [openId, setOpenId] = createSignal<string | null>(null);

  const summary = createMemo<DafPhysicalSummary>(() => {
    const passed = props.extras?.physicalSummary as DafPhysicalSummary | undefined;
    if (passed && passed.regions.length > 0) return passed;
    return buildDafPhysicalSummary({
      tractate: props.tractate,
      page: props.page,
      sections: sections(),
      spines: [],
      profiles: [],
    });
  });

  const brief = createMemo(() => readDafOverviewBrief(props.tractate, props.page));

  const toggleItem = (item: OverviewContextItem) => {
    const next = openId() === item.id ? null : item.id;
    setOpenId(next);
    if (!next) {
      props.onHighlightRange?.(null);
      return;
    }
    if (typeof item.startSeg === 'number') {
      props.onHighlightRange?.({
        start: item.startSeg,
        end: item.endSeg ?? item.startSeg,
        key: `overview-ctx-${item.id}`,
      });
    } else {
      props.onHighlightRange?.(null);
    }
  };

  const runAction = (action: NonNullable<OverviewContextItem['action']>) => {
    if (action.kind === 'halacha') onOpenHalacha()?.(action.index ?? 0, action.matchTitle);
    else if (action.kind === 'story') onOpenStory()?.(action.index ?? 0, action.matchTitle);
    else if (action.kind === 'tidbit') onOpenTidbit()?.();
    else if (action.kind === 'background') onOpenBackground()?.();
  };

  return (
    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.85rem' }}>
      {/* 1. Calm Skyline preview linking to Argument Map */}
      <Show when={summary().regions.length > 0}>
        <DafShapeVisual
          compact
          summary={summary()}
          activeIndex={-1}
          onSelect={(idx) => onOpenMap()?.(idx)}
          onHover={(idx) => {
            if (idx == null) {
              props.onHighlightRange?.(null);
              return;
            }
            const sec = sections()[idx];
            if (sec && typeof sec.startSegIdx === 'number') {
              props.onHighlightRange?.({
                start: sec.startSegIdx,
                end: sec.endSegIdx ?? sec.startSegIdx,
                key: `overview-preview-${idx}`,
              });
            }
          }}
          onOpenFullMap={() => onOpenMap()?.()}
        />
      </Show>

      {/* 2. ONE single collapsed context list tailored to this Overview */}
      <Show when={brief().contextItems.length > 0}>
        <div>
          <div
            style={{
              display: 'flex',
              'align-items': 'center',
              'justify-content': 'space-between',
              'margin-bottom': '0.35rem',
            }}
          >
            <span
              style={{
                'font-size': '0.67rem',
                'font-weight': 700,
                'letter-spacing': '0.06em',
                'text-transform': 'uppercase',
                color: '#8a7e6e',
              }}
            >
              {t('overview.contextTitle')}
            </span>
            <Show when={brief().totalConceptCount > 0 && onOpenBackground()}>
              <button
                type="button"
                onClick={() => onOpenBackground()?.()}
                style={{
                  border: 'none',
                  background: 'none',
                  padding: 0,
                  color: ACCENTS['daf-background'],
                  'font-family': 'inherit',
                  'font-size': '0.71rem',
                  'font-weight': 600,
                  cursor: 'pointer',
                }}
              >
                {t('overview.allTerms', { count: brief().totalConceptCount })}
              </button>
            </Show>
          </div>

          <div
            style={{
              border: '1px solid #e7e4dc',
              'border-radius': '7px',
              background: '#fff',
              overflow: 'hidden',
            }}
          >
            <For each={brief().contextItems}>
              {(item, idx) => {
                const isOpen = () => openId() === item.id;
                return (
                  <div
                    style={{
                      'border-top': idx() > 0 ? '1px solid #efede7' : 'none',
                      background: isOpen() ? '#fcfbf8' : '#fff',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(item)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        'align-items': 'center',
                        'justify-content': 'space-between',
                        gap: '0.5rem',
                        padding: '0.48rem 0.62rem',
                        border: 'none',
                        background: 'transparent',
                        'text-align': 'left',
                        cursor: 'pointer',
                        font: 'inherit',
                        color: '#222',
                      }}
                    >
                      <span
                        style={{
                          display: 'flex',
                          'align-items': 'flex-start',
                          gap: '0.42rem',
                          'min-width': 0,
                        }}
                      >
                        <span
                          style={{
                            color: '#9a9080',
                            'font-size': '0.7rem',
                            'line-height': 1.45,
                            'flex-shrink': 0,
                          }}
                        >
                          {isOpen() ? '▾' : '▸'}
                        </span>
                        <span
                          style={{
                            'font-size': '0.8rem',
                            'font-weight': isOpen() ? 600 : 500,
                            'line-height': 1.36,
                          }}
                        >
                          <HebraizedWithRabbis text={item.title} />
                        </span>
                      </span>
                      <span
                        style={{
                          'font-size': '0.64rem',
                          'font-weight': 600,
                          color: item.tagColor,
                          opacity: 0.82,
                          'flex-shrink': 0,
                        }}
                      >
                        {t(`overview.tag.${item.tag.toLowerCase()}`)}
                      </span>
                    </button>

                    <Show when={isOpen()}>
                      <div
                        style={{
                          padding: '0 0.72rem 0.58rem 1.45rem',
                          display: 'flex',
                          'flex-direction': 'column',
                          gap: '0.35rem',
                        }}
                      >
                        <For each={item.paragraphs}>
                          {(para) => (
                            <p
                              style={{
                                margin: 0,
                                'font-size': '0.78rem',
                                'line-height': 1.48,
                                color: '#444',
                              }}
                            >
                              <HebraizedWithRabbis text={para} />
                            </p>
                          )}
                        </For>
                        <Show when={item.codes && item.codes.length > 0}>
                          <div style={{ 'font-size': '0.69rem', color: '#6b7280' }}>
                            {t('overview.codifiedIn', { codes: item.codes!.join(', ') })}
                          </div>
                        </Show>
                        <Show when={item.action}>
                          {(act) => (
                            <div>
                              <button
                                type="button"
                                onClick={() => runAction(act())}
                                style={{
                                  border: 'none',
                                  background: 'none',
                                  padding: 0,
                                  color: item.tagColor,
                                  'font-size': '0.72rem',
                                  'font-weight': 600,
                                  cursor: 'pointer',
                                  font: 'inherit',
                                }}
                              >
                                {act().kind === 'halacha'
                                  ? t('overview.openHalacha')
                                  : act().kind === 'story'
                                    ? t('overview.openStory')
                                    : act().kind === 'tidbit'
                                      ? t('overview.openTidbit')
                                      : act().label}
                              </button>
                            </div>
                          )}
                        </Show>
                      </div>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
}

export const ARGUMENT_OVERVIEW_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'argument-overview-maps': ArgumentOverviewMaps,
  'argument-overview-preview': ArgumentOverviewPreview,
};

const ARGUMENT_OVERVIEW_BRIEF_RECIPE: SidebarRecipe = {
  kind: 'argument-overview',
  markId: 'argument-overview',
  titleField: 'title',
  sections: [{ type: 'synthesis' }, { type: 'special', block: 'argument-overview-preview' }],
};

const ARGUMENT_MAP_RECIPE: SidebarRecipe = {
  kind: 'argument-map',
  markId: 'argument-overview',
  titleField: 'title',
  sections: [
    { type: 'special', block: 'argument-overview-maps', deps: ['argument-overview.flow'] },
  ],
};

// ---------------------------------------------------------------------------
// Whole-daf Background: the terms/concepts a reader needs to follow the daf,
// grouped into themed sections. The `daf-background.synthesis` aggregate renders
// a one-sentence orientation; its deps_resolved carries `daf-background.concepts`
// (the themed groups), surfaced below without a second /api/run call.
// ---------------------------------------------------------------------------

function BackgroundTermRow(props: { term: BackgroundTerm }): JSX.Element {
  return (
    <div>
      <div
        style={{
          display: 'flex',
          gap: '0.45rem',
          'align-items': 'baseline',
          'flex-wrap': 'wrap',
          'font-size': '0.86rem',
          'font-weight': 600,
          color: '#222',
        }}
      >
        {/* Hebrew mode shows the Hebrew term alone; the English label
            is only the fallback when the model gave no Hebrew term. */}
        <Show when={lang() !== 'he' || !props.term.termHe}>
          <span>{props.term.term}</span>
        </Show>
        <Show when={props.term.termHe}>
          <span
            dir="rtl"
            style={{
              color: ACCENTS['daf-background'],
              'font-weight': lang() === 'he' ? 600 : 500,
            }}
          >
            {props.term.termHe}
          </span>
        </Show>
      </div>
      <div
        style={{
          'font-size': '0.82rem',
          color: '#444',
          'line-height': 1.5,
          'margin-top': '0.1rem',
        }}
      >
        <HebraizedWithRabbis text={props.term.gloss} />
      </div>
    </div>
  );
}

function BackgroundGroups(props: {
  groups: BackgroundGroup[];
  dafKey: string;
  introText?: string | null;
  overviewText?: string | null;
}): JSX.Element {
  const partitioned = createMemo(() =>
    partitionBackgroundTerms(props.groups, {
      introText: props.introText,
      overviewText: props.overviewText,
    }),
  );

  const [openCats, setOpenCats] = createSignal<Set<BackgroundCategory>>(new Set());

  // Reset collapsed state only when navigating to a different daf
  createEffect(
    () => props.dafKey,
    () => {
      setOpenCats(new Set<BackgroundCategory>());
    },
  );

  const allRestExpanded = createMemo(() => {
    const rest = partitioned().restGroups;
    if (rest.length === 0) return false;
    const open = openCats();
    return rest.every((g) => open.has(g.category));
  });

  const toggleCategory = (cat: BackgroundCategory) => {
    setOpenCats((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const toggleAll = () => {
    if (allRestExpanded()) {
      setOpenCats(new Set<BackgroundCategory>());
    } else {
      setOpenCats(new Set(partitioned().restGroups.map((g) => g.category)));
    }
  };

  const categoryHeading = (cat: BackgroundCategory): string => {
    if (cat === 'legal-concepts' && partitioned().prioritized) {
      return t('background.moreLegal');
    }
    return t(`background.cat.${cat}`);
  };

  return (
    <Show
      when={partitioned().prioritized}
      fallback={
        <div
          style={{
            'margin-top': '0.7rem',
            display: 'flex',
            'flex-direction': 'column',
            gap: '0.95rem',
          }}
        >
          <For each={props.groups}>
            {(g) => (
              <div>
                <div
                  style={{
                    'font-size': '0.68rem',
                    'text-transform': 'uppercase',
                    'letter-spacing': '0.08em',
                    color: ACCENTS['daf-background'],
                    'font-weight': 600,
                    'margin-bottom': '0.4rem',
                  }}
                >
                  {t(`background.cat.${g.category}`)}
                </div>
                <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.55rem' }}>
                  <For each={g.terms}>{(tm) => <BackgroundTermRow term={tm} />}</For>
                </div>
              </div>
            )}
          </For>
        </div>
      }
    >
      <div
        style={{
          'margin-top': '0.75rem',
          display: 'flex',
          'flex-direction': 'column',
          gap: '0.95rem',
        }}
      >
        {/* Top essential concepts — expanded by default */}
        <div>
          <div
            style={{
              'font-size': '0.68rem',
              'text-transform': 'uppercase',
              'letter-spacing': '0.08em',
              color: ACCENTS['daf-background'],
              'font-weight': 600,
              'margin-bottom': '0.45rem',
            }}
          >
            {t('background.keyTitle')}
          </div>
          <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.65rem' }}>
            <For each={partitioned().essential}>{(tm) => <BackgroundTermRow term={tm} />}</For>
          </div>
        </div>

        {/* Remaining categories — collapsed by default until clicked */}
        <Show when={partitioned().restGroups.length > 0}>
          <div>
            <div
              style={{
                display: 'flex',
                'justify-content': 'flex-end',
                'margin-bottom': '0.3rem',
              }}
            >
              <button
                type="button"
                onClick={toggleAll}
                style={{
                  border: 'none',
                  background: 'none',
                  padding: 0,
                  color: ACCENTS['daf-background'],
                  'font-family': 'inherit',
                  'font-size': '0.71rem',
                  'font-weight': 600,
                  cursor: 'pointer',
                }}
              >
                {allRestExpanded() ? t('background.collapseAll') : t('background.expandAll')}
              </button>
            </div>
            <div
              style={{
                border: '1px solid #e7e4dc',
                'border-radius': '7px',
                background: '#fff',
                overflow: 'hidden',
              }}
            >
              <For each={partitioned().restGroups}>
                {(g, idx) => {
                  const isOpen = () => openCats().has(g.category);
                  return (
                    <div
                      style={{
                        'border-top': idx() > 0 ? '1px solid #efede7' : 'none',
                        background: isOpen() ? '#fcfbf8' : '#fff',
                      }}
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen() ? 'true' : 'false'}
                        onClick={() => toggleCategory(g.category)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          'align-items': 'center',
                          'justify-content': 'space-between',
                          gap: '0.5rem',
                          padding: '0.52rem 0.65rem',
                          border: 'none',
                          background: 'transparent',
                          'text-align': 'start',
                          cursor: 'pointer',
                          'font-family': 'inherit',
                          color: '#222',
                        }}
                      >
                        <span
                          style={{
                            display: 'flex',
                            'align-items': 'center',
                            gap: '0.42rem',
                            'font-size': '0.8rem',
                            'font-weight': 600,
                          }}
                        >
                          <span style={{ color: '#9a9080', 'font-size': '0.7rem' }}>
                            {isOpen() ? '▾' : '▸'}
                          </span>
                          <span>{categoryHeading(g.category)}</span>
                        </span>
                        <span
                          style={{
                            'font-size': '0.7rem',
                            'font-weight': 600,
                            color: ACCENTS['daf-background'],
                            background: '#eef4f1',
                            padding: '0.08rem 0.44rem',
                            'border-radius': '999px',
                          }}
                        >
                          {g.terms.length}
                        </span>
                      </button>

                      <Show when={isOpen()}>
                        <div
                          style={{
                            'padding-top': '0.15rem',
                            'padding-bottom': '0.68rem',
                            'padding-inline-start': '1.45rem',
                            'padding-inline-end': '0.72rem',
                            display: 'flex',
                            'flex-direction': 'column',
                            gap: '0.6rem',
                          }}
                        >
                          <For each={g.terms}>{(tm) => <BackgroundTermRow term={tm} />}</For>
                        </div>
                      </Show>
                    </div>
                  );
                }}
              </For>
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}

/** The grouped key-terms/concepts under the daf-background synthesis — read from
 *  the daf-background.concepts leaf, ordered, with an empty state once the
 *  synthesis settles with no groups. */
function DafBackgroundGroups(props: SpecialBlockProps): JSX.Element {
  const groups = createMemo<BackgroundGroup[]>(() => {
    const concepts = props.deps['daf-background.concepts'] as
      | { groups?: BackgroundGroup[] }
      | undefined;
    return orderBackgroundGroups(concepts?.groups);
  });
  const anchorTexts = createMemo(() => {
    void dafViewVersion();
    const l = lang();
    const intro = (
      dafViewWholeDafResult('daf-background.synthesis', props.tractate, props.page, l)?.parsed as
        | { synthesis?: string }
        | undefined
    )?.synthesis;
    const overview = (
      dafViewWholeDafResult('argument-overview.synthesis', props.tractate, props.page, l)?.parsed as
        | { synthesis?: string }
        | undefined
    )?.synthesis;
    return { introText: intro ?? null, overviewText: overview ?? null };
  });
  return (
    <>
      <Show when={groups().length > 0}>
        <BackgroundGroups
          groups={groups()}
          dafKey={`${props.tractate}/${props.page}`}
          introText={anchorTexts().introText}
          overviewText={anchorTexts().overviewText}
        />
      </Show>
      <Show when={props.synthesisResolved && groups().length === 0}>
        <p dir="auto" style={EMPTY_STATE_STYLE}>
          {t('background.empty')}
        </p>
      </Show>
    </>
  );
}

export const DAF_BACKGROUND_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'daf-background-groups': DafBackgroundGroups,
};

// ===========================================================================
// Tidbit body
// -----------
// The whole-daf "did you notice…" chip. One curated reading: a hook + 3-4
// flowing paragraphs, a flavor tag, the sources it rests on, and two honest
// confidence dots (TEXT grounding vs. how editorial the READING is). The essay
// is the tidbit.essay aggregate's OWN parsed output, so it renders via the
// registered mark renderer (registerMarkRenderer below) rather than the deps
// channel the other *Body components use.
// ===========================================================================

const TIDBIT_FLAVOR_KEY = {
  aggadah: 'tidbit.flavor.aggadah',
  'legal-concept': 'tidbit.flavor.legal-concept',
  machloket: 'tidbit.flavor.machloket',
  textual: 'tidbit.flavor.textual',
  'hidden-point': 'tidbit.flavor.hidden-point',
} as const;

const TIDBIT_CONF_KEY = {
  high: 'tidbit.conf.high',
  medium: 'tidbit.conf.medium',
  low: 'tidbit.conf.low',
} as const;

type TidbitConfLevel = keyof typeof TIDBIT_CONF_KEY;

function tidbitConfColor(level: TidbitConfLevel): string {
  return level === 'high' ? '#3f6b3a' : level === 'medium' ? '#a9802f' : '#9c4a1f';
}

function TidbitConf(props: { label: string; level: string }): JSX.Element {
  const lvl = (): TidbitConfLevel =>
    props.level === 'high' || props.level === 'medium' ? props.level : 'low';
  return (
    <span style={{ display: 'inline-flex', 'align-items': 'center', gap: '0.3rem' }}>
      <span>{props.label}</span>
      <span
        style={{
          display: 'inline-block',
          width: '0.5rem',
          height: '0.5rem',
          'border-radius': '50%',
          'background-color': tidbitConfColor(lvl()),
        }}
      />
      <span>{t(TIDBIT_CONF_KEY[lvl()])}</span>
    </span>
  );
}

interface TidbitSource {
  ref?: string;
  note?: string;
}

function TidbitEssayView(parsed: Record<string, unknown>): JSX.Element {
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const flavor = str(parsed.flavor);
  const hook = str(parsed.hook);
  const paragraphs = Array.isArray(parsed.paragraphs)
    ? (parsed.paragraphs as unknown[]).filter((p): p is string => typeof p === 'string')
    : [];
  const sources = Array.isArray(parsed.sources) ? (parsed.sources as TidbitSource[]) : [];
  const textConf = str(parsed.textConfidence);
  const readingConf = str(parsed.readingConfidence);
  const flavorKey = TIDBIT_FLAVOR_KEY[flavor as keyof typeof TIDBIT_FLAVOR_KEY];
  return (
    <div>
      <Show when={flavorKey}>
        <div
          style={{
            'font-size': '0.66rem',
            'letter-spacing': '0.12em',
            'text-transform': 'uppercase',
            'font-weight': 700,
            color: ACCENTS.tidbit,
            'margin-bottom': '0.5rem',
          }}
        >
          {t(flavorKey!)}
        </div>
      </Show>
      <Show when={hook}>
        <p
          style={{
            margin: '0 0 0.85rem',
            'font-size': '1.02rem',
            'line-height': 1.4,
            'font-weight': 600,
            color: '#1f1b18',
          }}
        >
          <HebraizedWithRabbis text={hook} />
        </p>
      </Show>
      <For each={paragraphs}>
        {(p) => (
          <p
            style={{
              margin: '0 0 0.7rem',
              'font-size': '0.92rem',
              'line-height': 1.62,
              color: '#2b2622',
            }}
          >
            <HebraizedWithRabbis text={p} />
          </p>
        )}
      </For>
      <Show when={sources.length > 0}>
        <div style={{ 'margin-top': '0.9rem' }}>
          <div
            style={{
              'font-size': '0.62rem',
              'letter-spacing': '0.1em',
              'text-transform': 'uppercase',
              color: '#a99c83',
              'margin-bottom': '0.4rem',
            }}
          >
            {t('tidbit.sources')}
          </div>
          <div
            style={{
              display: 'flex',
              'flex-wrap': 'wrap',
              gap: '0.3rem 0.4rem',
              'align-items': 'baseline',
            }}
          >
            <For each={sources}>
              {(s) => (
                <span
                  title={str(s.note)}
                  style={{
                    'font-size': '0.72rem',
                    color: '#6b6256',
                    'border-bottom': '1px dotted #c9bb9e',
                    cursor: 'default',
                    'white-space': 'nowrap',
                    'max-width': '100%',
                    overflow: 'hidden',
                    'text-overflow': 'ellipsis',
                  }}
                >
                  {str(s.ref)}
                </span>
              )}
            </For>
          </div>
        </div>
      </Show>
      <Show when={textConf || readingConf}>
        <div
          style={{
            display: 'flex',
            'flex-wrap': 'wrap',
            gap: '1.1rem',
            'margin-top': '0.75rem',
            'padding-top': '0.55rem',
            'border-top': '1px solid #eee',
            'font-size': '0.66rem',
            'font-family': 'ui-monospace, monospace',
            color: '#9a8d76',
          }}
        >
          <Show when={textConf}>
            <TidbitConf label={t('tidbit.conf.text')} level={textConf} />
          </Show>
          <Show when={readingConf}>
            <TidbitConf label={t('tidbit.conf.reading')} level={readingConf} />
          </Show>
        </div>
      </Show>
    </div>
  );
}

// The essay is the tidbit.essay aggregate's own output → render it via the
// per-mark renderer seam in MarkEnrichmentCards (so caching/polling/telemetry
// stay shared) rather than the deps_resolved channel.
registerMarkRenderer('tidbit', TidbitEssayView);
// Bi'yun reuses the same essay renderer (its output has no `flavor`, so the
// flavor tag simply doesn't render); only the panel accent + title differ.
registerMarkRenderer('biyun', TidbitEssayView);
// tidbit + biyun are recipe-driven (TIDBIT_RECIPE / BIYUN_RECIPE → CARD_DEFS):
// header + synthesis, the essay rendering through the seam registered above.

interface PasukDetail {
  ref: string;
  heRef: string | null;
  he: string;
  en: string;
  prevRef: string | null;
  nextRef: string | null;
  error?: string;
}

async function fetchPasuk(ref: string): Promise<PasukDetail> {
  const res = await fetch(`/api/pasuk?ref=${encodeURIComponent(ref)}`);
  return res.json() as Promise<PasukDetail>;
}

// ===========================================================================
// Rabbi body
// ---------
// Top    : name + nameHe + era/region/places meta line
// Middle : synthesis paragraph (existing MarkEnrichmentCards on `rabbi`).
//          Synthesis aggregate's deps_resolved carries rabbi.relationships,
//          rabbi.geography, and both .evidence enrichments.
// Below  : Interactions (RabbiInteractions) + RabbiGeographyCard read from those resolved
//          deps. Items the daf actually mentions (via .evidence) get a
//          soft-highlight and clicking them paints the daf range.
// ===========================================================================
// Rabbi card — converted to a recipe (RABBI_RECIPE below). Its three custom
// sections are NAMED special blocks: the formatted meta line (generation / era /
// region / places, with the generation dot), the connections (Interactions), and the places
// timeline. The mark synthesis still receives the FLAT {name,…} instance via the
// recipe's synthInstance, so the rabbi mark_input — and its cache — is unchanged.

// Output of the EXPERIMENTAL rabbi.identity.pin producer — an IdentifiedRabbi
// plus the disambiguation verdict (genSource 'ai-pin' on a confident pick,
// 'ambiguous'/'none' otherwise). Mirrors the worker's RabbiPin.
interface RabbiPin extends IdentifiedRabbi {
  genSource?: string;
  confidence?: string;
  reason?: string;
  homonyms?: number;
}

// Formatted identity meta: generation label + era + region + places, with the
// generation-color dot. Prefers the resolved rabbi.identity (deps) over the
// possibly-stub instance the rabbi was opened with.
function RabbiMeta(props: SpecialBlockProps): JSX.Element {
  const f = (): Record<string, unknown> => props.instance.fields;
  const identity = (): IdentifiedRabbi | undefined => {
    if (f().registryIdentity || f().identityStatus === 'reviewed_person')
      return f() as unknown as IdentifiedRabbi;
    const i = props.deps['rabbi.identity'] as IdentifiedRabbi | undefined;
    return i && typeof i.name === 'string' ? i : undefined;
  };
  const homonymCount = (): number =>
    typeof f().homonyms === 'number' ? (f().homonyms as number) : 0;
  // When the grounder gave up on this homonym, ask rabbi.identity.pin to choose
  // the most-likely bearer. A confident pin lets the header agree with the bio
  // prose (which already names the famous bearer) instead of showing
  // "generation uncertain". Fetched lazily on-demand for any ambiguous homonym
  // (the pin is not warmed / not a synthesis dep) and cached per daf+name;
  // benchmarked at 10/10 clear, 0 confidently-wrong before promotion (PR #423).
  const pinEnabled = (): boolean =>
    !identity()?.era && f().genSource === 'ambiguous' && homonymCount() > 1;
  const [pinRes] = createResource(
    () => (pinEnabled() ? { t: props.tractate, p: props.page, key: props.instanceKey } : null),
    async (src) => {
      const r = await runEnrichment('rabbi.identity.pin', src.t, src.p, f(), src.key);
      return r.parsed as RabbiPin;
    },
  );
  // The pin only OVERRIDES the honest verdict when it confidently chose a real
  // bearer ('ai-pin' + slug); a decline / low-confidence lean leaves the honest
  // "uncertain" line untouched.
  const pin = (): RabbiPin | undefined => {
    const r = pinRes();
    return pinEnabled() && r && r.genSource === 'ai-pin' && r.slug ? r : undefined;
  };
  const effGenId = (): GenerationId => (pin()?.generation ?? f().generation) as GenerationId;
  // Homonym note: a confident dev-mode pin reads as "most likely X (N share the
  // name)"; otherwise grounding's honest "generation uncertain — N share this
  // name" (the bare name couldn't be pinned, so don't leave an unexplained gray
  // "unknown" era).
  const homonymNote = (): string | null => {
    const n = homonymCount();
    if (identity()?.era || f().genSource !== 'ambiguous' || n <= 1) return null;
    const p = pin();
    if (p) return t('rabbi.generationLikely', { name: p.name, count: n });
    return t('rabbi.generationUncertain', { count: n });
  };
  return (
    <>
      <PersonEra
        reviewed={identity()?.era}
        generation={
          pin()?.generation ??
          (f().genSource === 'ambiguous'
            ? null
            : effGenId() && effGenId() !== 'unknown'
              ? effGenId()
              : identity()?.generation)
        }
        uncertain={!!pin()}
      />
      <Show when={homonymNote()}>
        <PersonStatus>{homonymNote()}</PersonStatus>
      </Show>
    </>
  );
}

function RabbiLineage(props: SpecialBlockProps): JSX.Element {
  const f = (): Record<string, unknown> => props.instance.fields;
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  // Sages the study is sure about get the "Interactions" box, built from the text.
  // Found by slug when the card has one, else by the Hebrew name (safe: only one-man, one-entry names have a file).
  const lookup = (): { slug: string; nameHe: string } | null => {
    const id = props.deps['rabbi.identity'] as { slug?: unknown; nameHe?: unknown } | undefined;
    const slug = str(f().slug) || (typeof id?.slug === 'string' ? id.slug : '');
    const nameHe = str(f().nameHe) || (typeof id?.nameHe === 'string' ? id.nameHe : '');
    return slug || nameHe ? { slug, nameHe } : null;
  };
  const [slug] = createResource(
    lookup,
    async (q) => q.slug || (q.nameHe ? await interactionsSlugForName(q.nameHe) : null),
  );
  // The connections read the graph revision the page shows, and nothing until the page has one.
  const page = usePagePins();
  return (
    <Show
      when={!page.required || page.pins()}
      fallback={
        <Show
          when={!page.loading()}
          fallback={<PersonStatus>{t('sourcePerson.loading')}</PersonStatus>}
        >
          <PersonStatus error onRetry={page.retry}>
            {t('sourcePerson.error')}
          </PersonStatus>
        </Show>
      }
    >
      <Show
        when={!slug.loading && slug()}
        fallback={<PersonStatus>{t('person.connectionsEmpty')}</PersonStatus>}
      >
        {(id) => (
          <PersonConnections
            id={id()}
            name={str(f().name)}
            revision={page.pins()?.revision}
            pins={page.pins()}
          />
        )}
      </Show>
    </Show>
  );
}

function RabbiGeography(props: SpecialBlockProps): JSX.Element {
  const geo = (): GeographyData | undefined => {
    if (
      props.instance.fields.registryIdentity ||
      props.instance.fields.identityStatus === 'reviewed_person'
    ) {
      const identity = props.deps['rabbi.identity'] as IdentifiedRabbi | undefined;
      if (identity?.slug !== props.instance.fields.slug) return undefined;
    }
    const g = props.deps['rabbi.geography'] as GeographyData | undefined;
    return g &&
      (g.birthplace ||
        g.primaryStudyPlaces?.length ||
        g.notablePlaces?.length ||
        g.movements?.length)
      ? g
      : undefined;
  };
  const geoEv = (): GeographyEvidence[] => {
    const e = props.deps['rabbi.geography.evidence'] as
      | { evidence?: GeographyEvidence[] }
      | undefined;
    return e?.evidence ?? [];
  };
  const loc = (): LocationInference | null => {
    const l = props.deps['rabbi.location'] as LocationInference | undefined;
    return l && typeof l.place === 'string' && l.place.length > 0 ? l : null;
  };
  return (
    <section class="person-places">
      <h4>{t('person.places')}</h4>
      <Show when={geo()} fallback={<PersonStatus>{t('person.placesEmpty')}</PersonStatus>}>
        {(g) => (
          <div style={{ position: 'relative' }}>
            <InspectDot
              instanceKey={props.instanceKey}
              leafId="rabbi.geography"
              style={{ position: 'absolute', top: '0.2rem', right: 0, 'z-index': 2 }}
            />
            <RabbiTrajectoryMap
              journeyControls
              data={g()}
              evidence={geoEv()}
              location={loc()}
              onHighlightRange={props.onHighlightRange ?? (() => {})}
            />
          </div>
        )}
      </Show>
    </section>
  );
}

// "Across the Talmud" — the accumulated reverse-index (rabbi.observations),
// fetched lazily by the rabbi's canonical slug. The LIVING counterpart to the
// static geography biography above it: it grows as more dapim are studied.
function RabbiObservationsBlock(props: SpecialBlockProps): JSX.Element {
  const slug = (): string | null => {
    const i = props.deps['rabbi.identity'] as IdentifiedRabbi | undefined;
    const explicit = props.instance.fields.slug;
    return typeof explicit === 'string' ? explicit : (i?.slug ?? null);
  };
  return <RabbiObservations slug={slug()} />;
}

/** Display instance ({fields} for the heading + meta). genSource/homonyms are
 *  the grounding stamps RabbiMeta uses to surface homonym uncertainty. */
export function rabbiDisplayInstance(rabbi: IdentifiedRabbi): { fields: Record<string, unknown> } {
  return {
    fields: {
      slug: rabbi.slug,
      name: rabbi.name,
      nameHe: rabbi.nameHe,
      generation: rabbi.generation,
      era: rabbi.era,
      identityStatus: rabbi.identityStatus,
      registryIdentity: rabbi.registryIdentity,
      bio: rabbi.bio,
      region: rabbi.region,
      places: rabbi.places,
      genSource: rabbi.genSource,
      homonyms: rabbi.homonyms,
    },
  };
}
/** The FLAT shape the rabbi mark synthesis expects as mark_input. Cache-key
 *  safe: instanceIdOf keys this shape off `name` (we never set `id`), so the
 *  grounding stamps below don't shift any enrichment cache key. slug/genSource/
 *  homonyms are how the server short-circuits (rabbi.identity / .relationships
 *  / .observations) see the mark's grounding verdict — without them the server
 *  re-resolves by NAME (first-wins, homonym-blind) and can re-pin an
 *  ambiguous "Rav Kahana" to the wrong registry entry. */
export function rabbiSynthInstance(rabbi: IdentifiedRabbi): unknown {
  return {
    name: rabbi.name,
    nameHe: rabbi.nameHe,
    generation: rabbi.generation,
    region: rabbi.region,
    places: rabbi.places,
    ...(rabbi.slug ? { slug: rabbi.slug } : {}),
    ...(rabbi.genSource ? { genSource: rabbi.genSource } : {}),
    ...(typeof rabbi.homonyms === 'number' ? { homonyms: rabbi.homonyms } : {}),
  };
}
export const RABBI_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'rabbi-meta': RabbiMeta,
  'rabbi-reviewed-biography': (props) => (
    <section class="sage-biography">
      <h4>{t('person.biography')}</h4>
      <Show
        when={typeof props.instance.fields.bio === 'string' && props.instance.fields.bio}
        fallback={<PersonStatus>{t('sages.bio.empty')}</PersonStatus>}
      >
        {(bio) => (
          <p class="sage-prose" dir="ltr" lang="en">
            {bio()}
          </p>
        )}
      </Show>
    </section>
  ),
  'rabbi-lineage': RabbiLineage,
  'rabbi-geography': RabbiGeography,
  'rabbi-observations': RabbiObservationsBlock,
};

// ===========================================================================
// Halacha body
// ------------
// Top   : topic title + Hebrew label + anchor excerpt
// Mid   : synthesis paragraph via MarkEnrichmentCards(markId="halacha"). Its
//         deps_resolved carries halacha.codification, halacha.practical,
//         halacha.disputes.
// Below : structured RulingRows (Mishneh Torah / Tur / Shulchan Aruch / Rema),
//         Practical card (lechatchila/bedieved/applies-when/exceptions),
//         Disputes card (rendered only when non-empty).
// ===========================================================================

interface PracticalRow {
  when: string;
  value: string;
}
interface PracticalData {
  shape: 'best-fallback' | 'statement' | 'taxonomy';
  best: string;
  fallback: string;
  statement: string;
  rows: PracticalRow[];
  note: string;
  /** The linked code ref the answer rests on (v6+); absent on older entries. */
  basis?: string;
}
/** Old practical shape, still served during the cache-bump stale window
 *  (stale-while-revalidate). Normalized into the new shape so the card renders
 *  cleanly until the v5 value lands. */
interface PracticalLegacy {
  lechatchila?: string;
  bedieved?: string;
  appliesWhen?: string[];
  exceptions?: string[];
  prose?: string;
}
function normalizePractical(raw: unknown): PracticalData | undefined {
  const d = raw as (Partial<PracticalData> & PracticalLegacy) | undefined;
  if (!d) return undefined;
  if (typeof d.shape === 'string') return d as PracticalData;
  // Legacy → best-fallback, dropping the retired appliesWhen pills; the most
  // important old exception becomes the single note.
  if (typeof d.prose === 'string' || typeof d.lechatchila === 'string') {
    return {
      shape: 'best-fallback',
      best: d.lechatchila ?? '',
      fallback: d.bedieved ?? '',
      statement: '',
      rows: [],
      note: (d.exceptions ?? []).filter(Boolean)[0] ?? '',
    };
  }
  return undefined;
}
interface DisputePosition {
  voice: string;
  side: 'a' | 'b' | 'neutral';
  stance: string;
  ref: string;
}
interface DisputeData {
  present: boolean;
  axis: string;
  label: string;
  positions: DisputePosition[];
  sephardi: string;
  ashkenazi: string;
  settled: string;
}

// Halacha codes: a plain list of the Rambam / Tur / Shulchan Aruch refs Sefaria
// links to THIS topic's lines of the daf (GET /api/halacha-text?start=&end=),
// each with its own text. The Shulchan Aruch row splits out the Rema's printed
// glosses. The AI's one-line summary (halacha.codification) is shown only on a
// row whose ref it names, so every row is a real, linked source.
function HalachaCodes(props: SpecialBlockProps): JSX.Element {
  const codification = (): CodificationData | undefined => {
    const d = props.deps['halacha.codification'] as CodificationData | undefined;
    return d && typeof d === 'object' ? d : undefined;
  };
  const [codes] = createResource(() => {
    const range = lineRangeOf(props.instance);
    return range ? { tractate: props.tractate, page: props.page, ...range } : false;
  }, fetchTopicCodes);
  // Nearby-line codes show only once the AI summary cites them (visibleCodes).
  const shown = () => visibleCodes(codes() ?? [], codification());
  return (
    <SectionCard
      label="halacha.codification"
      inspect={{ instanceKey: props.instanceKey, leafId: 'halacha.codification' }}
    >
      <Show when={!codes.loading} fallback={<div style={CODE_MUTED}>…</div>}>
        <Show
          when={shown().length > 0}
          fallback={<div style={CODE_MUTED}>{t('halacha.codes.none')}</div>}
        >
          <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.75rem' }}>
            <For each={shown()}>
              {(c) => (
                <For each={c.refs}>
                  {(r) => (
                    <HalachaCodeRow
                      codifier={c}
                      code={r}
                      summary={summaryFor(codification(), c.id, r.ref)}
                      remaSummary={
                        c.id === 'shulchan-aruch' ? remaSummaryFor(codification(), r.ref) : ''
                      }
                    />
                  )}
                </For>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </SectionCard>
  );
}

const CODE_MUTED: JSX.CSSProperties = { 'font-size': '0.8rem', color: '#8a857a' };
const CODE_TAG: JSX.CSSProperties = {
  'font-size': '0.62rem',
  'text-transform': 'uppercase',
  'letter-spacing': '0.05em',
  color: '#8a7a4f',
};
const CODE_HE: JSX.CSSProperties = {
  margin: '0.3rem 0 0',
  'font-size': '0.9rem',
  'line-height': 1.7,
  'text-align': 'right',
  color: '#2a2723',
};

// Clamp a long code text (a whole Tur siman) to a few lines until opened.
function clampStyle(open: boolean, lines: number): JSX.CSSProperties {
  return open
    ? {}
    : {
        display: '-webkit-box',
        '-webkit-line-clamp': String(lines),
        '-webkit-box-orient': 'vertical',
        overflow: 'hidden',
      };
}

function HalachaCodeRow(props: {
  codifier: TopicCodifier;
  code: TopicCodeRef;
  summary: string;
  remaSummary: string;
}): JSX.Element {
  const [open, setOpen] = createSignal(false);
  const labelKey = (): CatalogKey | undefined => CODIFIER_LABEL_KEY[props.codifier.id];
  const long = (): boolean =>
    props.code.hebrew.length > 220 || props.code.english.length > 0 || !!props.code.rema?.length;
  return (
    <div style={{ 'border-left': '2px solid #e3ddcb', 'padding-left': '0.6rem' }}>
      <div
        style={{ display: 'flex', 'align-items': 'baseline', gap: '0.45rem', 'flex-wrap': 'wrap' }}
      >
        <span style={{ 'font-size': '0.86rem', 'font-weight': 600, color: '#2a2723' }}>
          {labelKey() ? t(labelKey() as CatalogKey) : props.codifier.short}
        </span>
        <a
          href={sefariaUrl(props.code.ref)}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            'font-size': '0.74rem',
            color: 'var(--link, #3a6ea5)',
            'text-decoration': 'none',
          }}
        >
          {lang() === 'he' && props.code.heRef ? props.code.heRef : props.code.ref}
        </a>
        <Show when={props.code.einMishpat}>
          <span style={CODE_TAG}>{t('halacha.codes.einMishpat')}</span>
        </Show>
      </div>
      <Show when={props.code.match === 'near'}>
        <div style={{ ...CODE_MUTED, 'font-size': '0.72rem', 'margin-top': '0.1rem' }}>
          {t('halacha.codes.near')}
        </div>
      </Show>
      <Show when={props.summary}>
        <div style={{ ...PRACTICAL_TEXT_STYLE, 'margin-top': '0.25rem' }}>
          <HebraizedWithRabbis text={props.summary} />
        </div>
      </Show>
      <Show when={props.code.hebrew}>
        <p dir="rtl" lang="he" style={{ ...CODE_HE, ...clampStyle(open(), 3) }}>
          {props.code.hebrew}
        </p>
      </Show>
      <Show when={open() && props.code.english}>
        <p
          style={{
            margin: '0.3rem 0 0',
            'font-size': '0.78rem',
            'line-height': 1.5,
            color: '#666',
          }}
        >
          {props.code.english}
        </p>
      </Show>
      <Show when={props.code.rema?.length}>
        <div style={{ 'margin-top': '0.45rem' }}>
          <span style={{ 'font-size': '0.8rem', 'font-weight': 600, color: SIDE_COLOR.b }}>
            {t('source.rema')}
          </span>
          <Show when={props.remaSummary}>
            <div style={{ ...PRACTICAL_TEXT_STYLE, 'margin-top': '0.15rem' }}>
              <HebraizedWithRabbis text={props.remaSummary} />
            </div>
          </Show>
          <For each={props.code.rema}>
            {(g) => (
              <p dir="rtl" lang="he" style={{ ...CODE_HE, ...clampStyle(open(), 2) }}>
                {g}
              </p>
            )}
          </For>
        </div>
      </Show>
      <Show when={long()}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{
            ...CODE_MUTED,
            'font-size': '0.72rem',
            background: 'none',
            border: 'none',
            padding: '0.2rem 0 0',
            cursor: 'pointer',
          }}
        >
          {open() ? t('halacha.codes.less') : t('halacha.codes.more')}
        </button>
      </Show>
    </div>
  );
}

// Shape-aware practical "what to do": best/fallback rows, a single statement
// line, or a case→answer map — chosen by `shape`. Plain English leads, Hebrew
// term as a tag. The old applies-when / exceptions pill lists are retired (an
// optional single `note` carries the one key caveat).
const PRACTICAL_LABEL_STYLE: JSX.CSSProperties = {
  'font-size': '0.65rem',
  color: '#999',
  'text-transform': 'uppercase',
  'letter-spacing': '0.06em',
  'margin-bottom': '0.15rem',
};
const PRACTICAL_TEXT_STYLE: JSX.CSSProperties = {
  'font-size': '0.88rem',
  color: '#222',
  'line-height': 1.5,
};

function PracticalLine(props: { heTag: string; label: string; text: string }): JSX.Element {
  return (
    <div style={{ 'margin-bottom': '0.4rem' }}>
      <div style={PRACTICAL_LABEL_STYLE}>
        <span
          lang="he"
          dir="ltr"
          style={{
            'font-family': '"Mekorot Vilna", serif',
            'font-size': '0.85rem',
            'text-transform': 'none',
            color: '#666',
          }}
        >
          {props.heTag}
        </span>
        <span style={{ 'margin-left': '0.35rem' }}>{props.label}</span>
      </div>
      <div style={PRACTICAL_TEXT_STYLE}>
        <HebraizedWithRabbis text={props.text} />
      </div>
    </div>
  );
}

function HalachaPractical(props: SpecialBlockProps): JSX.Element {
  const practical = (): PracticalData | undefined =>
    normalizePractical(props.deps['halacha.practical']);
  return (
    <Show when={practical()}>
      {(pr) => (
        <SectionCard
          label="halacha.practical"
          inspect={{ instanceKey: props.instanceKey, leafId: 'halacha.practical' }}
        >
          <Switch>
            <Match when={pr().shape === 'best-fallback'}>
              <Show when={pr().best}>
                <PracticalLine heTag="לכתחילה" label={t('halacha.lechatchila')} text={pr().best} />
              </Show>
              <Show when={pr().fallback}>
                <PracticalLine heTag="בדיעבד" label={t('halacha.bedieved')} text={pr().fallback} />
              </Show>
            </Match>
            <Match when={pr().shape === 'taxonomy'}>
              {/* Stacked case → value, NOT a 2-column grid: values can be full
                  sentences (a side-by-side column squeezes them to one word per
                  line in the narrow sidebar). The value sits under its case with
                  a left accent — reads cleanly whether short (food → bracha) or
                  a full clause. */}
              <div style={{ display: 'flex', 'flex-direction': 'column', gap: '0.5rem' }}>
                <For each={pr().rows}>
                  {(row) => (
                    <div>
                      <div
                        style={{
                          'font-size': '0.82rem',
                          color: '#555',
                          'line-height': 1.4,
                          'margin-bottom': '0.15rem',
                        }}
                      >
                        <Hebraized text={row.when} capitalize />
                      </div>
                      <div
                        style={{
                          'font-size': '0.88rem',
                          color: '#161616',
                          'font-weight': 500,
                          'line-height': 1.5,
                          'padding-left': '0.6rem',
                          'border-left': '2px solid #e3ddcb',
                        }}
                      >
                        <HebraizedWithRabbis text={row.value} />
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Match>
            <Match when={pr().shape === 'statement'}>
              <div style={PRACTICAL_TEXT_STYLE}>
                <HebraizedWithRabbis text={pr().statement} />
              </div>
            </Match>
          </Switch>
          <Show when={pr().note}>
            <div
              style={{
                'margin-top': '0.5rem',
                'font-size': '0.8rem',
                color: '#6b5e3a',
                background: '#fcf7ea',
                border: '1px solid #ecdfbe',
                'border-radius': '5px',
                padding: '0.4rem 0.55rem',
                'line-height': 1.45,
              }}
            >
              <span style={{ 'font-weight': 600 }}>{t('halacha.note')}: </span>
              <HebraizedWithRabbis text={pr().note} />
            </div>
          </Show>
          <Show when={pr().basis}>
            {(basis) => (
              <div style={{ ...CODE_MUTED, 'font-size': '0.74rem', 'margin-top': '0.45rem' }}>
                {t('halacha.basis')}{' '}
                <For
                  each={basis()
                    .split(/\s*;\s*/)
                    .filter(Boolean)}
                >
                  {(ref, i) => (
                    <>
                      {i() > 0 ? '; ' : ''}
                      <a
                        href={sefariaUrl(ref)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: 'var(--link, #3a6ea5)', 'text-decoration': 'none' }}
                      >
                        {ref}
                      </a>
                    </>
                  )}
                </For>
              </div>
            )}
          </Show>
        </SectionCard>
      )}
    </Show>
  );
}

// Halacha dispute: ONE grounded dispute object — shown only when present. The
// practical consequence (Sephardi / Ashkenazi) leads; the positions are listed
// with a side-colour dot in the Voices palette. Built from codification + the
// dafyomi poskim context (where the daf is ingested).
function HalachaDispute(props: SpecialBlockProps): JSX.Element {
  const dispute = (): DisputeData | undefined => {
    const d = props.deps['halacha.dispute'] as DisputeData | undefined;
    return d && d.present === true ? d : undefined;
  };
  return (
    <Show when={dispute()}>
      {(d) => (
        <SectionCard
          label="halacha.dispute"
          inspect={{ instanceKey: props.instanceKey, leafId: 'halacha.dispute' }}
        >
          <Show when={d().label}>
            <div
              style={{
                'font-weight': 500,
                color: '#333',
                'font-size': '0.88rem',
                'margin-bottom': '0.3rem',
              }}
            >
              {d().label}
              <Show when={d().axis && d().axis !== 'none'}>
                <span
                  style={{
                    'font-size': '0.65rem',
                    color: '#999',
                    'margin-left': '0.4rem',
                    'text-transform': 'uppercase',
                    'letter-spacing': '0.06em',
                  }}
                >
                  {axisLabel(d().axis)}
                </span>
              </Show>
            </div>
          </Show>
          <Show when={d().sephardi || d().ashkenazi}>
            <div
              style={{
                display: 'flex',
                'flex-direction': 'column',
                gap: '0.25rem',
                'margin-bottom': '0.4rem',
              }}
            >
              <Show when={d().sephardi}>
                <div style={{ 'font-size': '0.84rem', 'line-height': 1.45, color: '#222' }}>
                  <span
                    lang="he"
                    dir="ltr"
                    style={{ 'font-family': '"Mekorot Vilna", serif', color: '#1a3e7e' }}
                  >
                    ספרד
                  </span>
                  <span
                    style={{
                      'font-family': 'system-ui, sans-serif',
                      'font-size': '0.68rem',
                      'font-weight': 700,
                      color: '#1a3e7e',
                      margin: '0 0.35rem',
                    }}
                  >
                    SEPHARDI
                  </span>
                  <HebraizedWithRabbis text={d().sephardi} />
                </div>
              </Show>
              <Show when={d().ashkenazi}>
                <div style={{ 'font-size': '0.84rem', 'line-height': 1.45, color: '#222' }}>
                  <span
                    lang="he"
                    dir="ltr"
                    style={{ 'font-family': '"Mekorot Vilna", serif', color: '#7e1a1a' }}
                  >
                    אשכנז
                  </span>
                  <span
                    style={{
                      'font-family': 'system-ui, sans-serif',
                      'font-size': '0.68rem',
                      'font-weight': 700,
                      color: '#7e1a1a',
                      margin: '0 0.35rem',
                    }}
                  >
                    ASHKENAZI
                  </span>
                  <HebraizedWithRabbis text={d().ashkenazi} />
                </div>
              </Show>
            </div>
          </Show>
          <For each={d().positions}>
            {(p) => (
              <div
                style={{
                  'font-size': '0.82rem',
                  'line-height': 1.5,
                  color: '#444',
                  'margin-bottom': '0.2rem',
                  display: 'flex',
                  gap: '0.4rem',
                }}
              >
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    'border-radius': '50%',
                    background: SIDE_COLOR[p.side],
                    'flex-shrink': 0,
                    'margin-top': '0.35rem',
                  }}
                />
                <div>
                  <span style={{ 'font-weight': 600, color: '#222' }}>
                    {nameText(p.voice)}
                    {p.ref ? ` (${nameText(p.ref)})` : ''}:
                  </span>{' '}
                  <HebraizedWithRabbis text={p.stance} />
                </div>
              </div>
            )}
          </For>
          <Show when={d().settled}>
            <div
              style={{
                'font-size': '0.78rem',
                color: '#666',
                'font-style': 'italic',
                'margin-top': '0.25rem',
              }}
            >
              <HebraizedWithRabbis text={d().settled} />
            </div>
          </Show>
        </SectionCard>
      )}
    </Show>
  );
}

// The topic's real daf lines ride along: the halacha leaves use them to pick the
// codes Sefaria links to those lines. The cache key of an English topic derives
// from its title alone, so the range does not change it; a Hebrew title slugs to
// nothing and falls back to a structural hash that includes the range, which now
// matches the key the warm workflow writes (it always sent the real range).
export function halachaInstance(topic: HalachaTopic): {
  fields: Record<string, unknown>;
  startSegIdx: number;
  endSegIdx: number;
} {
  const start = topic.startSegIdx ?? 0;
  return {
    startSegIdx: start,
    endSegIdx: topic.endSegIdx ?? start,
    fields: {
      topic: topic.topic,
      topicHe: topic.topicHe ?? '',
      summary: '',
      excerpt: topic.excerpt ?? '',
    },
  };
}
export const HALACHA_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'halacha-codification': HalachaCodes,
  'halacha-practical': HalachaPractical,
  'halacha-dispute': HalachaDispute,
};

// ---------------------------------------------------------------------------
// Chart (experimental) — the whole card IS the comparison table. The instance
// fields carry {headers, rows, notes}; ChartTableView renders the RTL grid.
// ---------------------------------------------------------------------------

export function chartInstance(chart: ChartTable): {
  fields: Record<string, unknown>;
  startSegIdx: number;
  endSegIdx: number;
} {
  return {
    startSegIdx: chart.startSegIdx ?? 0,
    endSegIdx: chart.endSegIdx ?? chart.startSegIdx ?? 0,
    fields: {
      caption: chart.caption ?? '',
      captionHe: chart.captionHe ?? '',
      headers: chart.headers,
      rows: chart.rows,
      notes: chart.notes ?? [],
      grounded: chart.grounded ?? false,
    },
  };
}

type BiCell = { en?: string; he?: string };
function ChartTableBlock(props: SpecialBlockProps): JSX.Element {
  const f = () =>
    props.instance.fields as {
      headers?: BiCell[];
      rows?: BiCell[][];
      notes?: { marker: string; en?: string; he?: string }[];
    };
  const he = () => lang() === 'he';
  // Resolve each bilingual cell to the reader's language (fall back to the
  // other language if one side is missing).
  const pick = (c: BiCell | undefined): string => (he() ? c?.he || c?.en : c?.en || c?.he) ?? '';
  const headers = () => (f().headers ?? []).map(pick);
  const rows = () => (f().rows ?? []).map((r) => r.map(pick));
  const notes = () =>
    (f().notes ?? []).map((n) => ({
      marker: n.marker,
      text: (he() ? n.he || n.en : n.en || n.he) ?? '',
    }));
  return (
    <Show when={(f().headers?.length ?? 0) > 0 && (f().rows?.length ?? 0) > 0}>
      <ChartTableView
        table={{ headers: headers(), rows: rows(), notes: notes() }}
        dir={he() ? 'rtl' : 'ltr'}
        lang={he() ? 'he' : 'en'}
        accent="#3f6b73"
      />
    </Show>
  );
}

export const CHART_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'chart-table': ChartTableBlock,
};

// ---------------------------------------------------------------------------
// Geography map block — renders the computed `geography` mark's DafGeoModel
// (the two region cards). The model + the daf's interaction callbacks ride in
// via `extras` (the model lives in the mark run, the callbacks in DafViewer);
// the block itself is a thin GeographyMap mount, so the registry-fed mark
// instance — not client-assembled data — is what's drawn.
// ---------------------------------------------------------------------------

/** The geography card's `extras` bundle: the computed model + the daf's
 *  highlight/navigation callbacks, assembled by DafViewer. */
export interface GeographyExtras {
  model: DafGeoModel | null;
  /** True while a dependency mark (rabbi, or places-if-loading) is still
   *  resolving — so an empty/null model isn't yet trustworthy. The block shows
   *  a loading line instead of the terminal "no rabbis" message. */
  loading: boolean;
  activeLocation: string | null;
  activePlace: string | null;
  generationByName: Map<string, GenerationId> | null;
  onHighlightLocation: (cityName: string | null, rabbiNames: string[]) => void;
  onHighlightSingleRabbi: (rabbiName: string, slug?: string) => void;
  onHoverRabbi: (rabbiName: string | null) => void;
  onHighlightPlace: (cityName: string | null) => void;
}

// Real coordinates by canonical city name (the runtime GEO_CITIES now carry
// lat/lng — see geoShapes.ts). Re-resolving here keeps the client independent
// of whether a server-cached DafGeoModel included lat/lng.
const GEO_CITY_LATLNG = new Map(GEO_CITIES.map((c) => [c.name, c] as const));
const GEO_CITY_COLOR = '#6b7280'; // neutral grey for the city anchor dot
const GEO_GEN_FALLBACK = '#9ca3af';
/** Widen the shorter side of a frame until it is square on screen, so two maps
 *  side by side have the same height. GeoMap's width follows the projection:
 *  east-west degrees shrink by cos(latitude). */
function squareBbox(b: {
  lonMin: number;
  lonMax: number;
  latMin: number;
  latMax: number;
}): typeof b {
  const k = Math.cos((((b.latMin + b.latMax) / 2) * Math.PI) / 180);
  const latSpan = b.latMax - b.latMin;
  const lonSpan = (b.lonMax - b.lonMin) * k;
  if (lonSpan < latSpan) {
    const grow = (latSpan - lonSpan) / k / 2;
    return { ...b, lonMin: b.lonMin - grow, lonMax: b.lonMax + grow };
  }
  const grow = (lonSpan - latSpan) / 2;
  return { ...b, latMin: b.latMin - grow, latMax: b.latMax + grow };
}

function GeographyMapBlock(props: SpecialBlockProps): JSX.Element {
  const ex = (): GeographyExtras | undefined => props.extras as GeographyExtras | undefined;
  const model = (): DafGeoModel | null => ex()?.model ?? null;
  const hasMap = (): boolean => !!model() && !model()!.empty;

  // Build the shared GeoMap's points from the daf geography model: one grey
  // anchor dot per city (labelled, the cluster centre) plus one generation-
  // coloured satellite per sage there (unlabelled; GeoMap de-overlaps them).
  const points = createMemo<GeoPoint[]>(() => {
    const m = model();
    if (!m) return [];
    const gen = ex()?.generationByName ?? null;
    const out: GeoPoint[] = [];
    for (const dot of m.dots) {
      const city = GEO_CITY_LATLNG.get(dot.city.name) ?? dot.city;
      if (typeof city.lat !== 'number' || typeof city.lng !== 'number') continue;
      out.push({
        id: dot.city.name,
        name: dot.city.name,
        nameHe: dot.city.nameHe,
        lat: city.lat,
        lng: city.lng,
        color: GEO_CITY_COLOR,
      });
      for (const r of dot.rabbis) {
        const g = gen?.get(r.name);
        const color = (g && GENERATION_BY_ID[g]?.color) || GEO_GEN_FALLBACK;
        out.push({
          id: `${dot.city.name}::${r.name}`,
          name: '',
          lat: city.lat,
          lng: city.lng,
          color,
        });
      }
    }
    return out;
  });

  const onSelect = (p: GeoPoint) => {
    const m = model();
    if (!m || !p.id) return;
    const sep = p.id.indexOf('::');
    if (sep >= 0) {
      const cityName = p.id.slice(0, sep);
      const rabbiName = p.id.slice(sep + 2);
      const slug = m.dots
        .find((d) => d.city.name === cityName)
        ?.rabbis.find((r) => r.name === rabbiName)?.slug;
      drillInto(rabbiName, slug ?? undefined);
      return;
    }
    const dot = m.dots.find((d) => d.city.name === p.id);
    if (!dot) return;
    // Mirror the old map's click: a city the daf mentions highlights the inline
    // .city-marker spans; otherwise highlight that city's sages.
    if (dot.mentions > 0 && dot.mentionNames.length) ex()?.onHighlightPlace(dot.mentionNames[0]);
    else
      ex()?.onHighlightLocation(
        dot.city.name,
        dot.rabbis.map((r) => r.name),
      );
  };

  const [hoveredMover, setHoveredMover] = createSignal<string | null>(null);

  // Trajectory drill-down: clicking a sage (or a migration row) traces that
  // rabbi's life-path on the map (the numbered overlay GeoMap draws), dimming
  // everyone else. Resolve the trajectory's stops to coordinates from
  // GEO_CITIES; dedupe consecutive same-city stops; renumber 1..n.
  const [drillRabbi, setDrillRabbi] = createSignal<string | null>(null);
  const drillInto = (name: string, slug?: string) => {
    ex()?.onHighlightSingleRabbi(name, slug);
    setDrillRabbi(name);
  };
  const trajectory = createMemo<GeoTrajectoryStop[] | undefined>(() => {
    const name = drillRabbi();
    if (!name) return undefined;
    const tr = model()?.trajectories?.find((t) => t.name === name);
    if (!tr) return undefined;
    const stops: GeoTrajectoryStop[] = [];
    let lastCity: string | null = null;
    for (const s of tr.stops) {
      if (!s.cityName || s.cityName === lastCity) continue;
      const city = GEO_CITY_LATLNG.get(s.cityName);
      if (!city || typeof city.lat !== 'number' || typeof city.lng !== 'number') continue;
      lastCity = s.cityName;
      stops.push({ lat: city.lat, lng: city.lng, seq: stops.length + 1, label: s.cityName });
    }
    return stops.length ? stops : undefined;
  });

  // Two maps, one per land, because Eretz Yisrael and Bavel are 800 km apart
  // and one frame that holds both leaves each cluster a speck. A land with no
  // sages and no named places gets no map, so a one-sided daf shows a single
  // enlarged map. Each frame is made square so the pair sits level.
  const split = createMemo(() => {
    const m = model();
    return m ? summarizeSplit(m) : null;
  });
  const regionOfCity = createMemo(() => {
    const out = new Map<string, 'israel' | 'bavel'>();
    for (const d of model()?.dots ?? []) {
      if (d.city.region === 'israel' || d.city.region === 'bavel')
        out.set(d.city.name, d.city.region);
    }
    return out;
  });
  const pointsIn = (land: 'israel' | 'bavel'): GeoPoint[] =>
    points().filter((p) => regionOfCity().get((p.id ?? '').split('::')[0]) === land);
  const landBbox = (land: 'israel' | 'bavel') => {
    const pts = pointsIn(land);
    const base = land === 'israel' ? GEO_BBOX.israel : GEO_BBOX.bavel;
    return squareBbox(fitBbox(pts, base, { minSpan: land === 'israel' ? 0.5 : 0.8 }));
  };
  const lands = (): ('israel' | 'bavel')[] => {
    const s = split();
    const out: ('israel' | 'bavel')[] = [];
    if (s?.hasIsrael) out.push('israel');
    if (s?.hasBavel) out.push('bavel');
    return out;
  };

  return (
    <Show
      when={hasMap()}
      fallback={
        // No map yet. If a dependency mark is still resolving, the empty/null
        // model isn't trustworthy — show a loading line (italic muted, matching
        // pasuk.loading) rather than the terminal "no rabbis" message, which
        // would pin a false-empty until reload. Only once loading settles and
        // the model is still empty do we show the terminal copy.
        <Show
          when={ex()?.loading}
          fallback={
            <p style={{ margin: '0.4rem 0 0', color: '#888', 'font-size': '0.82rem' }}>
              {t('geography.empty')}
            </p>
          }
        >
          <p
            style={{
              margin: '0.4rem 0 0',
              color: '#999',
              'font-style': 'italic',
              'font-size': '0.82rem',
            }}
          >
            {t('geography.loading')}
          </p>
        </Show>
      }
    >
      <Show when={split()}>{(sp) => <GeographySplit split={sp()} />}</Show>
      <div
        style={{
          display: 'grid',
          'grid-template-columns': lands().length === 2 ? '1fr 1fr' : '1fr',
          gap: '0.5rem',
        }}
      >
        <For each={lands()}>
          {(land) => (
            <div>
              <div
                style={{
                  'font-size': '0.64rem',
                  'text-transform': 'uppercase',
                  'letter-spacing': '0.06em',
                  color: 'var(--muted)',
                  'margin-bottom': '0.2rem',
                }}
              >
                {land === 'israel' ? t('geography.eretzYisrael') : t('geography.bavel')}
              </div>
              <GeoMap
                bbox={landBbox(land)}
                points={pointsIn(land)}
                lang={lang() === 'he' ? 'he' : 'en'}
                height={lands().length === 2 ? 260 : 520}
                layerToggle={false}
                expandable
                selected={ex()?.activeLocation ?? undefined}
                onSelect={onSelect}
                trajectory={trajectory()}
              />
            </div>
          )}
        </For>
      </div>
      {/* drill-down header: which sage's path is traced + a clear control */}
      <Show when={drillRabbi() && trajectory()}>
        <div
          style={{
            display: 'flex',
            'align-items': 'center',
            'justify-content': 'space-between',
            'margin-top': '0.35rem',
            'font-size': '0.74rem',
            color: 'var(--accent)',
          }}
        >
          <span>{t('geography.trajectory.tracing', { name: drillRabbi() ?? '' })}</span>
          <button
            type="button"
            onClick={() => setDrillRabbi(null)}
            style={{
              border: '1px solid var(--line)',
              'border-radius': '4px',
              background: 'var(--surface)',
              color: 'var(--muted)',
              cursor: 'pointer',
              'font-family': 'var(--font-ui)',
              'font-size': '0.7rem',
              padding: '0.1rem 0.5rem',
            }}
          >
            {t('geography.trajectory.clear')}
          </button>
        </div>
      </Show>
      {/* the migration list names the sages the split bar counts as travellers */}
      <Show when={(model()?.moverRows.length ?? 0) > 0}>
        <div
          style={{
            'margin-top': '0.4rem',
            'padding-top': '0.4rem',
            'border-top': '1px dashed var(--line)',
            display: 'flex',
            'flex-direction': 'column',
            gap: '0.1rem',
          }}
        >
          <div
            style={{
              color: 'var(--muted)',
              'font-size': '0.64rem',
              'text-transform': 'uppercase',
              'letter-spacing': '0.06em',
              'margin-bottom': '0.15rem',
            }}
          >
            {t('geography.migration')}
          </div>
          <For each={model()?.moverRows ?? []}>
            {(row) => {
              const fromB = row.direction === 'bavel->israel';
              const arrow = row.direction === 'both' ? '↔' : '→';
              const fromLabel = fromB ? 'B' : 'E';
              const toLabel = fromB ? 'E' : 'B';
              const enter = () => {
                setHoveredMover(row.name);
                ex()?.onHoverRabbi(row.name);
              };
              const leave = () => {
                setHoveredMover(null);
                ex()?.onHoverRabbi(null);
              };
              const go = () => drillInto(row.name, row.slug ?? undefined);
              return (
                // biome-ignore lint/a11y/useSemanticElements: a native <button> would inject UA layout into this tight inline-styled row; role+tabindex+keydown carry the same semantics
                <div
                  role="button"
                  tabindex={0}
                  title={`${fromB ? t('geography.bavel') : t('geography.eretzYisrael')} ${arrow} ${fromB ? t('geography.eretzYisrael') : t('geography.bavel')} — ${row.name}`}
                  onMouseEnter={enter}
                  onMouseLeave={leave}
                  onFocus={enter}
                  onBlur={leave}
                  onClick={go}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      go();
                    }
                  }}
                  style={{
                    display: 'flex',
                    'align-items': 'center',
                    gap: '0.3rem',
                    padding: '0.15rem 0.3rem',
                    'border-radius': '4px',
                    cursor: 'pointer',
                    'white-space': 'nowrap',
                    'font-size': '0.74rem',
                    'background-color':
                      hoveredMover() === row.name ? 'var(--surface-sunk)' : 'transparent',
                    transition: 'background-color 120ms',
                  }}
                >
                  <span
                    style={{
                      'font-family': 'var(--font-mono)',
                      'font-size': '0.7rem',
                      'flex-shrink': 0,
                    }}
                  >
                    <span style={{ color: fromB ? '#7a5424' : 'var(--fg)', 'font-weight': 700 }}>
                      {fromLabel}
                    </span>{' '}
                    {arrow}{' '}
                    <span style={{ color: fromB ? 'var(--fg)' : '#7a5424', 'font-weight': 700 }}>
                      {toLabel}
                    </span>
                  </span>
                  <span
                    style={{ color: 'var(--fg)', overflow: 'hidden', 'text-overflow': 'ellipsis' }}
                  >
                    {nameText(row.name)}
                  </span>
                </div>
              );
            }}
          </For>
        </div>
      </Show>
    </Show>
  );
}

export const GEOGRAPHY_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'geography-map': GeographyMapBlock,
};

/** Sidebar panel for a cited pasuk: shows the full Hebrew Tanakh verse and,
 *  on expand, the surrounding verses inlined as one continuous Hebrew block
 *  (prev + cited + next) with the cited verse rendered dark and the others
 *  dimmed so the citation still stands out. */
// The pasuk card's custom header + verse block: the fetched Hebrew verse
// reference as the heading, the verse text (Tanakh font), and the prev/next
// verses shown dimmed while expanded. A NAMED special block referenced first in
// PASUK_RECIPE — everything below it (synthesis + the four explainers + Q&A) is
// standard recipe vocabulary.
function PasukVerse(props: SpecialBlockProps): JSX.Element {
  const verseRef = (): string =>
    typeof props.instance.fields.verseRef === 'string' ? props.instance.fields.verseRef : '';
  const [expanded, setExpanded] = createSignal(true);
  const [detail] = createResource(verseRef, fetchPasuk);
  const [prev] = createResource(
    () => (expanded() ? (detail()?.prevRef ?? null) : null),
    (r) => fetchPasuk(r),
  );
  const [next] = createResource(
    () => (expanded() ? (detail()?.nextRef ?? null) : null),
    (r) => fetchPasuk(r),
  );
  return (
    <>
      {/* Hebrew verse ref heading — the card's real header (fetched, so it can't
          be a static recipe title; the recipe omits titleField for this). */}
      <h3
        dir="rtl"
        lang="he"
        style={{
          margin: '0 0 0.3rem',
          'font-size': '1.05rem',
          color: ACCENTS.pesuk,
          'font-family': HE_FONT,
        }}
      >
        {detail()?.heRef ?? verseRef()}
      </h3>
      <Show when={detail.loading && !detail()}>
        <p style={{ color: '#999', 'font-style': 'italic', margin: '0 0 0.5rem' }}>
          {t('pasuk.loading')}
        </p>
      </Show>
      {/* Verse text in the Tanakh font variant — the widened fallback chain so
          cantillation te'amim resolve where Mekorot Vilna has no glyph; prev /
          next context dimmed and shown only while expanded. */}
      <HebrewProse variant="tanakh" size="1.05rem" margin="0 0 0.4rem" lineHeight={1.85}>
        <Show when={expanded() && prev()?.he}>
          <span style={{ color: '#a8a29e' }}>{prev()!.he} </span>
        </Show>
        <Show when={detail()?.he}>
          <span style={{ color: '#451a03' }}>{detail()!.he}</span>
        </Show>
        <Show when={expanded() && next()?.he}>
          <span style={{ color: '#a8a29e' }}> {next()!.he}</span>
        </Show>
      </HebrewProse>
      <button
        type="button"
        onClick={() => setExpanded(!expanded())}
        style={{
          background: 'none',
          border: 'none',
          padding: '0.15rem 0',
          margin: '0.1rem 0 0.7rem',
          color: '#a8a29e',
          cursor: 'pointer',
          font: 'inherit',
          'font-size': '0.62rem',
          'letter-spacing': '0.06em',
          'text-transform': 'uppercase',
        }}
        title={expanded() ? t('pasuk.verses.hide') : t('pasuk.verses.show')}
      >
        {expanded() ? `› ${t('common.collapse')} ‹` : `‹ ${t('common.expand')} ›`}
      </button>
    </>
  );
}

/** The pasuk mark-instance shape (mark_input for the pesukim leaves). Seg indices
 *  are passed through as-is (may be undefined) — coercing an absent index to 0
 *  would mis-scope a malformed pasuk to segment 0, which the old panel avoided. */
export function pasukInstance(pasuk: Pasuk): {
  fields: Record<string, unknown>;
  startSegIdx?: number;
  endSegIdx?: number;
} {
  return {
    startSegIdx: pasuk.startSegIdx,
    endSegIdx: pasuk.endSegIdx,
    fields: {
      verseRef: pasuk.verseRef,
      citationStyle: pasuk.citationStyle,
      excerpt: pasuk.excerpt,
      summary: pasuk.summary,
    },
  };
}
export const PASUK_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'pasuk-verse': PasukVerse,
};

// ===========================================================================
// Aggadata — per-story narrative sidebar panel.
// ---------------------------------------------------------------------------
// Top   : story title + Hebrew label + theme chip + summary
// Mid   : synthesis paragraph via MarkEnrichmentCards(markId="aggadata"). Its
//         deps_resolved carries aggadata.background / aggadata.interpretation /
//         aggadata.parallels.
// Below : structured leaf cards (Background, Interpretation, Parallels) so
//         the user can read each lens independently rather than parsing the
//         synthesis wall of text.
// Bottom: QAPanel for suggested-questions + free-form Q&A.
// ===========================================================================

type AggadataParallelKind = 'same-story' | 'same-actors' | 'same-motif' | 'tanach-source';
interface AggadataParallelItem {
  ref: string;
  kind: AggadataParallelKind;
  note: string;
}
interface AggadataParallelsData {
  parallels: AggadataParallelItem[];
  prose: string;
}

// The genuinely-custom part of the aggadata card: cross-text parallels with kind
// badges. A NAMED special block referenced from AGGADATA_RECIPE.
function AggadataParallels(props: SpecialBlockProps): JSX.Element {
  const pa = (): AggadataParallelsData | null => {
    const p = props.deps['aggadata.parallels'] as AggadataParallelsData | undefined;
    return p && Array.isArray(p.parallels) && (p.parallels.length > 0 || p.prose) ? p : null;
  };
  return (
    <Show when={pa()}>
      {(p) => (
        <SectionCard
          label="aggadata.parallels"
          inspect={{ instanceKey: props.instanceKey, leafId: 'aggadata.parallels' }}
        >
          <Show when={p().prose}>
            <div
              style={{
                'font-size': '0.82rem',
                color: '#555',
                'line-height': 1.5,
                'font-style': 'italic',
                'margin-bottom': '0.5rem',
              }}
            >
              <HebraizedWithRabbis text={p().prose} />
            </div>
          </Show>
          <For each={p().parallels}>
            {(par) => (
              <div style={{ 'margin-bottom': '0.5rem' }}>
                <div
                  style={{
                    'margin-bottom': '0.15rem',
                    display: 'flex',
                    'align-items': 'baseline',
                    gap: '0.4rem',
                    'flex-wrap': 'wrap',
                  }}
                >
                  <a
                    href={sefariaUrl(par.ref)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      'font-weight': 600,
                      color: '#34506f',
                      'font-size': '0.85rem',
                      'text-decoration': 'none',
                    }}
                  >
                    {par.ref}
                  </a>
                  <span
                    style={{
                      'font-size': '0.65rem',
                      padding: '0.1rem 0.4rem',
                      background: '#f3eff5',
                      border: '1px solid #d0c3d8',
                      color: '#6a4a78',
                      'border-radius': '999px',
                      'text-transform': 'uppercase',
                      'letter-spacing': '0.06em',
                    }}
                  >
                    {t(`aggadata.parallel.${par.kind}`)}
                  </span>
                </div>
                <div style={{ 'font-size': '0.82rem', color: '#444', 'line-height': 1.5 }}>
                  <HebraizedWithRabbis text={par.note} />
                </div>
              </div>
            )}
          </For>
        </SectionCard>
      )}
    </Show>
  );
}

/** The aggadata card as a recipe: a theme tag, the story summary, the synthesis,
 *  two explainer boxes, the custom parallels block, then follow-up Q&A. */ export const AGGADATA_BLOCKS: Record<
  string,
  (p: SpecialBlockProps) => JSX.Element
> = {
  'aggadata-parallels': AggadataParallels,
};

/** Which sidebar kinds are recipe-driven today (the rest are still bespoke
 *  *Body components). The single source of truth for both the dispatch and the
 *  dev shelf's Recipe panel — adding an entry here as a card is converted makes
 *  it light up in the shelf automatically.
 *
 *  Invariant: any recipe whose sections expose inspect dots must include a
 *  `synthesis` section — that's what mounts the MarkEnrichmentCards host the
 *  inspect drawer renders inside. Without it the panel's 'i' targets an
 *  unmounted instanceKey (a dead click). */
/** The instanceKey a recipe-driven card mounts under (the client run memo + the
 *  inspect drawer are keyed by it). Single source of truth so the dispatch and
 *  the dev Recipe panel target the SAME drawer byte-for-byte. null for kinds not
 *  yet recipe-driven. */
export function instanceKeyForContent(
  content: SidebarContent,
  tractate: string,
  page: string,
): string | null {
  switch (content.kind) {
    // Matches the old ArgumentBody synthesis instanceKey byte-for-byte so the
    // run cache stays warm across this conversion.
    case 'argument':
      return argumentInstanceKey(content.section);
    case 'argument-overview':
      return `${tractate}/${page}/overview`;
    case 'argument-map':
      return `${tractate}/${page}/argument-map`;
    // Whole-daf essay/background cards — match the old *Body instanceKeys.
    case 'tidbit':
      return `${tractate}/${page}/tidbit`;
    case 'questions':
      return `${tractate}/${page}/questions`;
    case 'biyun':
      return `${tractate}/${page}/biyun`;
    case 'daf-background':
      return `${tractate}/${page}/background`;
    case 'geography':
      return `${tractate}/${page}/geography`;
    case 'aggadata':
      return `${tractate}:${page}:${content.index}:${content.story.title}`;
    case 'yerushalmi':
      return `${tractate}:${page}:${content.index}:${content.parallel.yerushalmiRef}`;
    case 'pesuk':
      return content.pasuk.verseRef;
    case 'halacha':
      return `${tractate}:${page}:${content.index}:${content.topic.topic}`;
    case 'chart':
      return `${tractate}:${page}:${content.index}:${content.chart.caption ?? content.chart.excerpt ?? ''}`;
    case 'rabbi':
      return content.rabbi.name;
    case 'rishonim':
      return `rishonim:${tractate}:${page}:${content.instance.segIdx}`;
    default:
      return null;
  }
}

/** The mark-instance shape the aggadata extractor emits (mark_input for leaves). */
export function aggadataInstance(story: AggadataStory): {
  fields: Record<string, unknown>;
  startSegIdx: number;
  endSegIdx: number;
} {
  return {
    startSegIdx: story.startSegIdx ?? 0,
    endSegIdx: story.endSegIdx ?? 0,
    fields: {
      title: story.title,
      titleHe: story.titleHe ?? '',
      summary: story.summary,
      excerpt: story.excerpt,
      endExcerpt: story.endExcerpt ?? '',
      theme: story.theme ?? '',
    },
  };
}

// ===========================================================================
// Yerushalmi — Bavli↔Yerushalmi parallel sidebar card.
// ---------------------------------------------------------------------------
// The card's whole point is the DIFFERENCES between the two Talmuds. The diff
// block leads with a one-line "what they share" summary (when present) and the
// labeled "Differences" box; the parallel block then shows the ACTUAL Jerusalem
// Talmud passage (fetched from the daf's cached yerushalmi bundle), collapsed by
// default. The ref is the Panel title (English / Hebrew). No synthesis — the
// `differences` field already IS the prose.
// ===========================================================================
function YerushalmiDiff(props: SpecialBlockProps): JSX.Element {
  const summary = (): string =>
    typeof props.instance.fields.summary === 'string' ? props.instance.fields.summary : '';
  const differences = (): string =>
    typeof props.instance.fields.differences === 'string' ? props.instance.fields.differences : '';
  // 'aligned' = the deterministic floor backstop placed this anchor (verbatim
  // shared text) but no written contrast was generated — flag it honestly so a
  // reader knows the box below isn't an analyzed difference.
  const autoAligned = (): boolean => props.instance.fields.placement === 'aligned';
  return (
    <>
      <Show when={summary()}>
        <p
          style={{
            margin: '0 0 0.7rem',
            color: '#555',
            'line-height': 1.55,
            'font-size': '0.86rem',
          }}
        >
          <HebraizedWithRabbis text={summary()} />
        </p>
      </Show>
      <Show when={differences()}>
        <SectionCard label="yerushalmi.differences">
          <Show when={autoAligned()}>
            <span
              style={{
                display: 'inline-block',
                margin: '0 0 0.4rem',
                padding: '0.08rem 0.4rem',
                'border-radius': '3px',
                background: '#eee',
                color: '#777',
                'font-size': '0.7rem',
                'letter-spacing': '0.03em',
                'text-transform': 'uppercase',
              }}
            >
              {t('yerushalmi.autoAligned')}
            </span>
          </Show>
          <div style={{ 'font-size': '0.88rem', color: '#222', 'line-height': 1.55 }}>
            <HebraizedWithRabbis text={differences()} />
          </div>
        </SectionCard>
      </Show>
    </>
  );
}

interface YerushalmiPassage {
  ref: string;
  heRef: string;
  hebrew: string;
  english: string;
}
interface YerushalmiCurated {
  ref: string;
  title: string;
  summary: string;
  url: string;
  bavliAnchor: string;
  hebrew: string;
  english: string;
}
interface YerushalmiData {
  parallels: YerushalmiPassage[];
  curated: YerushalmiCurated[];
}
async function fetchYerushalmiData(key: string): Promise<YerushalmiData> {
  const [tractate, page] = key.split('|');
  const res = await fetch(
    `/api/yerushalmi/${encodeURIComponent(tractate)}/${encodeURIComponent(page)}`,
  );
  if (!res.ok) return { parallels: [], curated: [] };
  const data = (await res.json()) as {
    parallels?: YerushalmiPassage[];
    curated?: YerushalmiCurated[];
  };
  return {
    parallels: Array.isArray(data.parallels) ? data.parallels : [],
    curated: Array.isArray(data.curated) ? data.curated : [],
  };
}

/** The actual Jerusalem Talmud passage(s) for this daf — He + En, from the daf's
 *  cached yerushalmi bundle (the same text the mark was grounded on), plus any
 *  CURATED Bavli<->Yerushalmi parallels (hand-made cross-references, often
 *  cross-tractate, with an editorial summary + a link to the source). Collapsed
 *  by default; the differences above are the headline, this is the "show me the
 *  source" layer. One cached GET per card open. */
function YerushalmiParallelBlock(props: SpecialBlockProps): JSX.Element {
  const wantedRef = (): string =>
    typeof props.instance.fields.yerushalmiRef === 'string'
      ? props.instance.fields.yerushalmiRef
      : '';
  const [data] = createResource(() => `${props.tractate}|${props.page}`, fetchYerushalmiData);
  const curated = (): YerushalmiCurated[] => data()?.curated ?? [];
  const sefariaUrl = (ref: string): string =>
    `https://www.sefaria.org/${encodeURIComponent(ref.replace(/ /g, '_'))}`;
  return (
    <>
      {/* Link out to the full Yerushalmi — never reproduce the whole halacha
          inline. The differences above are the content; this is the source. */}
      <Show when={wantedRef()}>
        <a
          href={sefariaUrl(wantedRef())}
          target="_blank"
          rel="noopener"
          style={{
            display: 'inline-block',
            margin: '0.2rem 0 0.6rem',
            'font-size': '0.8rem',
            color: ACCENTS.yerushalmi,
            'text-decoration': 'none',
          }}
        >
          {t('yerushalmi.readOnSefaria')} ({wantedRef()}) ↗
        </a>
      </Show>
      <Show when={curated().length > 0}>
        <SectionCard label="yerushalmi.curatedParallel" collapsed={true}>
          <For each={curated()}>
            {(c) => (
              <div style={{ 'margin-bottom': '0.6rem' }}>
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener"
                  style={{
                    'font-weight': 600,
                    color: ACCENTS.yerushalmi,
                    'font-size': '0.9rem',
                    'text-decoration': 'none',
                  }}
                >
                  {proseText(c.title)}
                </a>
                <div style={{ 'font-size': '0.7rem', color: '#888', margin: '0.1rem 0 0.3rem' }}>
                  {c.ref}
                </div>
                <p
                  style={{ 'font-size': '0.84rem', color: '#444', 'line-height': 1.55, margin: 0 }}
                >
                  {proseText(c.summary)}
                </p>
              </div>
            )}
          </For>
        </SectionCard>
      </Show>
    </>
  );
}

export const YERUSHALMI_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'yerushalmi-diff': YerushalmiDiff,
  'yerushalmi-parallel': YerushalmiParallelBlock,
};

/** The mark-instance shape the yerushalmi extractor emits (mark_input for the
 *  synthesis). Seg indices feed segment-scoped enrichment context. */
export function yerushalmiInstance(parallel: YerushalmiParallel): {
  fields: Record<string, unknown>;
  startSegIdx: number;
  endSegIdx: number;
} {
  return {
    startSegIdx: parallel.startSegIdx ?? 0,
    endSegIdx: parallel.endSegIdx ?? 0,
    fields: {
      yerushalmiRef: parallel.yerushalmiRef,
      yerushalmiRefHe: parallel.yerushalmiRefHe ?? '',
      summary: parallel.summary,
      differences: parallel.differences,
      excerpt: parallel.excerpt,
    },
  };
}

// ---------------------------------------------------------------------------
// Rishonim — per-segment commentary digest panel.
// ---------------------------------------------------------------------------
//
// Mounted in the right sidebar when a rishonim gutter icon is clicked.
// MarkEnrichmentCards fires places.synthesis (which aggregates the
// daf-agnostic profile/significance/figures leaves) and renders it. The
// instanceKey mirrors the prefetcher's `places:<name>` so a warmed run is
// reused instantly. region/kind render as small chips above the card.
// The place mark's render hint: heading from `name`/`nameHe`, synthesis from the
// `places` enrichment. The skeleton (Panel + Synthesis) is now the generic
// SidebarPanelFromHint; only the place-specific chips remain bespoke. This hint
// is a client constant for now; the registry-driven step authors it on the mark
// definition in code-marks.ts so the client needs no per-mark wiring at all.
export const PLACES_HINT: SidebarHint = {
  kind: 'place',
  markId: 'places',
  titleField: 'name',
  titleHeField: 'nameHe',
  instanceKeyField: 'name',
};

/** Place-specific chrome: kind / region / also-known-as chips. The only part of
 *  the old PlaceBody that isn't captured by the generic hint. */
export function PlaceChips(props: { place: PlaceInstance }): JSX.Element {
  const f = () => props.place.fields;
  const regionLabel = (r: string): string =>
    r === 'israel'
      ? t('geography.eretzYisrael')
      : r === 'bavel'
        ? t('geography.bavel')
        : r === 'other'
          ? t('region.other')
          : r;
  const chip = (text: string): JSX.Element => (
    <span
      style={{
        'font-size': '0.65rem',
        color: '#9a6a2a',
        background: '#f6efe6',
        border: '1px solid #e8d4bb',
        'border-radius': '999px',
        padding: '0.1rem 0.45rem',
        'text-transform': 'uppercase',
        'letter-spacing': '0.05em',
      }}
    >
      {text}
    </span>
  );
  return (
    <div
      style={{ display: 'flex', gap: '0.35rem', 'flex-wrap': 'wrap', 'margin-bottom': '0.7rem' }}
    >
      <Show when={f().kind}>{chip(f().kind)}</Show>
      <Show when={f().region}>{chip(regionLabel(f().region))}</Show>
      <Show when={(f().knownAs ?? []).length > 0}>
        {chip(t('place.alsoKnownAs', { names: (f().knownAs ?? []).join(', ') }))}
      </Show>
    </div>
  );
}

// MarkEnrichmentCards handles the LLM synthesis (rishonim.synthesis) and
// the leaf walk; below it we render the primary-source Hebrew + English
// per rishon as collapsible details so the user can drop into Rashi /
// Tosafot / Ramban / etc. directly.
// Rishonim card — converted to a recipe (RISHONIM_RECIPE). The computed
// "on segment N" heading + the count line, and the primary-sources list, become
// NAMED special blocks (both read the instance, not synthesis deps). The mark
// synthesis still gets the real RishonimInstance via synthInstance, so its
// mark_input is unchanged.
function RishonimHeader(props: SpecialBlockProps): JSX.Element {
  const f = (): Record<string, unknown> => props.instance.fields;
  const segIdx = (): number => (f().segIdx as number | undefined) ?? 0;
  const commentCount = (): number => (f().commentCount as number | undefined) ?? 0;
  const works = (): string[] => (f().works as string[] | undefined) ?? [];
  return (
    <>
      <h3 style={{ margin: '0 0 0.3rem', 'font-size': '1.05rem', color: ACCENTS.rishonim }}>
        {t('rishonim.onSegment', { n: segIdx() + 1 })}
      </h3>
      <div style={{ color: '#94a3b8', 'font-size': '0.78rem', 'margin-bottom': '0.5rem' }}>
        {t(commentCount() === 1 ? 'rishonim.commentCount.one' : 'rishonim.commentCount.other', {
          count: commentCount(),
        })}
        {' · '}
        {t(works().length === 1 ? 'rishonim.workCount.one' : 'rishonim.workCount.other', {
          count: works().length,
        })}
      </div>
    </>
  );
}

function RishonimSources(props: SpecialBlockProps): JSX.Element {
  const comments = (): RishonComment[] =>
    (props.instance.fields.comments as RishonComment[] | undefined) ?? [];
  return (
    <div style={{ 'margin-top': '0.8rem' }}>
      <div
        style={{
          'font-size': '0.65rem',
          color: '#94a3b8',
          'text-transform': 'uppercase',
          'letter-spacing': '0.06em',
          'margin-bottom': '0.3rem',
        }}
      >
        {t('rishonim.primarySources')}
      </div>
      <For each={comments()}>
        {(c) => (
          <details
            style={{
              'margin-bottom': '0.5rem',
              'border-bottom': '1px solid #f1f5f9',
              'padding-bottom': '0.45rem',
            }}
          >
            <summary style={{ cursor: 'pointer', 'font-weight': 500, color: '#1f2937' }}>
              {/* In Hebrew mode the Hebrew work name leads (serif, rtl) and the
                  English is the muted aside; in English mode the reverse. The
                  Sefaria sourceRef ("Rashi on Chullin 47b:1:1") is English-only
                  and pure breadcrumb, so it's dropped in Hebrew mode. */}
              <Show
                when={lang() === 'he'}
                fallback={
                  <>
                    {c.work}
                    <Show when={c.workHe}>
                      <span
                        style={{
                          'margin-left': '0.4rem',
                          color: '#94a3b8',
                          'font-size': '0.78rem',
                          'font-family': '"Mekorot Vilna", serif',
                        }}
                        dir="rtl"
                        lang="he"
                      >
                        {c.workHe}
                      </span>
                    </Show>
                  </>
                }
              >
                <span dir="rtl" lang="he" style={{ 'font-family': '"Mekorot Vilna", serif' }}>
                  {c.workHe || c.work}
                </span>
              </Show>
              <Show when={c.sourceRef && lang() !== 'he'}>
                <span
                  style={{
                    'margin-left': '0.4rem',
                    color: '#cbd5e1',
                    'font-size': '0.7rem',
                    'font-family': 'ui-monospace, Menlo, monospace',
                  }}
                >
                  {c.sourceRef}
                </span>
              </Show>
            </summary>
            <Show when={c.textHe}>
              <p
                dir="rtl"
                lang="he"
                style={{
                  margin: '0.4rem 0 0',
                  'font-family': '"Mekorot Vilna", serif',
                  'font-size': '1rem',
                  'line-height': 1.65,
                  color: '#222',
                }}
                innerHTML={sanitizeHtml(c.textHe)}
              />
            </Show>
            {/* Hebrew mode shows the Hebrew commentary alone; the English
                translation is only the fallback when there is no Hebrew. */}
            <Show when={c.textEn && (lang() !== 'he' || !c.textHe)}>
              <p
                style={{
                  margin: '0.4rem 0 0',
                  'font-size': '0.86rem',
                  'line-height': 1.55,
                  color: '#5b5f66',
                }}
                innerHTML={sanitizeHtml(c.textEn)}
              />
            </Show>
          </details>
        )}
      </For>
    </div>
  );
}

/** Display instance ({fields} with segIdx flattened in for the blocks). */
export function rishonimDisplayInstance(inst: RishonimInstance): {
  fields: Record<string, unknown>;
} {
  return {
    fields: {
      segIdx: inst.segIdx,
      works: inst.fields.works,
      commentCount: inst.fields.commentCount,
      comments: inst.fields.comments,
    },
  };
}
/** The real RishonimInstance the mark synthesis expects as mark_input (unchanged). */
export function rishonimSynthInstance(inst: RishonimInstance): unknown {
  return inst;
}

export const RISHONIM_BLOCKS: Record<string, (p: SpecialBlockProps) => JSX.Element> = {
  'rishonim-header': RishonimHeader,
  'rishonim-sources': RishonimSources,
};

// ===========================================================================
// CARD_DEFS — the single registry of recipe-driven sidebar cards. One entry per
// SidebarContent kind that renders through SidebarCardFromHint, replacing a wall
// of per-kind dispatch arms with one generic render. Each entry is the
// client-side adapter (recipe + special blocks + how to build the display /
// synthesis instance) — the shape the worker mark-def `recipe` field will later
// supply directly. Place keeps the older hint adapter; the voice-group card
// stays bespoke (no enrichments, so no recipe).
//
// The builders receive the (kind-narrowed) SidebarContent; CARD_DEFS is keyed by
// kind and only invoked for its own kind, so the casts are sound.
// ===========================================================================

/** Sidebar context an `extras` builder may draw on, beyond the content itself —
 *  the daf's rabbi generations + sections + the sidebar callbacks a special
 *  block needs (e.g. the argument card's full Section + onPushRabbi, the
 *  overview's daf sections + onOpenArgument). */
interface CardExtrasCtx {
  content: SidebarContent;
  generationByName: Map<string, GenerationId>;
  onPushRabbi: (name: string) => void;
  dafSections: Section[];
  onOpenArgument?: (index: number) => void;
  onFocusSection?: (index: number) => void;
  onOpenMap?: (focus?: number) => void;
  physicalSummary?: DafPhysicalSummary;
  weightLens?: WeightLens;
  onWeightLensChange?: (lens: WeightLens) => void;
  onOpenBackground?: () => void;
  onOpenTidbit?: () => void;
  onOpenHalacha?: (index: number, topic?: string) => void;
  onOpenStory?: (index: number, title?: string) => void;
  /** The whole-daf geography card's model + interaction callbacks (the
   *  geography-map block's `extras`). */
  geography?: GeographyExtras;
}

interface CardDef {
  recipe: SidebarRecipe;
  /** A different recipe for some contents of the same kind. */
  recipeFor?: (c: SidebarContent) => SidebarRecipe;
  blocks: Record<string, (p: SpecialBlockProps) => JSX.Element>;
  /** Display instance ({fields}) feeding the heading + non-synthesis sections. */
  instance: (c: SidebarContent) => { fields: Record<string, unknown> };
  /** Optional distinct shape sent to the mark synthesis as mark_input. */
  synthInstance?: (c: SidebarContent) => unknown;
  /** Optional Q&A cache qualifier (defaults to instanceKey). */
  qaInstanceId?: (c: SidebarContent) => string;
  /** Forward the reader-highlight channel to the card's special blocks. */
  forwardHighlight?: boolean;
  /** Card-specific extras for special blocks (e.g. rabbi's generationByName,
   *  the argument card's full Section). */
  extras?: (ctx: CardExtrasCtx) => Record<string, unknown>;
}

export const CARD_DEFS: Partial<Record<SidebarContent['kind'], CardDef>> = {
  argument: {
    recipe: ARGUMENT_RECIPE,
    blocks: ARGUMENT_BLOCKS,
    instance: (c) =>
      argumentDisplayInstance((c as Extract<SidebarContent, { kind: 'argument' }>).section),
    synthInstance: (c) =>
      argumentSynthInstance((c as Extract<SidebarContent, { kind: 'argument' }>).section),
    forwardHighlight: true,
    extras: (ctx) => ({
      section: (ctx.content as Extract<SidebarContent, { kind: 'argument' }>).section,
      onPushRabbi: ctx.onPushRabbi,
    }),
  },
  'argument-overview': {
    recipe: ARGUMENT_OVERVIEW_BRIEF_RECIPE,
    recipeFor: (c) =>
      (c as Extract<SidebarContent, { kind: 'argument-overview' }>).mapFirst
        ? ARGUMENT_OVERVIEW_MAP_FIRST_RECIPE
        : ARGUMENT_OVERVIEW_BRIEF_RECIPE,
    blocks: ARGUMENT_OVERVIEW_BLOCKS,
    // Whole-daf: the only display field is the localized "Overview" heading;
    // the daf's sections travel via extras (they aren't on the content). The
    // map-first view has no heading: the map is the first thing in the panel.
    instance: (c) => ({
      fields: {
        title: (c as Extract<SidebarContent, { kind: 'argument-overview' }>).mapFirst
          ? ''
          : t('overview.title'),
      },
    }),
    // The synthesis mark_input stays the old empty `{fields:{}}` byte-for-byte —
    // the localized heading is display-only and must not leak into the warmed
    // overview cache key (which would cold-miss all of Shas).
    synthInstance: () => ({ fields: {} }),
    forwardHighlight: true,
    extras: (ctx) => ({
      sections: ctx.dafSections,
      focus: (ctx.content as Extract<SidebarContent, { kind: 'argument-overview' }>).focus,
      mapFirst: (ctx.content as Extract<SidebarContent, { kind: 'argument-overview' }>).mapFirst,
      onFocusSection: ctx.onFocusSection,
      onOpenMap: ctx.onOpenMap,
      physicalSummary: ctx.physicalSummary,
      onOpenBackground: ctx.onOpenBackground,
      onOpenTidbit: ctx.onOpenTidbit,
      onOpenHalacha: ctx.onOpenHalacha,
      onOpenStory: ctx.onOpenStory,
    }),
  },
  'argument-map': {
    recipe: ARGUMENT_MAP_RECIPE,
    blocks: ARGUMENT_OVERVIEW_BLOCKS,
    instance: () => ({ fields: { title: t('argmap.title') } }),
    forwardHighlight: true,
    extras: (ctx) => ({
      sections: ctx.dafSections,
      focus: (ctx.content as Extract<SidebarContent, { kind: 'argument-map' }>).focus,
      onFocusSection: ctx.onFocusSection,
      physicalSummary: ctx.physicalSummary,
      weightLens: ctx.weightLens,
      onWeightLensChange: ctx.onWeightLensChange,
    }),
  },
  // Whole-daf essay cards: header + synthesis only (the essay renders through
  // the registerMarkRenderer seam). Display instance carries the localized
  // heading; synthInstance keeps the old `{fields:{}}` mark_input so the warmed
  // whole-daf caches still hit.
  tidbit: {
    recipe: TIDBIT_RECIPE,
    blocks: {},
    instance: () => ({ fields: { title: t('tidbit.title') } }),
    synthInstance: () => ({ fields: {} }),
  },
  // Whole-daf Questions: no synthesis. The questions-panel block runs
  // questions.starter itself and renders the cited answers.
  questions: {
    recipe: QUESTIONS_RECIPE,
    blocks: QUESTIONS_BLOCKS,
    instance: () => ({ fields: { title: t('questions.title') } }),
  },
  biyun: {
    recipe: BIYUN_RECIPE,
    blocks: {},
    instance: () => ({ fields: { title: t('biyun.title') } }),
    synthInstance: () => ({ fields: {} }),
  },
  'daf-background': {
    recipe: DAF_BACKGROUND_RECIPE,
    blocks: DAF_BACKGROUND_BLOCKS,
    instance: () => ({ fields: { title: t('background.title') } }),
    synthInstance: () => ({ fields: {} }),
  },
  // Whole-daf geography: no synthesis (computed mark). The geography-map block
  // renders the model that arrives via extras (from the mark run). The display
  // instance carries only the localized heading.
  geography: {
    recipe: GEOGRAPHY_RECIPE,
    blocks: GEOGRAPHY_BLOCKS,
    instance: () => ({ fields: { title: t('geography.title') } }),
    extras: (ctx) => ({ ...(ctx.geography ?? {}) }),
  },
  aggadata: {
    recipe: AGGADATA_RECIPE,
    blocks: AGGADATA_BLOCKS,
    instance: (c) => aggadataInstance((c as Extract<SidebarContent, { kind: 'aggadata' }>).story),
    qaInstanceId: (c) => {
      const s = (c as Extract<SidebarContent, { kind: 'aggadata' }>).story;
      return `${s.title}|${s.excerpt}`;
    },
  },
  yerushalmi: {
    recipe: YERUSHALMI_RECIPE,
    blocks: YERUSHALMI_BLOCKS,
    instance: (c) =>
      yerushalmiInstance((c as Extract<SidebarContent, { kind: 'yerushalmi' }>).parallel),
  },
  pesuk: {
    recipe: PASUK_RECIPE,
    blocks: PASUK_BLOCKS,
    instance: (c) => pasukInstance((c as Extract<SidebarContent, { kind: 'pesuk' }>).pasuk),
  },
  halacha: {
    recipe: HALACHA_RECIPE,
    blocks: HALACHA_BLOCKS,
    instance: (c) => halachaInstance((c as Extract<SidebarContent, { kind: 'halacha' }>).topic),
  },
  chart: {
    recipe: CHART_RECIPE,
    blocks: CHART_BLOCKS,
    instance: (c) => chartInstance((c as Extract<SidebarContent, { kind: 'chart' }>).chart),
  },
  rishonim: {
    recipe: RISHONIM_RECIPE,
    blocks: RISHONIM_BLOCKS,
    instance: (c) =>
      rishonimDisplayInstance((c as Extract<SidebarContent, { kind: 'rishonim' }>).instance),
    synthInstance: (c) =>
      rishonimSynthInstance((c as Extract<SidebarContent, { kind: 'rishonim' }>).instance),
  },
  rabbi: {
    recipe: RABBI_RECIPE,
    recipeFor: (c) => {
      const rabbi = (c as Extract<SidebarContent, { kind: 'rabbi' }>).rabbi;
      if (!rabbi.registryIdentity && rabbi.identityStatus !== 'reviewed_person')
        return RABBI_RECIPE;
      return {
        ...RABBI_RECIPE,
        sections: RABBI_RECIPE.sections.flatMap<SidebarRecipe['sections'][number]>((section) =>
          section.type === 'synthesis'
            ? [{ type: 'special' as const, block: 'rabbi-reviewed-biography' }, section]
            : [section],
        ),
      };
    },
    blocks: RABBI_BLOCKS,
    instance: (c) => rabbiDisplayInstance((c as Extract<SidebarContent, { kind: 'rabbi' }>).rabbi),
    synthInstance: (c) =>
      rabbiSynthInstance((c as Extract<SidebarContent, { kind: 'rabbi' }>).rabbi),
    forwardHighlight: true,
    extras: (ctx) => ({ generationByName: ctx.generationByName }),
  },
};

/** Collective "voice group" panel (e.g. the Stam / anonymous Gemara voice):
 *  a name + Hebrew twin + a one-line collective bio. No enrichments. */
export function VoiceGroupBody(props: {
  group: { name: string; nameHe: string; bio: string };
}): JSX.Element {
  return (
    <Panel accent={ACCENTS['voice-group']} title={props.group.name} titleHe={props.group.nameHe}>
      <div
        style={{
          'font-size': '0.7rem',
          color: '#999',
          'text-transform': 'uppercase',
          'letter-spacing': '0.08em',
          'margin-bottom': '0.45rem',
        }}
      >
        {t('voiceGroup.collective')}
      </div>
      <p style={{ margin: 0, color: '#333', 'line-height': 1.6 }}>
        <Hebraized text={props.group.bio} />
      </p>
    </Panel>
  );
}

export function ArgumentSidebar(props: ArgumentSidebarProps): JSX.Element {
  const pageRevisions = usePagePins();
  // Compile the daf's glossary matcher once (not per prose fragment).
  const conceptMatcher = createMemo(() => buildConceptMatcher(props.glossaryTerms));

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') props.onClose();
  };
  window.addEventListener('keydown', onKey);
  onCleanup(() => window.removeEventListener('keydown', onKey));

  // Publish the open card (recipe + instanceKey) for the dev shelf's Recipe
  // panel — null when no card is open or it's still a bespoke *Body. Single
  // writer. The instanceKey matches what the dispatch mounts, so each panel
  // row's inspect 'i' targets the very drawer that card renders.
  createEffect(
    () => {
      const content = props.content;
      if (!content) return null;
      const def = CARD_DEFS[content.kind];
      const recipe = def?.recipeFor?.(content) ?? def?.recipe;
      const instanceKey = instanceKeyForContent(content, props.tractate, props.page);
      return recipe && instanceKey ? { recipe, instanceKey } : null;
    },
    (card) => {
      setActiveCard(card);
    },
  );
  // Cleared from onSettled's cleanup: a signal write inside onCleanup throws in dev.
  onSettled(() => () => setActiveCard(null));

  return (
    <Show when={props.content}>
      {(c) => (
        <RabbiLinkProvider
          value={{
            rabbis: () => props.dafRabbis,
            extraNames: () => props.dafRabbiNames,
            onPushRabbi: props.onPushRabbi,
          }}
        >
          <ConceptLinkProvider value={{ matcher: conceptMatcher }}>
            <aside
              class="read-prose"
              style={{
                background: '#fff',
                border: '1px solid #e5e3dc',
                'border-radius': '6px',
                'box-shadow': '0 2px 8px rgba(0,0,0,0.06)',
                padding: '1rem 1.1rem 1.5rem',
                'font-family': 'system-ui, -apple-system, sans-serif',
                'font-size': '0.9rem',
                color: '#222',
              }}
            >
              <Show when={props.previousLabel}>
                {(label) => (
                  <button
                    type="button"
                    onClick={props.onBack}
                    title={t('sidebar.backTo', { label: label() })}
                    style={{
                      display: 'flex',
                      'align-items': 'center',
                      gap: '0.35rem',
                      width: '100%',
                      'text-align': 'left',
                      background: '#f5f3ee',
                      border: '1px solid #e5e3dc',
                      'border-radius': '4px',
                      padding: '0.35rem 0.55rem',
                      margin: '0 0 0.55rem',
                      cursor: 'pointer',
                      font: 'inherit',
                      'font-size': '0.75rem',
                      color: '#555',
                    }}
                  >
                    <span style={{ 'font-size': '0.85rem', 'line-height': 1 }}>←</span>
                    <span
                      style={{
                        'white-space': 'nowrap',
                        overflow: 'hidden',
                        'text-overflow': 'ellipsis',
                      }}
                    >
                      {label()}
                    </span>
                  </button>
                )}
              </Show>
              <header
                style={{
                  display: 'flex',
                  'align-items': 'center',
                  'justify-content': 'space-between',
                  'padding-bottom': '0.6rem',
                  'border-bottom': '1px solid #eee',
                  'margin-bottom': '0.75rem',
                }}
              >
                <span
                  style={{
                    'font-size': '0.7rem',
                    color: '#999',
                    'text-transform': 'uppercase',
                    'letter-spacing': '0.08em',
                  }}
                >
                  {t(
                    c().kind === 'argument-overview' &&
                      (c() as Extract<SidebarContent, { kind: 'argument-overview' }>).mapFirst
                      ? 'sidebar.kind.argument'
                      : kindLabelKey(c().kind),
                  )}
                  {' · '}
                  {lang() === 'he'
                    ? dafRefHe(props.tractate, props.page)
                    : `${props.tractate} ${props.page}`}
                </span>
                <button
                  type="button"
                  onClick={props.onClose}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    'font-size': '1.2rem',
                    color: '#888',
                    padding: '0.1rem 0.3rem',
                  }}
                  aria-label={t('common.close')}
                >
                  ×
                </button>
              </header>

              {/* All recipe-driven cards (argument family + aggadata/pesuk/halacha/
                rishonim/rabbi/yerushalmi) render through one generic arm, keyed
                by CARD_DEFS. Place keeps the hint adapter; voice-group stays
                bespoke (no enrichments). */}
              <Show when={CARD_DEFS[c().kind]}>
                {(def) => (
                  <SidebarCardFromHint
                    recipe={def().recipeFor?.(c()) ?? def().recipe}
                    instance={def().instance(c())}
                    synthInstance={def().synthInstance?.(c())}
                    instanceKey={instanceKeyForContent(c(), props.tractate, props.page)!}
                    qaInstanceId={def().qaInstanceId?.(c())}
                    tractate={props.tractate}
                    page={props.page}
                    specialBlocks={def().blocks}
                    onHighlightRange={
                      def().forwardHighlight ? (r) => props.onHighlightRange?.(r) : undefined
                    }
                    extras={def().extras?.({
                      content: c(),
                      generationByName: props.generationByName,
                      onPushRabbi: props.onPushRabbi,
                      dafSections: props.dafSections ?? [],
                      onOpenArgument: props.onOpenArgument,
                      onFocusSection: props.onFocusSection,
                      onOpenMap: props.onOpenMap,
                      physicalSummary: props.physicalSummary,
                      weightLens: props.weightLens,
                      onWeightLensChange: props.onWeightLensChange,
                      onOpenBackground: props.onOpenBackground,
                      onOpenTidbit: props.onOpenTidbit,
                      onOpenHalacha: props.onOpenHalacha,
                      onOpenStory: props.onOpenStory,
                      geography: props.geography,
                    })}
                  />
                )}
              </Show>

              <Show when={c().kind === 'source-person'}>
                <SourcePerson
                  id={(c() as Extract<SidebarContent, { kind: 'source-person' }>).id}
                  pins={pageRevisions.pins()}
                  pinsRequired={pageRevisions.required}
                  pinsLoading={pageRevisions.loading()}
                  onRetryPins={pageRevisions.retry}
                />
              </Show>
              <Show when={c().kind === 'voice-group'}>
                <VoiceGroupBody
                  group={(c() as Extract<SidebarContent, { kind: 'voice-group' }>).group}
                />
              </Show>

              <Show when={c().kind === 'place'}>
                <SidebarPanelFromHint
                  hint={PLACES_HINT}
                  instance={(c() as Extract<SidebarContent, { kind: 'place' }>).place}
                  tractate={props.tractate}
                  page={props.page}
                  chips={
                    <PlaceChips place={(c() as Extract<SidebarContent, { kind: 'place' }>).place} />
                  }
                />
              </Show>
            </aside>
          </ConceptLinkProvider>
        </RabbiLinkProvider>
      )}
    </Show>
  );
}
