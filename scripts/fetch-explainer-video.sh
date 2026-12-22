#!/usr/bin/env bash
# Installs the explainer-video engine (doorlessai, MIT) at the pinned commit for the "Explainer styles" template.
# Usage: bash scripts/fetch-explainer-video.sh [target]   (default: storage/app/explainer-video, or EXPLAINER_ROOT)
set -euo pipefail
cd "$(dirname "$0")/.."
COMMIT=$(node -e 'console.log(require("./contracts/film/styles.v1.json").commit)')
TARGET=${1:-${EXPLAINER_ROOT:-storage/app/explainer-video}}
if [ ! -d "$TARGET/.git" ]; then
    git clone --filter=blob:none --no-checkout https://github.com/doorlessai/explainer-video.git "$TARGET"
    # The 200 MB gallery in docs/ is not needed to draw.
    git -C "$TARGET" sparse-checkout set --no-cone '/*' '!/docs/'
fi
git -C "$TARGET" fetch --depth 1 origin "$COMMIT"
git -C "$TARGET" checkout --quiet --detach "$COMMIT"
# Only three and the runtime are used; install scripts never run.
npm --prefix "$TARGET" ci --ignore-scripts --no-audit --no-fund
chmod -R go-w "$TARGET"
echo "explainer-video $COMMIT is ready in $TARGET"
