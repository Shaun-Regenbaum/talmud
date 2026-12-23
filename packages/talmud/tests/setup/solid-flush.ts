import { configure } from '@solidjs/testing-library';
import { flush } from 'solid-js';

// Solid 2 applies a change when its batch flushes, a microtask after the
// event that caused it. Testing Library sends every fireEvent through
// eventWrapper, so flushing here lets a test check the page straight after an
// event. React's testing library uses the same hook to wrap events in act().
// Tests that click with el.click() or set a signal directly still call
// flush() themselves.
configure({
  eventWrapper: (cb) => {
    const result = cb();
    flush();
    return result;
  },
});
