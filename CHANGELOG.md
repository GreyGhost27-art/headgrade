# Changelog

## 2.3.0

Four new checks. They are information only, so scores don't change.

- **Hidden instructions to AI:** reports hidden text that reads like an instruction to an AI tool, such as "ignore previous instructions", with the element and line number. It finds common English phrases only.
- **Draft AI training signal:** shows whether robots.txt has the `__usage_ai-training` group from an early IETF draft, and what it asks for

### New options

- `--soft-404` requests one random address on the site to see if missing pages return 404
- `--check-firewall` requests the page using AI crawlers' names to see if a firewall may block them. It sends up to 26 extra requests, so use it on sites you own or manage.

### Thank you

- @Bredrick-Ju for all four checks

## 2.2.0

### Scores can change

Pages whose viewport tag sets `maximum-scale` below 2 now get a warning, because it can stop people zooming in. Their score can drop by up to 5 points. If you use `--min-score`, check your pages before you upgrade.

### New

- **`--problems`:** shows only warnings and failures in text and Markdown reports. The score still uses every check.
- **Apple touch icons:** lists the icons a page links to for Home Screen shortcuts, or says there are none. Information only.
- **Meta refresh redirects:** shows where a page redirects to, without following it. Information only.
- **Clearer connection errors:** explains when a site doesn't exist or refuses the connection.

### Thank you

- @IrisBud for the zoom, Apple touch icon and meta refresh checks
- @ShahadatTest for `--problems` and clearer connection errors

## 2.1.0

Four new checks. They are information only, so scores don't change.

- **AI user requests:** shows whether robots.txt allows ChatGPT-User, Claude-User and Perplexity-User, which visit a page when a user asks
- **Snippet limits:** reports `nosnippet` and `max-snippet`, which limit the text search results can show
- **Article dates:** reports missing, invalid or future dates in JSON-LD articles, and changes dated before publication
- **Possible app shell:** reports a page that looks almost empty until JavaScript runs

### Thank you

- @aaqilmohamedkt for AI user requests and snippet limits
- @ShahadatTest for article dates and possible app shells

## 2.0.1

- Grey Labs is now named as the copyright owner.
- A commercial license costs US$10 a month per business. See [COMMERCIAL.md](COMMERCIAL.md).
- The Apache License 2.0 text moved to `licenses/`. It covers contributions from other people.

## 2.0.0

### License change

Headgrade is now free for noncommercial use only. Commercial use needs a paid license, which includes using it inside a business, for client work, or in a paid product or service. See [COMMERCIAL.md](COMMERCIAL.md).

Version 1.0.0 stays available under Apache 2.0. The GitHub Action's `v1` tag stays on 1.0.0, so nothing changes for you until you move to `v2`.

### Scores can change

There are four new checks and one stricter one, so a page's score can move by a few points. If you use `--min-score`, check your pages before you upgrade.

| Check | Points |
|---|---|
| Favicon | 5 |
| Character set | 5 |
| Preview image alt text, skipped if there is no preview image | 5 |
| Alternate language links, skipped if there are none | 5 |

The `og:url` check now also warns when `og:url` and the canonical URL are different addresses.

### New options

- `--batch` checks many pages from standard input without using the network
- `--markdown` prints a report for a pull request comment or an issue
- `--timeout N` stops each request after N seconds, up to 3600

### Thank you

- @moaedsamer for the favicon and preview image alt text checks
- @aaqilmohamedkt for `--markdown`, the character set and `og:url` checks, and X image alt text
- @shiwng for the alternate language links check
- @techkayacodes for `--timeout`

## 1.0.0

The first release: a score out of 100, a link preview card, checks for basics, social tags, structured data and crawler access, `--json`, `--min-score` and a GitHub Action.
