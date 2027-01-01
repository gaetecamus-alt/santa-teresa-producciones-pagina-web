"""Regenerar tras editar titulares o css/styles.css. Requiere fonttools y brotli."""
from base64 import b64encode
from html import unescape
from io import BytesIO
from pathlib import Path
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[1]


def face(text, italic, weight):
    suffix = '-italic' if italic else ''
    font = TTFont(root / f'fonts/cormorant-garamond{suffix}.woff2', recalcTimestamp=False)
    instantiateVariableFont(font, {'wght': weight}, inplace=True)
    if not set(map(ord, text)).issubset(font.getBestCmap()):
        raise ValueError('Faltan glifos en la tipografía original: ' + text)
    glyphs = subset.Subsetter()
    glyphs.populate(text=text)
    glyphs.subset(font)
    out = BytesIO()
    font.save(out)
    style = 'italic' if italic else 'normal'
    data = b64encode(out.getvalue()).decode()
    return (f'@font-face{{font-family:STHero;font-style:{style};font-weight:{weight};'
            f'font-display:block;src:url(data:font/woff2;base64,{data}) format("woff2")}}')


def render(page, html):
    home = page.name == 'index.html'
    pattern = r'<p class="hero-title">(.*?)</p>' if home else r'<h1[^>]*>(.*?)</h1>'
    title = re.search(pattern, html, re.S).group(1)
    styles = ['/* Generado por scripts/hero-fonts.py */']
    for italic in (False, True):
        part = (' '.join(re.findall('<em>(.*?)</em>', title, re.S)) if italic
                else re.sub('<em>.*?</em>', ' ', title, flags=re.S))
        text = ' '.join(unescape(re.sub('<[^>]+>', ' ', part)).split())
        if text:
            styles.append(face(text, italic, 300 if home else 400))
    selector = '.hero-title' if home else '#contenido h1'
    styles.append(selector + ' { font-family: STHero, "Cormorant Garamond", serif; }')
    block = '<style id="hero-fonts">\n' + '\n'.join(styles) + '\n</style>'
    if 'id="hero-fonts"' not in html:
        html = html.replace('</head>', block + '\n</head>')
    else:
        html = re.sub(r'<style id="hero-fonts">.*?</style>', lambda _: block, html, flags=re.S)
    if home:
        # El primer dibujo no debe esperar otra ida y vuelta. La hoja fuente sigue
        # siendo la misma para todas las páginas, incluidas las reglas adaptativas.
        css = (root / 'css/styles.css').read_text()
        css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
        # En la portada el titular ya está integrado. Evitar cambios tardíos en la bajada.
        css = css.replace('font-display: swap', 'font-display: optional')
        css = ' '.join(css.split())
        html = re.sub(r'<style id="home-css">.*?</style>',
                      lambda _: '<style id="home-css">' + css + '</style>', html, flags=re.S)
    return html


for page in sorted(root.glob('*.html')):
    previous = page.read_text()
    result = render(page, previous)
    if result != previous:
        if '--check' in sys.argv:
            sys.exit(f'Regenerar {page.name} con scripts/hero-fonts.py')
        page.write_text(result)
