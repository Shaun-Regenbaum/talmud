import { describe, expect, it } from 'vitest';
import { aliasRedirect } from '../src/worker/host-redirect';

const C = 'talmud.dev';

describe('aliasRedirect', () => {
  it('sends the French host to the main site with French on, keeping path and query', () => {
    expect(aliasRedirect('https://francais.talmud.dev/?tractate=Berakhot&page=3a', 'GET', C)).toBe(
      'https://talmud.dev/?tractate=Berakhot&page=3a&lang=fr',
    );
  });
  it('opens the Spanish reader and preserves the selected daf', () => {
    expect(aliasRedirect('https://espanol.talmud.dev/?tractate=Berakhot&page=2a', 'GET', C)).toBe(
      'https://talmud.dev/?tractate=Berakhot&page=2a&lang=es',
    );
  });
  it('keeps a language the link already names', () => {
    expect(aliasRedirect('https://francais.talmud.dev/?lang=he', 'GET', C)).toBe(
      'https://talmud.dev/?lang=he',
    );
  });
  it('leaves the API, MCP and non-page requests on the French host alone', () => {
    expect(
      aliasRedirect('https://francais.talmud.dev/api/daf-view/Berakhot/2a', 'GET', C),
    ).toBeNull();
    expect(aliasRedirect('https://francais.talmud.dev/mcp', 'POST', C)).toBeNull();
    expect(aliasRedirect('https://francais.talmud.dev/', 'POST', C)).toBeNull();
  });
  it('still moves the old legacy host without adding a language', () => {
    expect(aliasRedirect('https://talmud.shaunregenbaum.com/x?y=1', 'GET', C)).toBe(
      'https://talmud.dev/x?y=1',
    );
  });
  it('ignores the main host', () => {
    expect(aliasRedirect('https://talmud.dev/', 'GET', C)).toBeNull();
  });
});
