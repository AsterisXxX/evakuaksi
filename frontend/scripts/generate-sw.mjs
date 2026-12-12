import {
  readdir,
  readFile,
  writeFile,
} from 'node:fs/promises'

import { resolve, relative, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(
  new URL('../dist/', import.meta.url),
)

async function walk(directory) {
  const entries = await readdir(directory, {
    withFileTypes: true,
  })

  const files = []

  for (const entry of entries) {
    const path = resolve(directory, entry.name)

    if (entry.isDirectory()) {
      files.push(...await walk(path))
    } else if (entry.isFile()) {
      files.push(path)
    }
  }

  return files
}

const files = (await walk(dist))
  .map(path => ({
    path,
    url: '/' + relative(dist, path)
      .split(sep)
      .join('/'),
  }))
  .filter(({ url }) =>
    url === '/index.html' ||
    url === '/manifest.webmanifest' ||
    url.startsWith('/icons/') ||
    (
      url.startsWith('/assets/') &&
      /\.(js|css|woff2|svg|png|webp)$/.test(url)
    ),
  )
  .sort((a, b) => a.url.localeCompare(b.url))

if (!files.some(file => file.url === '/index.html')) {
  throw new Error('Application shell is missing')
}

const hash = createHash('sha256')

// Worker implementation changes must invalidate its cache version.
hash.update(await readFile(fileURLToPath(import.meta.url)))

for (const file of files) {
  hash.update(file.url)
  hash.update(await readFile(file.path))
}

const version = hash.digest('hex').slice(0, 16)
const urls = files.map(file => file.url)

const worker = `
const CACHE_PREFIX = 'evakuaksi-shell-'
const CACHE_NAME = CACHE_PREFIX + ${JSON.stringify(version)}
const PRECACHE_URLS = ${JSON.stringify(urls)}
const ALLOWED_ASSETS = new Set(PRECACHE_URLS)

const APP_ROUTES = new Set([
  '/',
  '/informasi',
  '/persiapan',
  '/keluarga',
  '/simulasi',
  '/kartu-darurat',
  '/tentang',
])

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)

    await cache.addAll(
      PRECACHE_URLS.map(url => new Request(url, {
        cache: 'reload',
        credentials: 'omit',
        redirect: 'error',
      })),
    )
  })())
})

self.addEventListener('message', event => {
  if (event.data?.type !== 'EVAKUAKSI_ACTIVATE_UPDATE') {
    return
  }

  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()

    await Promise.all(
      names
        .filter(name =>
          name.startsWith(CACHE_PREFIX) &&
          name !== CACHE_NAME,
        )
        .map(name => caches.delete(name)),
    )

    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)

  if (url.origin !== self.location.origin) return

  const isApi =
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/')

  // No API requests are read from or written to Cache Storage.
  if (isApi) {
    event.respondWith(fetch(request, {
      cache: 'no-store',
    }))
    return
  }

  if (request.method !== 'GET') return

  // Navigation fallback is restricted to application routes.
  if (request.mode === 'navigate') {
    if (!APP_ROUTES.has(url.pathname)) return

    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)

      // Keep HTML and assets on the active worker's release.
      return (
        await cache.match('/index.html')
      ) || Response.error()
    })())

    return
  }

  // Never dynamically cache arbitrary requests.
  if (
    url.search ||
    !ALLOWED_ASSETS.has(url.pathname)
  ) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)

    return (
      await cache.match(url.pathname)
    ) || fetch(request)
  })())
})
`

await writeFile(
  resolve(dist, 'sw.js'),
  worker.trim() + '\n',
)

await writeFile(
  resolve(dist, 'precache-manifest.json'),
  JSON.stringify({
    version,
    assets: urls,
  }, null, 2) + '\n',
)

console.log('PWA_CACHE_VERSION=' + version)
console.log('PWA_PRECACHE_ASSETS=' + urls.length)
console.log('PWA_SERVICE_WORKER_GENERATED=PASS')
