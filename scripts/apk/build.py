#!/usr/bin/env python3
"""Monta o APK: python3 scripts/apk/build.py (depois de npm ci).
Requer Pillow, JDK, aapt, zipalign, apksigner, dalvik-exchange e o android.jar."""
import os, re, shutil, subprocess
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(os.path.dirname(HERE))
WORK = f'{GAME}/build/work'
OUT = f'{GAME}/build/ESTATICA.apk'
# Guarde a chave: uma atualização só instala por cima se tiver a mesma assinatura. Ela nunca vai para o Git.
KEY = os.environ.get('ESTATICA_KEYSTORE', f'{GAME}/build/estatica.keystore')
JAR = os.environ.get('ANDROID_JAR', '/usr/lib/android-sdk/platforms/android-23/android.jar')

def run(*args, cwd=None):
    subprocess.run(args, check=True, cwd=cwd, stdout=subprocess.PIPE)

shutil.rmtree(WORK, ignore_errors=True)
www = f'{WORK}/assets/www'
os.makedirs(www)
shutil.copytree(f'{GAME}/src/js', f'{www}/js')
shutil.copytree(f'{GAME}/src/css', f'{www}/css')

# Three.js e fontes vão dentro do APK: nada é baixado na hora de jogar.
for src, dst in [('build/three.module.js', 'three.module.js'),
                 ('examples/jsm/geometries/RoundedBoxGeometry.js', 'addons/geometries/RoundedBoxGeometry.js'),
                 ('examples/jsm/utils/BufferGeometryUtils.js', 'addons/utils/BufferGeometryUtils.js'),
                 ('LICENSE', 'LICENSE')]:
    os.makedirs(os.path.dirname(f'{www}/vendor/three/{dst}'), exist_ok=True)
    shutil.copy(f'{GAME}/node_modules/three/{src}', f'{www}/vendor/three/{dst}')
os.makedirs(f'{www}/fonts')
faces = []
for family, pkg, weights in [('Barlow Condensed', 'barlow-condensed', [400, 600, 700]), ('IBM Plex Mono', 'ibm-plex-mono', [400, 500])]:
    for w in weights:
        name = f'{pkg}-latin-{w}-normal.woff2'
        shutil.copy(f'{GAME}/node_modules/@fontsource/{pkg}/files/{name}', f'{www}/fonts/{name}')
        faces.append(f"@font-face{{font-family:'{family}';font-weight:{w};src:url(fonts/{name}) format('woff2')}}")
open(f'{www}/app.css', 'w').write('\n'.join(faces) + '\n#b-full{display:none}\n')  # o app já é tela cheia

open(f'{www}/app.js', 'w').write("""// Botão Voltar do Android: fecha a tela aberta ou pausa. Devolve false quando é hora de sair.
window.__appBack = function () {
  var on = function (id) { var e = document.getElementById(id); return !!e && e.classList.contains('on'); };
  if (on('loading')) return false;
  if (!document.querySelector('.screen.modal.on') && on('title')) return false;
  ['keydown', 'keyup'].forEach(function (t) { window.dispatchEvent(new KeyboardEvent(t, { code: 'Escape', key: 'Escape' })); });
  return true;
};
""")

def sub(text, pattern, repl, count=1):
    text, n = re.subn(pattern, repl, text)
    assert n >= count, pattern
    return text

html = open(f'{GAME}/src/index.html', encoding='utf-8').read()
html = sub(html, r'<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\n?', '')
html = sub(html, r'<script type="importmap">.*?</script>',
           '<script type="importmap">{"imports":{"three":"./vendor/three/three.module.js","three/addons/":"./vendor/three/addons/"}}</script>\n'
           '<link rel="stylesheet" href="app.css">\n<script src="app.js"></script>')
open(f'{www}/index.html', 'w', encoding='utf-8').write(html)
main = f'{www}/js/main.js'
js = open(main, encoding='utf-8').read()
js = sub(js, 'salvo automaticamente neste navegador', 'salvo automaticamente neste aparelho')
open(main, 'w', encoding='utf-8').write(js)

# Ícone original: torre de repetidora com ondas, âmbar sobre grafite.
def icon(size):
    s = 1024
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=210, fill=(23, 26, 28, 255))
    amber, dim = (240, 166, 48, 255), (150, 108, 44, 255)
    d.polygon([(0, 800), (250, 712), (512, 790), (760, 690), (s, 770), (s, 860), (0, 860)], fill=(58, 41, 30, 255))
    d.rectangle([0, 820, s, 860], fill=(58, 41, 30, 255))
    apex, left, right = (512, 300), (372, 830), (652, 830)
    d.line([left, apex, right], fill=amber, width=34, joint='curve')
    pts = lambda t: ((apex[0] + (left[0] - apex[0]) * t, apex[1] + (left[1] - apex[1]) * t),
                     (apex[0] + (right[0] - apex[0]) * t, apex[1] + (right[1] - apex[1]) * t))
    for a, b in [(0.3, 0.55), (0.55, 0.8)]:
        (l1, r1), (l2, r2) = pts(a), pts(b)
        for seg in ([l1, r1], [l1, r2], [r1, l2]):
            d.line(seg, fill=amber, width=18)
    d.ellipse([470, 250, 554, 334], fill=amber)
    for r, c in [(130, amber), (220, dim)]:
        box = [512 - r, 292 - r, 512 + r, 292 + r]
        d.arc(box, 145, 215, fill=c, width=30)
        d.arc(box, -35, 35, fill=c, width=30)
    return im.resize((size, size), Image.LANCZOS)

for density, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    os.makedirs(f'{WORK}/res/mipmap-{density}')
    icon(size).save(f'{WORK}/res/mipmap-{density}/ic_launcher.png')

os.makedirs(f'{WORK}/obj')
run('javac', '-nowarn', '-encoding', 'utf-8', '-source', '8', '-target', '8', '-bootclasspath', JAR, '-d', f'{WORK}/obj', f'{HERE}/MainActivity.java')
run('dalvik-exchange', '--dex', '--min-sdk-version=24', f'--output={WORK}/classes.dex', f'{WORK}/obj')
run('aapt', 'package', '-f', '-M', f'{HERE}/AndroidManifest.xml', '-S', f'{WORK}/res', '-A', f'{WORK}/assets', '-I', JAR, '-F', f'{WORK}/unsigned.apk')
run('aapt', 'add', 'unsigned.apk', 'classes.dex', cwd=WORK)
run('zipalign', '-f', '-p', '4', f'{WORK}/unsigned.apk', f'{WORK}/aligned.apk')
if not os.path.exists(KEY):
    run('keytool', '-genkeypair', '-keystore', KEY, '-storepass', 'estatica', '-keypass', 'estatica', '-alias', 'estatica',
        '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=ESTATICA')
run('apksigner', 'sign', '--ks', KEY, '--ks-pass', 'pass:estatica', '--out', OUT, f'{WORK}/aligned.apk')
if os.path.exists(OUT + '.idsig'):
    os.remove(OUT + '.idsig')
print('ok', OUT, os.path.getsize(OUT), 'bytes')
