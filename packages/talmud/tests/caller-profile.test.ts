import { describe, expect, it } from 'vitest';
import { callerProfile, logoUrl, shortNetwork, shortNetworks } from '../src/lib/callerProfile';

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

describe('shortNetwork', () => {
  it('calls one company by one name, however its networks are registered', () => {
    expect(shortNetworks(['Cloudflare London, LLC', 'Cloudflare, Inc.', 'Google LLC'])).toEqual([
      'Cloudflare',
      'Google',
    ]);
    expect(
      shortNetworks([
        'Amazon Data Services Northern Virginia',
        'Amazon Technologies Inc.',
        'Amazon.com, Inc.',
      ]),
    ).toEqual(['Amazon']);
    expect(shortNetwork('Amazon Asia-Pacific Resources Private Limited')).toBe('Amazon');
    expect(shortNetwork('OVHcloud')).toBe('OVH');
    expect(shortNetwork('Apple Distribution International Ltd.')).toBe('Apple');
    expect(shortNetwork('Microsoft Corporation')).toBe('Microsoft');
    expect(shortNetwork('Verizon Business')).toBe('Verizon');
    expect(shortNetwork('Anthropic, PBC')).toBe('Anthropic');
  });

  it('does not credit a big company with a firm that only shares a word', () => {
    expect(shortNetwork('Apple Inc.')).toBe('Apple');
    expect(shortNetwork('Apple Bank for Savings')).toBe('Apple Bank for Savings');
    expect(shortNetwork('Pineapple Networks Ltd')).toBe('Pineapple Networks');
    expect(shortNetwork('AzureWave Technology Inc.')).toBe('AzureWave Technology');
    expect(shortNetwork('Not Google Hosting LLC')).toBe('Not Google Hosting');
    expect(shortNetwork('Amazonas Telecom')).toBe('Amazonas Telecom');
    expect(shortNetwork('Amazon')).toBe('Amazon');
    expect(shortNetworks(['Google LLC', 'Not Google Hosting LLC'])).toEqual([
      'Google',
      'Not Google Hosting',
    ]);
  });

  it('drops the legal ending from a company it does not know', () => {
    expect(shortNetwork('Hetzner Online GmbH')).toBe('Hetzner');
    expect(shortNetwork('Example Hosting, Inc.')).toBe('Example Hosting');
    expect(shortNetwork('Some Telecom Ltd')).toBe('Some Telecom');
    expect(shortNetwork('Plain Name')).toBe('Plain Name');
  });

  it('lowers a registry handle written in capitals, and leaves initials alone', () => {
    expect(shortNetwork('BROADBAND-CABLES')).toBe('Broadband-Cables');
    expect(shortNetwork('CHINANET BACKBONE')).toBe('Chinanet Backbone');
    expect(shortNetwork('DTAG')).toBe('DTAG');
    expect(shortNetwork('KPN')).toBe('KPN');
  });

  it('never returns an empty name', () => {
    expect(shortNetwork('LLC')).toBe('LLC');
    expect(shortNetworks([])).toEqual([]);
  });
});

describe('logoUrl', () => {
  it('asks the icon service for the site’s own icon', () => {
    expect(logoUrl('anthropic.com')).toBe('https://icons.duckduckgo.com/ip3/anthropic.com.ico');
  });
});
