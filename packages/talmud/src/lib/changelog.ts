/**
 * What changed in the app, newest first. This is the single source for the
 * #changelog page, and CI will not let a change reach production without a new
 * entry here (scripts/check-changelog.mjs).
 *
 * Write for a reader of the app, not for a developer: say what they will
 * notice, in plain words. One entry per release-sized change.
 */

export interface ChangelogEntry {
  /** Day it reached readers, YYYY-MM-DD. */
  date: string;
  /** Short headline in plain words. */
  title: string;
  /** One or two sentences on what a reader will notice. */
  body: string;
  /** Pull request number, when there is one. */
  pr?: number;
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-11-30',
    title: 'The test site shows the real Analytics numbers',
    body: 'On staging.talmud.dev, the Analytics page now reads the live site’s numbers instead of an empty page, and staging visits are counted in them.',
  },
  {
    date: '2026-11-30',
    title: 'A Data page, and a shorter footer',
    body: 'The footer now has six links: About, Analytics, Data, Connect, GitHub and Tanach. The new Data page shows what we read, what we make from it, and the names we have not matched yet, and links to People, the passage map, text alignment and How it works. Usage is now called Analytics and always opens on Traffic.',
    pr: 880,
  },
  {
    date: '2026-11-30',
    title: 'The Geography chip is now Bavel & Israel, with a map for each land',
    body: 'The panel opens with a bar showing how many of the daf’s sages come from Eretz Yisrael and how many from Bavel, and how many lived in both. Below it are two maps side by side, one for each land. If every sage on the daf is from one land, you get a single larger map.',
  },
  {
    date: '2026-11-30',
    title: 'Sage lookup failures show up and can be retried',
    body: 'When looking up a sage fails, the reader now says so and lets you try again, instead of showing nothing.',
    pr: 877,
  },
  {
    date: '2026-11-29',
    title: 'French interface',
    body: 'The reader, the About page and the loading text can now be read in French, with Hebrew names first as in English.',
    pr: 869,
  },
  {
    date: '2026-11-29',
    title: 'Share previews for talmud.dev and tanach.dev',
    body: 'Links to either site now show a preview card when pasted into a chat or a post.',
    pr: 868,
  },
];
