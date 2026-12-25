# Headgrade

Grade any page's meta tags, link previews, structured data and AI crawler access from the command line.

> **In development.** Only the basic and social checks work so far, and the package is not on npm.

## Try it

```bash
npm ci
npm run build
node build/src/cli.js https://example.com
```

It also accepts a local HTML file, such as `dist/index.html`.

## Score

A pass earns all of a check's points, a warning earns half and a failure earns none. The score is the share of possible points earned, out of 100.

| Check | Points |
|---|---|
| Page can be indexed | 30 |
| Title | 20 |
| Preview image (`og:image`) | 20 |
| Description | 15 |
| Canonical URL | 10 |
| Mobile viewport | 10 |
| H1 heading | 10 |
| Social title (`og:title`) | 10 |
| Social description (`og:description`) | 10 |
| Page language | 5 |
| Social URL (`og:url`) | 5 |
| X card type (`twitter:card`) | 5 |

The length ranges for titles and descriptions are rules of thumb, not search engine limits.

The link preview is an approximation. Each app draws its own. For a local file, the preview image is not loaded.

Headgrade reads the HTML the server sends. It does not run JavaScript, so tags added in the browser are not seen.

## Planned

- **Structured data:** JSON-LD that parses and names its type
- **AI access:** which AI search and training crawlers robots.txt allows

## Development

```bash
npm ci
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License and credit

[Apache 2.0](LICENSE). Commercial use is allowed. If you redistribute Headgrade or a modified version, keep the license, the copyright notices and the credit in [NOTICE](NOTICE).

If you use it inside a product or service without redistributing it, a visible link back is appreciated but not required.
