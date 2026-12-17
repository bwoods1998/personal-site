#!/usr/bin/env bash
# Run inside a dedicated tmux window. Stop cleanly on success or explicit shutdown.
set -eu
umask 077
cd "$(dirname "$0")/.."
python="$(realpath -s ../nfl-kalshi/.venv/bin/python)"
case "$1" in
  publisher) set -- scripts/scoreboard.py --loop ;;
  review) set -- scripts/family.py ;;
  *) exit 2 ;;
esac
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
delay=5
while true; do
  started=$SECONDS
  if nice -n 15 ionice -c3 taskset -c 4-7,12-15 "$python" -B "$@"; then exit 0; else rc=$?; fi
  if ((SECONDS-started>300)); then delay=5; fi
  printf '%s exit %s. Restart in %ss\n' "$(date -u +%FT%TZ)" "$rc" "$delay"
  sleep "$delay"
  if ((delay<120)); then delay=$((delay*2)); fi
done
