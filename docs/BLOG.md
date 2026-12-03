# Acuity Updates (Ghost) at `/blog`

The blog and updates section is a self-hosted [Ghost](https://ghost.org) 6 install that runs as its own
Railway service. The public site's `server.mjs` proxies `/blog/*` to it over Railway's private network, so
readers only ever see `acuity.institute/blog/…`, with the same header, footer, fonts and colours as the rest of
the site. The homepage shows the three newest posts through a small cached endpoint.

```
Browser ──► acuity-landing (server.mjs, :8080)
              ├─ /blog/*            ──stream──► ghost (:2368, private)  ──► MySQL 8 (private)
              ├─ /api/blog/latest   ──cached 60s, Content API key server-side──┘      ghost volume: /var/lib/ghost/content
              └─ everything else    ──► static dist/ (unchanged)
```

## What lives where

| Path | Purpose |
|---|---|
| `ghost/Dockerfile` | `ghost:6-alpine` plus the Acuity theme, light defaults (no update check, no Explore/RPC ping, no Gravatar, staff device verification off because no mail is configured). |
| `ghost/acuity-entrypoint.sh` | Copies the baked theme into the content volume on every start, then runs Ghost's own entrypoint. A redeploy therefore ships theme changes. |
| `ghost/themes/acuity/` | The branded theme: `default.hbs`, `index.hbs`, `post.hbs`, `page.hbs`, `tag.hbs`, `author.hbs`, `error.hbs`, partials, `assets/css/screen.css`, `assets/js/main.js` (copy-link and menu only, ~1 KB). |
| `server-blog.mjs` | The `/blog` proxy (all methods, streamed, Range and cookies preserved, `X-Forwarded-*` set) and `/api/blog/latest`. |
| `src/components/LatestUpdates.tsx` | Homepage "04 · Updates from the Institute". Hidden entirely when there are no posts or the blog is unreachable. |
| `tests/blog-proxy.test.mjs` | Proxy path ownership, admin POSTs, ranged images, caching, key never reaching the browser, noindex, unconfigured fallback. |
| `scripts/zip-theme.mjs` | `npm run ghost:theme:zip` writes `dist/ghost/acuity-theme.zip` (also runs at the end of `npm run build`). `npm run ghost:theme:check` runs gscan. |

### Theme design notes
Tokens are copied from `src/index.css`, `tailwind.config.js`, `navigation.css` and `tools.css`: void `#09090f`,
gold `#d4a843 → #e8c96a`, Cormorant Garamond for display, Inter for text, JetBrains Mono for labels, the
`.glow-panel` card edge, the numbered mono section label, the fixed glass navigation bar and the footer with the
large faint "ACUITY". If those change on the main site, update `ghost/themes/acuity/assets/css/screen.css`.
Accessibility: skip link, visible focus rings, 44 px targets, `prefers-reduced-motion`, AA text contrast.
SEO: Ghost's `{{ghost_head}}` supplies canonical URLs, Open Graph/Twitter cards and Article JSON-LD; RSS is at
`/blog/rss/` and the sitemap at `/blog/sitemap.xml` (referenced from `public/robots.txt`). The theme has
editable settings in Ghost Admin → Settings → Design (index eyebrow, title, intro, closing call to action).
Members, newsletters, portal, comments and recommendations are switched off in settings.

## Environment variables

**ghost** service
| Name | Value |
|---|---|
| `url` | Public URL including `/blog/`, e.g. `https://acuity.institute/blog/` (staging: the staging domain + `/blog/`). |
| `database__client` | `mysql` |
| `database__connection__host/port/user/password/database` | References to the MySQL service: `${{MySQL.MYSQLHOST}}` etc. |
| `PORT` | `2368` |
| `mail__from` | `Acuity Institute Updates <noreply@acuity.institute>` |
| `privacy__useExplorePing` | `false` |
| Optional mail | `mail__transport=SMTP`, `mail__options__host`, `mail__options__port`, `mail__options__secure`, `mail__options__auth__user`, `mail__options__auth__pass` (set as Railway variables, never in the repo). Needed for password-reset and staff-invite emails. |

**acuity-landing** service
| Name | Value |
|---|---|
| `GHOST_INTERNAL_URL` | `http://ghost.railway.internal:2368`. When unset, `/blog` stays a 404 and the homepage section is hidden, so this branch is safe to deploy before Ghost exists. |
| `GHOST_CONTENT_API_KEY` | Content API key from Ghost Admin → Settings → Integrations → "Acuity homepage feed". Server-side only. |
| `SITE_NOINDEX` | `true` on staging only: adds `X-Robots-Tag: noindex, nofollow` to every response and serves a disallow-all `robots.txt`. Never set in production. |
| `BLOG_LATEST_CACHE_MS` | Optional, default `60000`. |

## Admin
Ghost Admin is at `<site>/blog/ghost/`. Create posts there; tags become topic pills, the first tag is the
primary tag shown on cards. Feature images should be at least 1600 px wide; add alt text in the image settings.

## Staging (Railway project `acuity-institute`, environment `staging`)
Services: `landing-staging` (this repo, uploaded from the feature branch), `ghost` (from `ghost/`), `MySQL`
(Railway template) and the `ghost-volume` mounted at `/var/lib/ghost/content`.

```bash
# from the repo root, with the Railway CLI logged in
railway up ./ghost --path-as-root -p <project> -e staging -s ghost --detach
railway up -p <project> -e staging -s landing-staging --detach
```

The staging sample posts are tagged `sample` and can be deleted from Ghost Admin.

## Promoting to production
1. Merge the PR to `main` (deploys `acuity-landing`; with no `GHOST_INTERNAL_URL` nothing changes publicly).
2. In the `production` environment add the MySQL template service, a `ghost` service from this repo with root
   directory `ghost/` (Dockerfile builder) and a volume at `/var/lib/ghost/content`.
3. Set the ghost variables above with `url=https://acuity.institute/blog/`.
4. Open `https://acuity.institute/blog/ghost/` only after step 5, or complete the owner setup immediately after
   the first deploy so nobody else can claim it.
5. On `acuity-landing` set `GHOST_INTERNAL_URL=http://ghost.railway.internal:2368`; after setup create the
   "Acuity homepage feed" integration and set `GHOST_CONTENT_API_KEY`. Do **not** set `SITE_NOINDEX`.
6. In Ghost Admin activate the `acuity` theme (it is pre-installed), and apply the settings listed above
   (title, description, Europe/London timezone, members signup "Nobody", portal off, comments off).
7. Optionally move content from staging with Ghost Admin → Settings → Migration → Export/Import (JSON) and copy
   images from the staging volume.
8. Submit `https://acuity.institute/blog/sitemap.xml` in Search Console and Bing Webmaster Tools, and run
   `node scripts/indexnow-submit.mjs`.

An optional separate admin hostname (e.g. `cms.acuity.institute`) can be added later with Ghost's
`admin__url` variable and a Railway domain on the ghost service.

## Backups
- MySQL: enable Railway's scheduled backups on the MySQL service (daily is plenty), or run
  `mysqldump` through `railway connect MySQL`.
- Images and themes: back up the `ghost-volume` (Railway volume backups) on the same schedule.
- Content: Ghost Admin → Settings → Migration → Export content (JSON) before upgrades.

## Upgrades
The image tracks `ghost:6-alpine`, so each deploy picks up the latest Ghost 6 release and runs database
migrations on boot. Export content and take a MySQL backup first. For a major version change, update the
`FROM` line, run `npm run ghost:theme:check`, and deploy to staging before production.

## Cost and resources
Measured on staging when idle: Ghost about 215 MB RAM, MySQL about 470 MB, near-zero CPU, with a small volume
for images. On Railway's usage pricing that is roughly a few dollars a month per environment for RAM, plus volume
storage. MySQL's memory can be reduced (e.g. `performance_schema=OFF`, a smaller InnoDB buffer pool) if needed.
The proxy and the cached homepage endpoint add negligible load to `acuity-landing`.
