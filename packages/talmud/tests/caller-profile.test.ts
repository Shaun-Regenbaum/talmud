import { describe, expect, it } from 'vitest';
import { callerProfile, logoUrl } from '../src/lib/callerProfile';

// The "Who calls the API" table shows each caller with a plain name, one line
// saying what kind of caller it is, and a logo when it has a home site. These
// pin that it says what is known and never makes a caller up.

describe('callerProfile', () => {
  it('names a generic tool and says it is someone’s script', () => {
    expect(callerProfile({ label: 'curl (unnamed)', kind: 'unlabeled' })).toEqual({
      title: 'curl',
      domain: 'curl.se',
      what: 'tool',
    });
    expect(callerProfile({ label: 'node (unnamed)', kind: 'unlabeled' })).toMatchObject({
      title: 'Node.js',
      domain: 'nodejs.org',
    });
    // A tool the list does not know keeps its own label and gets no logo.
    expect(callerProfile({ label: 'zig-http (unnamed)', kind: 'unlabeled' })).toEqual({
      title: 'zig-http (unnamed)',
      what: 'tool',
    });
  });

  it('recognises crawlers and link previews that name themselves', () => {
    expect(callerProfile({ label: 'yisouspider', kind: 'named' })).toEqual({
      title: 'Yisou spider (Shenma search)',
      domain: 'sm.cn',
      what: 'crawler',
    });
    expect(callerProfile({ label: 'GPTBot', kind: 'named' })).toMatchObject({
      what: 'aiCrawler',
      domain: 'openai.com',
    });
    expect(callerProfile({ label: 'slackbot', kind: 'named' }).what).toBe('linkPreview');
  });

  it('leaves an unknown name as it is, and never lets a claimed name choose a logo', () => {
    expect(callerProfile({ label: 'kiddushin-daf-build', kind: 'named' })).toEqual({
      title: 'kiddushin-daf-build',
      what: 'named',
    });
    // A name is whatever the caller typed into a header. Even when it looks
    // like a web address, the page fetches no image for it.
    expect(callerProfile({ label: 'cors.tools', kind: 'named' })).toEqual({
      title: 'cors.tools',
      what: 'named',
    });
    expect(callerProfile({ label: 'evil.example', kind: 'declared' })).toEqual({
      title: 'evil.example',
      what: 'app',
    });
  });

  it('shows a website by its public name and logo, and a private page by neither', () => {
    expect(callerProfile({ label: 'example.org', kind: 'site' })).toEqual({
      title: 'example.org',
      what: 'site',
      domain: 'example.org',
    });
    expect(callerProfile({ label: 'private', kind: 'site' })).toEqual({ what: 'privateSite' });
  });

  it('gives an AI assistant its company’s logo, and the owner’s jobs none', () => {
    expect(callerProfile({ label: 'AI assistant (Anthropic network)', kind: 'assistant' })).toEqual(
      {
        title: 'AI assistant (Anthropic network)',
        what: 'assistant',
        domain: 'anthropic.com',
      },
    );
    expect(callerProfile({ label: 'Internal job (owner)', kind: 'internal' })).toEqual({
      title: 'Internal job (owner)',
      what: 'ownJob',
    });
  });

  it('leaves the name to the page for a browser with no site, and for no name at all', () => {
    expect(callerProfile({ label: 'Browser on another site', kind: 'browser' })).toEqual({
      what: 'browser',
    });
    expect(callerProfile({ label: 'No User-Agent', kind: 'silent' })).toEqual({ what: 'silent' });
  });
});

describe('logoUrl', () => {
  it('asks the icon service for the site’s own icon', () => {
    expect(logoUrl('anthropic.com')).toBe('https://icons.duckduckgo.com/ip3/anthropic.com.ico');
  });
});
