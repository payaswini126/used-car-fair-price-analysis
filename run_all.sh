#!/usr/bin/env bash
# Rebuild everything: download -> clean -> SQL -> analysis/model/charts/site JSON -> SQL again (fair-price queries).
set -euo pipefail
cd "$(dirname "$0")"
PY=${PYTHON:-python3}
$PY scripts/00_download.py
$PY scripts/01_clean.py
$PY scripts/02_run_sql.py > /dev/null
$PY scripts/03_analysis.py
$PY scripts/02_run_sql.py
