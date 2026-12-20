import { describe, expect, it } from 'vitest';
import { clientIp } from '../src/sockets/index.js';

describe('clientIp', () => {
  it('trusts only the configured number of proxy hops, like Express', () => {
    // No proxy: the header is the client's own claim and is ignored.
    expect(clientIp('6.6.6.6', '9.9.9.9', 0)).toBe('9.9.9.9');
    // One proxy (nginx): it appends the real client, so a forged first entry is skipped.
    expect(clientIp('6.6.6.6, 1.2.3.4', '172.18.0.5', 1)).toBe('1.2.3.4');
    // Caddy + nginx.
    expect(clientIp('6.6.6.6, 1.2.3.4, 172.18.0.9', '172.18.0.5', 2)).toBe('1.2.3.4');
    // Fewer hops than configured: the leftmost known address, never undefined.
    expect(clientIp(undefined, '9.9.9.9', 2)).toBe('9.9.9.9');
  });
});
