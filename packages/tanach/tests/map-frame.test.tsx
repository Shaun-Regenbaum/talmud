import { fitBbox, frameBbox, GeoMap, landAspect } from '@corpus/ui/GeoMap';
import { render } from '@solidjs/web';
import { afterEach, describe, expect, it } from 'vitest';

/** How wide a map of this area is for its height, as it is drawn. */
const shape = (b: ReturnType<typeof frameBbox>) =>
  ((b.lonMax - b.lonMin) * Math.cos(((b.latMin + b.latMax) / 2) * (Math.PI / 180))) /
  (b.latMax - b.latMin);

// Exodus 1: Raamses and Pithom in the Delta, and finds from Thebes far south.
const EXODUS_1 = [
  { id: 'Raamses', name: 'Raamses', lat: 30.8, lng: 31.83 },
  { id: 'Pithom', name: 'Pithom', lat: 30.55, lng: 32.1 },
  { id: 'find:brooklyn', name: 'Papyrus Brooklyn', lat: 25.72, lng: 32.6, kind: 'find' as const },
];
const TIGHT = fitBbox(EXODUS_1, undefined, { padFrac: 0.22, minSpan: 0.8 });

describe('a map with a set shape', () => {
  it('was a tall thin strip before, which the panel stretched to four times its size', () => {
    expect(shape(TIGHT)).toBeLessThan(0.4);
  });

  it('keeps its shape by showing more land, and leaves nothing out', () => {
    for (const aspect of [0.7, 1.1, 1.4, 2.1]) {
      const framed = frameBbox(TIGHT, aspect);
      expect(shape(framed)).toBeCloseTo(aspect, 1);
      expect(framed.lonMin).toBeLessThanOrEqual(TIGHT.lonMin);
      expect(framed.lonMax).toBeGreaterThanOrEqual(TIGHT.lonMax);
      expect(framed.latMin).toBeLessThanOrEqual(TIGHT.latMin);
      expect(framed.latMax).toBeGreaterThanOrEqual(TIGHT.latMax);
    }
  });

  it('slides along instead of running off the edge of the base map', () => {
    const west = { lonMin: 27, lonMax: 28, latMin: 27, latMax: 33 };
    const framed = frameBbox(west, 1.4);
    expect(framed.lonMin).toBe(26.5);
    expect(shape(framed)).toBeCloseTo(1.4, 1);
  });
});

describe('a frame the base map cannot fill', () => {
  it('is made narrower, so there is no empty sea at the sides', () => {
    // From Egypt to Assyria: nearly the whole base map.
    const wide = { lonMin: 28, lonMax: 50, latMin: 25, latMax: 39 };
    const aspect = landAspect(wide, 2.1);
    expect(aspect).toBeLessThan(1.6);
    const framed = frameBbox(wide, aspect);
    expect(framed.lonMin).toBeGreaterThanOrEqual(26.4);
    expect(framed.lonMax).toBeLessThanOrEqual(51.6);
  });

  it('lines up with the land when it needs all of it', () => {
    // Genesis 12: far to one side of the base map, and drawn as wide as it goes.
    const genesis12 = { lonMin: 28, lonMax: 43, latMin: 26, latMax: 39 };
    const framed = frameBbox(genesis12, landAspect(genesis12, 1.9));
    expect(framed.lonMin).toBeCloseTo(26.5, 1);
    expect(framed.lonMax).toBeCloseTo(51.5, 1);
  });

  it('leaves a smaller area with the shape asked for', () => {
    expect(landAspect(TIGHT, 1.4)).toBe(1.4);
  });
});

describe('the drawing', () => {
  let dispose: (() => void) | undefined;
  afterEach(() => {
    dispose?.();
    document.body.replaceChildren();
  });
  const viewBox = () =>
    (document.querySelector('.geomap-svg')?.getAttribute('viewBox') ?? '').split(' ').map(Number);

  it('is as wide as the panel, so its labels are never enlarged', () => {
    dispose = render(() => <GeoMap bbox={TIGHT} points={EXODUS_1} aspect={1.4} />, document.body);
    const [, , width, height] = viewBox();
    expect(width).toBeGreaterThan(360);
    expect(width).toBeLessThan(400);
    expect(height).toBeLessThan(290);
  });

  it('is unchanged for a map that sets a height instead', () => {
    dispose = render(() => <GeoMap bbox={TIGHT} points={EXODUS_1} height={270} />, document.body);
    const [, , width, height] = viewBox();
    expect(height).toBe(270);
    expect(width).toBeLessThan(110);
  });
});
