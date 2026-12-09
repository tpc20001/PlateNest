"""網頁版（GitHub Pages）：把 web/ 和 core/ 放進一個資料夾，標記成網頁版（只有排版、不連電腦）。
用法：python build/make_site.py 輸出資料夾"""
import shutil, sys
from pathlib import Path
root = Path(__file__).resolve().parent.parent
out = Path(sys.argv[1] if len(sys.argv) > 1 else '_site')
if out.exists(): shutil.rmtree(out)
shutil.copytree(root / 'web', out)
(out / 'core').mkdir(exist_ok=True)
for f in (root / 'core').glob('*.js'): shutil.copy2(f, out / 'core' / f.name)
for f in ('update.json', 'CHANGELOG.json', 'remote.js', 'sync.js'):   # 網頁版用不到；也不要留帳號名稱
    if (out / f).exists(): (out / f).unlink()
h = (out / 'index.html').read_text(encoding='utf-8')
h = h.replace('<script src="sync.js"></script>', '').replace('<script src="log.js"></script>', '<script>window.PN_WEB = 1</script><script src="log.js"></script>').replace('<script src="remote.js"></script>', '')
assert 'PN_WEB' in h and 'remote.js' not in h
(out / 'index.html').write_text(h, encoding='utf-8')
(out / '.nojekyll').write_text('')
print('site ->', out)
