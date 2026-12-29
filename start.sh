#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
export TZ=Asia/Shanghai
case "${1:-}" in
    '') exec /usr/bin/python3 -B ubuntu/assistant.py ;;
    --install-menu|--remove-menu|--remove-timers|--check)
        exec /usr/bin/python3 -B ubuntu/backend.py "$1" ;;
    *) echo "用法：./start.sh [--install-menu|--remove-menu|--remove-timers|--check]" >&2; exit 2 ;;
esac
