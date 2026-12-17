import { describe, expect, it } from 'vitest'
import { renderMarkdownToHtml } from '../markdownRenderer.js'
import { isAllowedServerUrl } from '../urlUtils.js'
import { obsidianUrlForPath } from '../obsidianBridge.js'

describe('popup preview never turns page text into HTML', () => {
  it('escapes tags in plain text', () => {
    const html = renderMarkdownToHtml('hi <form action=https://evil.example><input type=password> <img src=x>')
    expect(html).not.toMatch(/<form|<input|<img/)
    expect(html).toContain('&lt;form')
  })

  it('keeps markdown links, images and emphasis', () => {
    const html = renderMarkdownToHtml('**b** [l](https://a.example "t") ![i](https://a.example/x.png)')
    expect(html).toContain('<strong>b</strong>')
    expect(html).toContain('<a href="https://a.example" title="t"')
    expect(html).toContain('<img src="https://a.example/x.png"')
  })

  it('drops links that are not http(s) or mailto', () => {
    const html = renderMarkdownToHtml('[x](javascript:void) [y](chrome-extension://abc/p.html)')
    expect(html).not.toContain('href')
  })
})

describe('server address check', () => {
  it.each([
    ['https://app.glassy.fyi', true],
    ['http://localhost:3000', true],
    ['http://127.0.0.1:3010', true],
    ['http://192.168.1.20:3000', true],
    ['http://10.0.0.5', true],
    ['http://172.20.1.1:8080', true],
    ['http://pozicasa.tail1234.ts.net', true],
    ['http://10.0.0.1.evil.example', false],
    ['http://192.168.1.1.nip.io', false],
    ['http://example.com', false],
    ['http://172.32.0.1', false],
    ['http://user:pw@localhost', false],
    ['ftp://localhost', false],
    ['not a url', false],
  ])('%s → %s', (url, ok) => {
    expect(isAllowedServerUrl(url)).toBe(ok)
  })
})

describe('Obsidian bridge stays on the Obsidian address', () => {
  it('joins normal paths', () => {
    expect(obsidianUrlForPath('https://127.0.0.1:27124', '/vault/Notes/a.md')).toBe('https://127.0.0.1:27124/vault/Notes/a.md')
  })
  it.each(['.evil.example/x', '@evil.example/x', '//evil.example/x', 'vault/a.md', null])('refuses %s', (path) => {
    expect(obsidianUrlForPath('http://obsidian.lan', path)).toBeNull()
  })
})
