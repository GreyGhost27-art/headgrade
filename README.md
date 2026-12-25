# Headgrade

Grade any page's meta tags, link previews, structured data and AI crawler access from the command line.

> **In development.** The page checks are not built yet, and the package is not on npm.

## Planned checks

- **Basics:** title, description, canonical, language, viewport, H1 and accidental noindex
- **Social:** Open Graph and X card tags, with a link preview in the terminal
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
