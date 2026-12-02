#!/usr/bin/env node
// Copies the exercise stills and animations next to a built app, as exercise-media/still and /clip:
//
//   node scripts/catalogue/stage-media.mjs frontend/dist                 web demo, 180 px from catalogue/media
//   APP_MEDIA_DIR=/private/app node scripts/catalogue/stage-media.mjs frontend/dist
//                                                                        Android package: larger animations
//   VITE_CLIP_EXT=webp APP_MEDIA_DIR=/private/app-webp ...              ... as animated WebP (the release)
//
// The media are licensed from Gym visual for openGym only (catalogue/media/NOTICE.md). 180 px is
// what may sit in the repository, a website or a self-hosted server; anything larger may only
// ever end up inside a compiled app package, so APP_MEDIA_DIR is set by the release build alone
// and points at the maintainer's private copy, never at anything in this repository.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const cleanMedia = process.env.CLEAN_MEDIA === '1' || args.includes('--clean-media')
const outArg = args.find(a => !a.startsWith('--')) || 'frontend/dist'
const out = path.resolve(outArg)
const media = path.join(ROOT, 'catalogue/media')
const appDir = process.env.APP_MEDIA_DIR
const clipExt = process.env.VITE_CLIP_EXT === 'webp' ? '.webp' : '.mp4'
if (!cleanMedia && clipExt === '.webp' && !appDir) {
  console.error('VITE_CLIP_EXT=webp needs APP_MEDIA_DIR: the repository only has the MP4 animations')
  process.exit(1)
}

// A release folder holds one kind of file: asking it for the other copied nothing, and an app
// without a single animation passed every check after (#962). Checked before anything is copied.
const clipFrom = appDir || path.join(media, 'clip')
if (!cleanMedia && (!fs.existsSync(clipFrom) || !fs.readdirSync(clipFrom).some(f => f.endsWith(clipExt)))) {
  console.error(`no ${clipExt} animations in ${clipFrom}${appDir && clipExt === '.mp4' ? ': a release folder holds WebP, set VITE_CLIP_EXT=webp' : ''}`)
  process.exit(1)
}

const copyDir = (from, to, ext) => {
  fs.mkdirSync(to, { recursive: true })
  let n = 0
  for (const f of fs.readdirSync(from)) {
    if (!f.endsWith(ext)) continue
    fs.copyFileSync(path.join(from, f), path.join(to, f))
    n++
  }
  return n
}
const dest = path.join(out, 'exercise-media')
if (cleanMedia) {
  fs.rmSync(path.join(dest, 'still'), { recursive: true, force: true })
  fs.rmSync(path.join(dest, 'clip'), { recursive: true, force: true })
  const hdDir = path.join(media, 'hd')
  const hdFiles = fs.existsSync(hdDir) ? copyDir(hdDir, path.join(dest, 'hd'), '.webp') : 0
  if (!hdFiles) {
    console.error('CLEAN_MEDIA=1 requires catalogue/media/hd/*.webp (run scripts/catalogue/fetch-hd-media.mjs)')
    process.exit(1)
  }
  fs.writeFileSync(
    path.join(dest, 'NOTICE.md'),
    '# Clean Media Build Notice\n\nThis package excludes proprietary 180px Gym Visual stills and clips.\nBundled 720px exercise photos (`hd/`) come from yuhonas/free-exercise-db (The Unlicense — Public Domain).\nAnatomical muscle maps are MIT-licensed vector SVGs.\n'
  )
  console.log(`media (CLEAN_MEDIA=1): 0 stills, 0 clips, ${hdFiles} public-domain HD frames -> ${path.relative(ROOT, out) || out}`)
  process.exit(0)
}
const stills = copyDir(path.join(media, 'still'), path.join(dest, 'still'), '.webp')
const clips = copyDir(clipFrom, path.join(dest, 'clip'), clipExt)
const hdDir = path.join(media, 'hd')
const hdFiles = fs.existsSync(hdDir) ? copyDir(hdDir, path.join(dest, 'hd'), '.webp') : 0
fs.copyFileSync(path.join(media, 'NOTICE.md'), path.join(dest, 'NOTICE.md'))
console.log(`media: ${stills} stills, ${clips} animations${appDir ? ' (app size)' : ''}${hdFiles ? `, ${hdFiles} HD frames` : ''} -> ${path.relative(ROOT, out) || out}`)
