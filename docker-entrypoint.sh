#!/bin/sh

if [ -f "yarn.lock" ]; then
  exec yarn "$@"
elif [ -f "pnpm-lock.yaml" ]; then
  exec pnpm "$@"
else
  # npm runs a script only through "run", and passes it options only after "--".
  case "${1:-}" in
    "" | -* | run | ci | install | exec) exec npm "$@" ;;
    *) script="$1"; shift; exec npm run "$script" -- "$@" ;;
  esac
fi
