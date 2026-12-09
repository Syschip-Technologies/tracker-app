import assert from 'node:assert/strict'
import test from 'node:test'
import { feedbackFormLink, feedbackScreen } from '../app/utils/feedbackForm.ts'

const prefilled = 'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.1=VERSION&entry.2=PLATFORM&entry.3=SCREEN&entry.4=Idea'

test('the pre-filled placeholders become the app context and other answers stay', () => {
  const link = new URL(feedbackFormLink(prefilled, { version: '1.0.0 (4) · production', platform: 'android', screen: '/app/journal' })!)
  assert.equal(link.searchParams.get('entry.1'), '1.0.0 (4) · production')
  assert.equal(link.searchParams.get('entry.2'), 'android')
  assert.equal(link.searchParams.get('entry.3'), '/app/journal')
  assert.equal(link.searchParams.get('entry.4'), 'Idea')
  assert.equal(link.searchParams.get('usp'), 'pp_url')
})

test('no link, a malformed link or a non-https link shows no button', () => {
  const context = { version: 'v', platform: 'web', screen: '/app' }
  assert.equal(feedbackFormLink('', context), null)
  assert.equal(feedbackFormLink('not a url', context), null)
  assert.equal(feedbackFormLink('http://docs.google.com/forms/x', context), null)
  assert.equal(feedbackFormLink('javascript:alert(1)', context), null)
})

test('the screen is the route pattern, never its values', () => {
  assert.equal(feedbackScreen({ path: '/app/story/123', matched: [{ path: '/app' }, { path: '/app/story/:id' }] }), '/app/story/:id')
  assert.equal(feedbackScreen({ path: '/app/journal', matched: [] }), '/app/journal')
})
