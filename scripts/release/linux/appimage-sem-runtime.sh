#!/bin/bash
# Fica no lugar do linuxdeploy-plugin-appimage.AppImage que o Tauri baixaria.
# O plugin oficial só chama o appimagetool e não tem versão fixa: o arquivo muda
# na origem sem aviso. Aqui o appimagetool 1.9.1, fixado por hash na imagem, é
# chamado direto, com o mesmo contrato de plugin de saída do linuxdeploy.
set -euo pipefail
pasta=""
while [ $# -gt 0 ]; do
  case "$1" in
    --plugin-type) echo output; exit 0 ;;
    --plugin-api-version) echo 0; exit 0 ;;
    --appdir) pasta="${2:?falta a pasta depois de --appdir}"; shift ;;
    --appdir=*) pasta="${1#--appdir=}" ;;
    --appimage-extract-and-run) ;;
    *) echo "appimage-sem-runtime: opção desconhecida: $1" >&2; exit 2 ;;
  esac
  shift
done
[ -d "$pasta" ] || { echo "appimage-sem-runtime: pasta inexistente: $pasta" >&2; exit 2; }
saida="${LDAI_OUTPUT:-${OUTPUT:?falta OUTPUT com o nome do AppImage}}"
ARCH=x86_64 exec /opt/appimage/appimagetool/AppRun --no-appstream \
  --runtime-file /opt/appimage/runtime-x86_64 "$pasta" "$saida"
