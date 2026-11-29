import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conversationWebsite } from '../../apps/browser-extension/src/lib/website.js';

test('extension opens the website separately from its capture API', () => {
  assert.equal(conversationWebsite(), 'http://127.0.0.1:5173/app/conversations');
  assert.equal(conversationWebsite('http://localhost:5174/app/connections?token=discard'), 'http://localhost:5174/app/conversations');
  assert.equal(conversationWebsite('https://memory.example.org'), 'https://memory.example.org/app/conversations');
});

test('website links reject API destinations, credentials and unsafe protocols', () => {
  for (const value of ['https://project.supabase.co', 'https://project.supabase.in', 'javascript:alert(1)', 'file:///tmp/context', 'https://user:secret@example.org', 'http://remote.example.org']) {
    assert.throws(() => conversationWebsite(value));
  }
});
