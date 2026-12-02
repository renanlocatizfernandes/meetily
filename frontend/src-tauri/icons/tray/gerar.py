#!/usr/bin/env python3
"""Gera o ícone monocromático da bandeja (menu bar do macOS).

Imagem template: preto puro (#000) com transparência. O macOS usa só o canal
alfa e pinta o glifo na cor do menu bar (inverte no modo escuro).

Tamanho lógico 18x18 pt:
  - tray-template.png     18x18 px (@1x)
  - tray-template@2x.png  36x36 px (@2x)

Glifo: microfone (cápsula, suporte em U, haste e base), sem texto.
Desenhado em alta resolução e reduzido com LANCZOS para ter antisserrilhado.

Uso (requer Pillow):
    python3 frontend/src-tauri/icons/tray/gerar.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
PT = 18          # tamanho lógico em pontos
SUPER = 32       # fator de superamostragem por ponto


def desenhar(px: int) -> Image.Image:
    escala = SUPER * px / PT
    lado = round(PT * escala)

    def p(v: float) -> int:
        return round(v * escala)

    # Desenha a máscara (canal alfa) em tons de cinza.
    mascara = Image.new("L", (lado, lado), 0)
    d = ImageDraw.Draw(mascara)

    traco = 1.6  # espessura das linhas em pt

    # Cápsula do microfone: 5.6 pt de largura, de y=1.2 a y=10.6.
    d.rounded_rectangle(
        (p(6.2), p(1.2), p(11.8), p(10.6)),
        radius=p(2.8),
        fill=255,
    )

    # Suporte em U: meia circunferência inferior, centro (9, 8.2), raio 5.3.
    cx, cy, r = 9.0, 8.2, 5.3
    d.arc(
        (p(cx - r), p(cy - r), p(cx + r), p(cy + r)),
        start=0,
        end=180,
        fill=255,
        width=p(traco),
    )
    # Pontas arredondadas do U.
    for x in (cx - r + traco / 2, cx + r - traco / 2):
        d.ellipse(
            (p(x - traco / 2), p(cy - traco / 2), p(x + traco / 2), p(cy + traco / 2)),
            fill=255,
        )

    # Haste: do fundo do U até a base.
    d.rectangle(
        (p(cx - traco / 2), p(cy + r - traco / 2), p(cx + traco / 2), p(16.2)),
        fill=255,
    )

    # Base horizontal com pontas arredondadas.
    d.rounded_rectangle(
        (p(5.6), p(16.2 - traco / 2), p(12.4), p(16.2 + traco / 2)),
        radius=p(traco / 2),
        fill=255,
    )

    alfa = mascara.resize((px, px), Image.LANCZOS)
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    img.putalpha(alfa)
    return img


def main() -> None:
    for px, nome in ((18, "tray-template.png"), (36, "tray-template@2x.png")):
        destino = AQUI / nome
        desenhar(px).save(destino, optimize=True)
        print(f"gerado {destino.relative_to(AQUI.parents[2])} ({px}x{px})")


if __name__ == "__main__":
    main()
