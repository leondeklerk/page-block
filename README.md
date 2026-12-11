# Page Block

A Firefox extension that limits how often you can visit websites. For each
site you set how many visits are allowed within a number of hours, days or
weeks, starting at the first visit. Once the limit is reached, further visits
close the tab automatically until the interval has passed.

A visit is counted when a site is opened in a new tab or reached from another
site. Navigation within the site and restored tabs, after a browser restart
or when reopening a closed tab or window, don't count.

The settings (gear icon in the popup) can also, all off by default:

-   count page refreshes as visits
-   not count tabs opened from a link on the same site
-   show a page when the limit is reached, instead of closing the tab
-   show the visits used in the popup

## Development

Requires Node.js 24 and Firefox.

```sh
npm install
npm run build:watch
```

In a second terminal, start Firefox with the extension loaded. It reloads
whenever `dist` changes.

```sh
npx web-ext run -s dist
```

Alternatively, load `dist/manifest.json` as a temporary add-on from
`about:debugging#/runtime/this-firefox`. The Vite dev server (`npm run dev`)
can't be used, as the pages depend on the WebExtension APIs.

| Command                 | Description                                |
| ----------------------- | ------------------------------------------ |
| `npm run test:unit`     | Run the tests in watch mode                |
| `npm run test:coverage` | Run the tests once, requires 100% coverage |
| `npm run lint`          | Lint, use `npm run lint:fix` to fix issues |
| `npm run type-check`    | Type-check the app and the tests           |

## Release

1. Update `version` in `package.json` and `public/manifest.json`.
2. Run `npm run build`, which lints, type-checks and tests before building to
   `dist`.
3. Package the extension with `cd dist && npx web-ext build`.
4. Upload the zip from `dist/web-ext-artifacts` to addons.mozilla.org.
