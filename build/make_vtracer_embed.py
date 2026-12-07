# Erzeugt app/js/vtracer-embed.js (VTracer-WASM + Glue als eingebettete Daten, laeuft ohne Netzwerk)
import base64, json, re, sys
src = 'vendor/vtracer/'
g = open(src + 'vtracer_wasm.js', encoding='utf8').read()
g = g.replace("new URL('vtracer_wasm_bg.wasm', import.meta.url)", "undefined")
g = re.sub(r'^export \{[^}]*\};\s*$', '', g, flags=re.M)
g = re.sub(r'^export (async )?function', r'\1function', g, flags=re.M)
w = base64.b64encode(open(src + 'vtracer_wasm_bg.wasm', 'rb').read()).decode()
out = '/* VTracer (visioncortex, MIT/Apache-2.0) als WebAssembly - automatisch erzeugt von build/make_vtracer_embed.py */\nwindow.VT_GLUE=' + json.dumps(g) + ';\nwindow.VT_WASM="' + w + '";\n'
open('app/js/vtracer-embed.js', 'w', encoding='utf8').write(out)
print(len(out))
