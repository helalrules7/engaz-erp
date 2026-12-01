import { describe, expect, it } from 'vitest';
import { originsFor, readEndpoints } from './endpoints';

describe('the origins the web build talks to', () => {
  it('adds the WebSocket twin of the public origin (PowerSync streams over it)', () => {
    expect(originsFor('https://fin.example.com')).toEqual(['https://fin.example.com', 'wss://fin.example.com']);
    expect(originsFor('http://localhost:3110/')).toEqual(['http://localhost:3110', 'ws://localhost:3110']);
    expect(() => originsFor('ftp://example.com')).toThrow();
  });

  it('reads the list the installer build wrote, and refuses anything else', () => {
    expect(readEndpoints('{"origins":["https://fin.example.com"]}')).toEqual(['https://fin.example.com']);
    expect(() => readEndpoints('{"origins":"https://fin.example.com"}')).toThrow();
  });

  it('accepts only bare https or wss origins, nothing that could widen the CSP', () => {
    expect(readEndpoints('{"origins":["https://fin.example.com","wss://fin.example.com:8443"]}')).toHaveLength(2);
    for (const bad of ['https://a.example; script-src *', '*', 'https://*.example.com', 'http://fin.example.com', 'ws://fin.example.com', 'https://fin.example.com/', 'https://fin.example.com/path', 'https://user@fin.example.com']) {
      expect(() => readEndpoints(JSON.stringify({ origins: [bad] })), bad).toThrow();
    }
  });
});
