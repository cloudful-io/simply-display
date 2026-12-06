import { describe, expect, it } from 'vitest'
import { isAllowedAlbumUrl, parseAlbumHtml } from '@/lib/photos'

const html = `
<script>AF_initDataCallback({data:[null,[
["AF1QipAAA",["https://lh3.googleusercontent.com/pw/one",4032,3024,null],1700000000000],
["AF1QipBBB",["https://lh3.googleusercontent.com/pw/two",1080,1920,null],1700000000001],
["AF1QipAAA",["https://lh3.googleusercontent.com/pw/one",4032,3024,null],1700000000000]
]]});</script>
<img src="https://lh3.googleusercontent.com/pw/cover=w600">`

describe('parseAlbumHtml', () => {
  it('extracts unique photos with dimensions', () => {
    expect(parseAlbumHtml(html)).toEqual([
      { url: 'https://lh3.googleusercontent.com/pw/one', width: 4032, height: 3024 },
      { url: 'https://lh3.googleusercontent.com/pw/two', width: 1080, height: 1920 },
    ])
  })

  it('returns nothing for unrelated pages', () => {
    expect(parseAlbumHtml('<html>Sign in</html>')).toEqual([])
  })
})

describe('isAllowedAlbumUrl', () => {
  it('accepts Google Photos share links only', () => {
    expect(isAllowedAlbumUrl('https://photos.app.goo.gl/abc')).toBe(true)
    expect(isAllowedAlbumUrl('https://photos.google.com/share/AF1Qip?key=x')).toBe(true)
    expect(isAllowedAlbumUrl('http://photos.app.goo.gl/abc')).toBe(false)
    expect(isAllowedAlbumUrl('https://example.com/abc')).toBe(false)
    expect(isAllowedAlbumUrl('')).toBe(false)
  })
})
