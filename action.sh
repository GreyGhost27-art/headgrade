#!/usr/bin/env bash
# Runs Headgrade for action.yml, then sets the output and the job summary.
set -uo pipefail

report="$(node "$(dirname "$0")/build/src/cli.js" --min-score "$MIN_SCORE" -- "$TARGET")"
status=$?

if [ -n "$report" ]; then
  printf '%s\n' "$report"
  # The score is on a line of its own, above any text from the page.
  score="$(printf '%s\n' "$report" | grep -m 1 -xE '[0-9]+/100')"
  echo "score=${score%/100}" >> "$GITHUB_OUTPUT"
  # Page text never starts a line, so it cannot close the code block.
  printf '```text\n%s\n```\n' "$report" >> "$GITHUB_STEP_SUMMARY"
fi

exit "$status"
