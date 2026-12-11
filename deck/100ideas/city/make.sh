#!/usr/bin/env bash
# Слайды (slides/*.html) -> out/meldy-100ideas.pptx компилятором колоды deck/cf11, потом его же проверки.
#
#   ./make.sh            собрать и проверить
#   ./make.sh preview    то же и видео out/preview/motion/deck.mp4: как PowerPoint проиграет анимации и переходы
#
# Нужны: deck/cf11/tools/.venv (см. deck/cf11/tools/README.md), LibreOffice, шрифт Onest в системе.
# VALIDATE — путь к validate.py проверки схемы PPTX, без него этот шаг render.sh пропускает.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(cd "$HERE/../../cf11/tools" && pwd)"
export PYTHON="${PYTHON:-$T/.venv/bin/python}"
# Файл показывают с компьютера, а не отправляют: предел размера как у сценической колоды cf11, а не 9,5 МБ.
export DECK_BUDGET_MB="${DECK_BUDGET_MB:-80}"
OUT="$HERE/out"; PPTX="$OUT/meldy-100ideas.pptx"
fail=0
node "$T/extract.mjs" --slides "$HERE/slides" --out "$OUT/build" --fill "$HERE/private/none.json" || exit 1
"$PYTHON" "$T/build.py" --build "$OUT/build" --out "$PPTX" || exit 1
"$PYTHON" "$T/clean.py" pptx "$PPTX" || fail=1
"$PYTHON" "$T/check_pptx.py" "$PPTX" "$OUT/build/slides.json" || fail=1
"$T/render.sh" "$PPTX" "$OUT/render" "$OUT/build/slides.json" || fail=1
"$PYTHON" "$T/compare.py" "$OUT/build" "$OUT/render" || fail=1
"$PYTHON" "$T/lo_roundtrip.py" "$PPTX" "$OUT/build/slides.json" || fail=1
if [ "${1:-}" = preview ]; then
  echo '{}' > "$OUT/clicks.json"
  rm -rf "$OUT/preview"
  "$PYTHON" "$T/preview/scene.py" --pptx "$PPTX" --out "$OUT/preview/motion" --clicks "$OUT/clicks.json" --size 1280x720 || fail=1
  node "$T/preview/render.mjs" --motion "$OUT/preview/motion" || fail=1
fi
[ $fail = 0 ] && echo "OK: $PPTX" || echo "ЕСТЬ ОШИБКИ, см. выше"
exit $fail
