#!/usr/bin/env python3
"""Regenera css/fa/ con solo los íconos de Font Awesome Free 6.5.1 que usa la suite.

Uso: pip install fonttools brotli && python3 scripts/fa_subconjunto.py
Busca nombres fa-* en *.html, js/ y css/, baja el CSS y las fuentes oficiales
(CSS MIT, fuentes SIL OFL 1.1, íconos CC BY 4.0) y deja css/fa/fa.css + 3 woff2.
"""
import glob, re, subprocess, sys, tempfile, urllib.request, os

BASE = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1'
VERSION = os.environ.get('FA_VERSION', '2026-12-22a')  # súbela al cambiar íconos
FUENTES = ['fa-solid-900', 'fa-regular-400', 'fa-brands-400']

def bajar(url, destino):
    with urllib.request.urlopen(url) as r, open(destino, 'wb') as f:
        f.write(r.read())

def main():
    tmp = tempfile.mkdtemp()
    bajar(f'{BASE}/css/all.min.css', os.path.join(tmp, 'all.css'))
    css = open(os.path.join(tmp, 'all.css'), encoding='utf-8').read()
    corpus = ''.join(open(f, encoding='utf-8', errors='ignore').read()
                     for f in glob.glob('*.html') + glob.glob('js/**/*.js', recursive=True) + glob.glob('css/*.css'))
    usados = set(re.findall(r'\bfa-[a-z0-9-]+', corpus))
    patron = r'([^{}]+)\{content:"\\([0-9a-f]+)"\}'
    cps = set()
    def filtrar(m):
        nombres = re.findall(r'\.(fa-[a-z0-9-]+):(?:before|after)', m.group(1))
        if not nombres:
            return m.group(0)
        if any(n in usados for n in nombres):
            cps.add(int(m.group(2), 16))
            return m.group(0)
        return ''
    nuevo = re.sub(patron, filtrar, css)
    nuevo = re.sub(r'@font-face\{font-family:"(Font Awesome 5[^"]*|FontAwesome)"[^}]*\}', '', nuevo)
    nuevo = re.sub(r'src:url\(\.\./webfonts/([a-z0-9-]+)\.woff2\) format\("woff2"\),url\(\.\./webfonts/[a-z0-9-]+\.ttf\) format\("truetype"\)',
                   r'src:url(./\1.woff2?v=' + VERSION + ') format("woff2")', nuevo)
    os.makedirs('css/fa', exist_ok=True)
    cabecera = nuevo[:nuevo.index('*/')]
    cuerpo = nuevo[nuevo.index('*/') + 2:]
    with open('css/fa/fa.css', 'w', encoding='utf-8') as f:
        f.write(cabecera + ' * Subconjunto MONCON: solo los íconos que usa la suite (fontTools MIT).\n'
                ' * Ícono nuevo: python3 scripts/fa_subconjunto.py (vuelve a generar este archivo y las fuentes).\n */' + cuerpo)
    unicodes = ','.join('U+%04X' % c for c in sorted(cps))
    for nombre in FUENTES:
        origen = os.path.join(tmp, nombre + '.woff2')
        bajar(f'{BASE}/webfonts/{nombre}.woff2', origen)
        subprocess.run([sys.executable, '-m', 'fontTools.subset', origen, f'--unicodes={unicodes}',
                        '--flavor=woff2', '--layout-features=*', f'--output-file=css/fa/{nombre}.woff2'], check=True)
    print(f'{len(cps)} íconos en css/fa/. Sube ?v= de fa.css en los HTML y CACHE_VERSION en sw.js.')

if __name__ == '__main__':
    main()
