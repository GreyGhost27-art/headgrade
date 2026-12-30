# Headgrade

Grade any page's meta tags, link previews, structured data and AI crawler access from the command line.

```bash
npx headgrade https://example.com
```

<img src="https://raw.githubusercontent.com/GreyGhost27-art/headgrade/main/docs/demo.png" width="660" alt="Headgrade grading nodejs.org at 96 out of 100, with a link preview card and a list of checks and fixes">

- **See the link preview** before you share a page, drawn in your terminal
- **Get a fix for each problem**, with a score whose points are all documented
- **Tell AI search from AI training:** see which crawlers of each kind robots.txt allows
- **Stop bad pages in CI** with a minimum score

Free for noncommercial use. [Commercial use](COMMERCIAL.md) needs a paid license.

You need Node 20.19 or newer. Nothing is sent anywhere except requests to the page you check, its preview image, and its site's robots.txt and llms.txt. `--soft-404` adds one request to a random address on the site. `--check-firewall` requests the page several more times.

## Usage

```bash
headgrade https://example.com
headgrade dist/index.html
headgrade --json https://example.com
headgrade --min-score 80 https://example.com
```

| Option | Effect |
|---|---|
| `--json` | Print the result as JSON |
| `--markdown` | Print the result as Markdown, for a pull request comment or an issue |
| `--problems` | Show only warnings and failures in text or Markdown. The score still uses all findings. |
| `--min-score N` | Exit with code 1 if the score is below N |
| `--timeout N` | Stop each request after N seconds (default 15, up to 3600) |
| `--soft-404` | Request one random address on the site to [see if missing pages return 404](#soft-404s). Needs a URL. |
| `--check-firewall` | Request the page using AI crawlers' names, to [see if a firewall may block them](#firewall-check). Needs a URL. |
| `--batch` | Check pages from standard input, [without using the network](#batch-mode) |

Exit code 2 means the page could not be loaded or the command was wrong.

## Batch mode

Use this to run Headgrade inside another program that has already loaded the pages:

```bash
headgrade --batch < pages.jsonl
```

Send one JSON object per line. `robotsHeader` is the page's `X-Robots-Tag` header, and is optional:

```json
{"url": "https://example.com/", "html": "<!doctype html>...", "robotsHeader": "noindex"}
```

You get one JSON result per line, in the same order. `line` is the input line number, and blank lines are skipped:

```json
{"line": 1, "url": "https://example.com/", "score": 85, "findings": [...]}
{"line": 2, "error": "not valid JSON"}
```

Batch mode makes no network requests and does not open the files or addresses you name. Crawler checks are left out, and the preview image is not loaded.

| Limit | Value | What happens |
|---|---|---|
| Time per page | 5 seconds | Error for that page |
| Input line | 10 MB | Error for that page |
| Memory for the checks | 256 MB | Error for that page |
| Pages | 1,000 | The run stops with exit code 2 |

Set your own time limit for the whole run too. Messages can quote the page, up to 300 characters, so treat them as untrusted text.

## GitHub Action

Grade a page in CI and fail the job when the score is too low:

```yaml
- uses: actions/checkout@v7
- uses: GreyGhost27-art/headgrade@v2
  with:
    target: dist/index.html
    min-score: 80
```

`target` can also be a URL. The report appears in the job summary, and the `score` output holds the number. The runner needs Node 20.19 or newer, which GitHub's hosted runners include.

## Score

A pass earns all of a check's points, a warning earns half and a failure earns none. The score is the share of possible points earned, out of 100.

| Check | Points |
|---|---|
| Page can be indexed | 30 |
| Title | 20 |
| Preview image (`og:image`) | 20 |
| robots.txt allows Googlebot | 20 |
| Description | 15 |
| Canonical URL | 10 |
| Mobile viewport | 10 |
| H1 heading | 10 |
| JSON-LD is valid JSON | 10 |
| Social title (`og:title`) | 10 |
| Social description (`og:description`) | 10 |
| Page language | 5 |
| Character set | 5 |
| [Alternate language links](https://developers.google.com/search/docs/specialty/international/localized-versions) have valid language tags (or `x-default`) and absolute HTTP or HTTPS URLs; skipped if no `hreflang` alternates | 5 |
| Favicon | 5 |
| JSON-LD has a schema.org context and type | 5 |
| Social URL (`og:url`) | 5 |
| Preview image alt text (`og:image:alt`) | 5 |
| X card type (`twitter:card`) | 5 |

The length ranges for titles and descriptions are rules of thumb, not search engine limits.

For JSON-LD articles, Headgrade reports missing publication dates, invalid or future dates, and modification dates earlier than publication. This does not affect the score. Future checks use the stated calendar date when no time zone is given. [Google's publication date guidelines](https://developers.google.com/search/docs/appearance/publication-dates)

The link preview is an approximation. Each app draws its own. For a local file, the preview image is not loaded.

Headgrade reads the HTML the server sends. It does not run JavaScript, so tags added in the browser are not seen.

Headgrade lists [Apple touch icons](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) used for Home Screen shortcuts. Devices may also find `/apple-touch-icon.png` without a link. This check does not affect the score.

Headgrade shows the destination of [meta refresh redirects](https://developers.google.com/search/docs/crawling-indexing/301-redirects) without following them. The score applies to the original page.

Headgrade reports a possible app shell when it finds a JavaScript script, an empty app container such as `#app` or `#root`, and at most ten readable words. This check does not affect the score. [Google's JavaScript SEO guide](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)

Headgrade reports [hidden text](https://developers.google.com/search/docs/essentials/spam-policies#hidden-text-and-links) that reads like an instruction to an AI tool, such as "ignore previous instructions", with the element and line number. It may come from a hacked site, a plugin or a comment. This check does not affect the score, and `--problems` does not show it. It looks for common English phrases in text hidden by the `hidden` attribute or an inline style, such as `display:none`. It does not read stylesheets, and it skips common screen reader classes, such as `sr-only`.

## Soft 404s

Some sites answer "OK" for pages that do not exist. Search engines call these [soft 404s](https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors#soft-404-errors). With `--soft-404`, Headgrade requests one random address on the site, follows any redirects, and looks at the final answer:

| Final answer | Result |
|---|---|
| 404 or 410 | Missing pages are handled correctly |
| Success, including after a redirect to the home page | Possible soft 404 |
| Any other error, such as 403, 429 or 5xx, or no answer | Inconclusive |

This check does not affect the score, and `--problems` does not show it.

## AI crawlers

Headgrade reports which AI crawlers robots.txt allows. This never affects the score, because blocking them is a choice.

| Purpose | Crawlers | Documentation |
|---|---|---|
| AI search | OAI-SearchBot, Claude-SearchBot, PerplexityBot | [OpenAI](https://developers.openai.com/api/docs/bots), [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), [Perplexity](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) |
| AI training | GPTBot, ClaudeBot, Google-Extended | [OpenAI](https://developers.openai.com/api/docs/bots), [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), [Google](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers) |
| AI user requests | ChatGPT-User, Claude-User, Perplexity-User | [OpenAI](https://developers.openai.com/api/docs/bots), [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), [Perplexity](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) |

Google-Extended also covers some uses of your content in Gemini answers. It does not affect Google Search.

Headgrade also shows whether robots.txt has the draft AI training signal, a `User-agent: __usage_ai-training` group, and whether it allows or opposes AI training on the page. A `User-agent: *` group does not count. The signal states a preference and does not block crawlers. It is an early [IETF draft](https://datatracker.ietf.org/doc/draft-kelley-aipref-training-preference-signal/) and may change. Google [aims to support a shared control in 2027](https://developers.google.com/search/blog/2026/10/ai-training-control).

By default, only robots.txt is read. A firewall or CDN can still block a crawler that robots.txt allows. Crawler checks are skipped for local files.

### Firewall check

With `--check-firewall`, Headgrade requests the page again using the name of each crawler in the table that robots.txt allows, and compares the answers with a normal request. Google-Extended is left out because it has no user agent of its own.

Use it on sites you own or manage. It sends up to 26 extra requests, one at a time with a short pause, and they can appear in the site's logs as AI crawlers.

| Answer to a crawler's name | Result |
|---|---|
| The normal page | No block seen |
| HTTP 401 or 403, each time it is repeated | May be blocked |
| A much shorter page with another title, each time it is repeated | May get a challenge page |
| Another error, or no answer | Inconclusive |

If the answers change when repeated, or the site answers HTTP 429, the whole check is inconclusive.

The result is never certain. Headgrade copies only a crawler's name, and some firewalls also check its IP address. The real crawler may get in when this test is refused, or be blocked when this test is not. This check does not affect the score, and `--problems` does not show it. User agents: [OpenAI](https://developers.openai.com/api/docs/bots), [Perplexity](https://docs.perplexity.ai/docs/resources/perplexity-crawlers). Anthropic publishes [its crawlers' names](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler) but not the full text, so Headgrade uses a simple one.

## Development

```bash
npm ci
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License and credit

Made by [Grey Labs](https://greylabs.space) R&D.

**Free for noncommercial use. Commercial use needs a paid license.** That includes using Headgrade inside a business, for client work, or in a paid product or service. See [Commercial use](COMMERCIAL.md).

Headgrade uses the [PolyForm Noncommercial License 1.0.0](LICENSE). If you share copies, include the license and the notices in [NOTICE](NOTICE).
