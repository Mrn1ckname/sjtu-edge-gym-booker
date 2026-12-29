#!/bin/bash
# Package from an allowlist. Never copy live login data or user configuration.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="${1:-$root/dist}"
mkdir -p "$dest"
dest="$(realpath "$dest")"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
cache="${2:-$tmp}"
name=SJTU-Gym-Ubuntu-x64
version=v24.22.3
src="$root/outputs/edge-gym-booker"
app="$tmp/$name"
core="$app/outputs/edge-gym-booker"
mkdir -p "$core/node_modules/playwright-core" "$app/ubuntu/runtime"
cp "$root/start.sh" "$root/LICENSE" "$root/ubuntu/README.md" "$app/"
cp "$root"/ubuntu/{assistant.py,backend.py,icon.svg} "$app/ubuntu/"
cp "$src"/{booker,desktop,weekly,statistics,diagnostics,grid-sync,order-recovery,log-retention}.mjs "$core/"
cp "$src"/{config.example.json,package.json,package-lock.json} "$core/"
# Keep the portable example in rehearsal mode even for a manual copy.
sed -i 's/"dryRun": false/"dryRun": true/' "$core/config.example.json"
if [[ ! -f "$cache/node.tar.xz" ]]; then
  curl -fLSs --retry 3 "https://nodejs.org/dist/$version/node-$version-linux-x64.tar.xz" -o "$cache/node.tar.xz"
fi
echo "4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb  $cache/node.tar.xz" | sha256sum -c -
tar -xJf "$cache/node.tar.xz" --strip-components=1 -C "$app/ubuntu/runtime" "node-$version-linux-x64/bin/node" "node-$version-linux-x64/LICENSE"
python3 - "$core/package-lock.json" "$cache/core.tgz" <<'PY'
import base64, hashlib, json, pathlib, subprocess, sys
info = json.loads(pathlib.Path(sys.argv[1]).read_text())['packages']['node_modules/playwright-core']
target = pathlib.Path(sys.argv[2])
if not target.exists():
    subprocess.run(['curl','-fsSL','--retry','3',info['resolved'],'-o',str(target)], check=True)
actual = 'sha512-' + base64.b64encode(hashlib.sha512(target.read_bytes()).digest()).decode()
if actual != info['integrity']:
    sys.exit('playwright-core 校验失败')
PY
tar -xzf "$cache/core.tgz" --strip-components=1 -C "$core/node_modules/playwright-core"
"$app/ubuntu/runtime/bin/node" "$core/booker.mjs" --self-test
"$app/ubuntu/runtime/bin/node" "$core/desktop.mjs" load >/dev/null
tar -C "$tmp" -czf "$dest/$name.tar.gz" "$name"
echo "$dest/$name.tar.gz"
