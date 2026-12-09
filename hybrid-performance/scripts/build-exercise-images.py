#!/usr/bin/env python3
"""Gera as ilustrações da biblioteca de exercícios (public/exercises/*.webp).

Fonte: projeto Everkinetic — https://github.com/everkinetic/data
Licença das ilustrações: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).
As imagens geradas são adaptações (recorte, fundo branco, redimensionamento, WebP) e
continuam sob CC BY-SA 4.0 — ver public/exercises/LICENSE.md.

Não é executado no build do app: as imagens já ficam versionadas no repositório.
Só é preciso rodar de novo para incluir/atualizar ilustrações.

Uso (requer Python 3 + Pillow com suporte a WebP):
  git clone https://github.com/everkinetic/data /tmp/everkinetic
  git -C /tmp/everkinetic checkout 446bb9a3d0c3beb6b84f7c9d77dfc8af707a2ab6   # versão usada
  python3 scripts/build-exercise-images.py /tmp/everkinetic

Saída para cada exercício <id> listado em src/db/catalog/exercise-library.ts (exceto "x-..."):
  <id>-t.webp  miniatura quadrada 144×144 (exibida a 72×72 pt, nítida em telas Retina)
  <id>-1.webp  primeira posição do movimento (até 440 px)
  <id>-2.webp  segunda posição do movimento
"""
import json
import os
import re
import sys

from PIL import Image, ImageChops, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'exercises')
LIB = os.path.join(ROOT, 'src', 'db', 'catalog', 'exercise-library.ts')


def sources(repo: str):
    """Par de imagens de cada exercício: src/images-web ou, na falta, dist/png."""
    master = main = repo
    meta = json.load(open(os.path.join(master, 'dist', 'exercises.json')))
    web_dir = os.path.join(main, 'src', 'images-web')
    web = set(os.listdir(web_dir))
    res = {}
    for e in meta:
        n = e['name']
        for c in (n, n.replace('biceps', 'bicep')):
            if f'{c}-1.png' in web and f'{c}-2.png' in web:
                res[n] = [os.path.join(web_dir, f'{c}-1.png'), os.path.join(web_dir, f'{c}-2.png')]
                break
        else:
            png = [os.path.join(master, 'dist', p) for p in e.get('png', [])]
            if len(png) == 2 and all(os.path.exists(p) for p in png):
                res[n] = png
    return res


def load(path: str) -> Image.Image:
    im = Image.open(path)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    im = im.convert('L')
    box = ImageChops.invert(im).point(lambda v: 255 if v > 24 else 0).getbbox()
    return im.crop(box) if box else im


def square(im: Image.Image, size: int, pad: float) -> Image.Image:
    s = int(max(im.width, im.height) * (1 + 2 * pad))
    c = Image.new('L', (s, s), 255)
    c.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
    return c.resize((size, size), Image.LANCZOS)


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    src = sources(sys.argv[1])
    ids = [i for i in re.findall(r"^  \['([^']+)'", open(LIB).read(), re.M) if not i.startswith('x-')]
    os.makedirs(OUT, exist_ok=True)
    missing = [i for i in ids if i not in src]
    if missing:
        sys.exit(f'Sem imagem na fonte: {missing}')
    total = 0
    for i in ids:
        frames = [load(p) for p in src[i]]
        for k, im in enumerate(frames):
            f = os.path.join(OUT, f'{i}-{k + 1}.webp')
            j = im.copy()
            j.thumbnail((440, 440), Image.LANCZOS)
            ImageOps.expand(j, border=16, fill=255).save(f, 'WEBP', quality=55, method=6)
            total += os.path.getsize(f)
        t = os.path.join(OUT, f'{i}-t.webp')
        square(frames[0], 144, 0.06).save(t, 'WEBP', quality=62, method=6)
        total += os.path.getsize(t)
    print(f'{len(ids)} exercícios, {total / 1e6:.2f} MB em {OUT}')


if __name__ == '__main__':
    main()
