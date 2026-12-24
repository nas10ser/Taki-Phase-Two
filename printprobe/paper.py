#!/usr/bin/env python3
"""أين يقع المستندُ على الورقة؟ يُطبع من WebKit الحقيقيّ (محرّكِ آيفون) ويُقاس — v17.41.

🔴 العيبُ الذي وُلد له: `body{max-width:100vw}` في أنماط الموقع. و`vw` في WebKit تبقى عرضَ **الشاشة** أثناء
الطباعة، فخرج الإيصالُ من آيفون عند حافّة الورقة وحُشرت فاتورةُ الاشتراك في نصفها. وكروميوم يحسبها من الورقة،
فلا يراه `page.pdf()` أبداً — وآيباد أعرضُ من الورقة فلا يراه كذلك.

    python3 printprobe/paper.py <مجلّدُ الموقع المبنيّ بعد inject.js>

يخدم المجلّدَ محلّيّاً، ويفتحه بعرض آيفون وآيباد، بالعربيّة والإنجليزيّة، ولكلٍّ ورقتاه (`PrintPaper`)، ثمّ يقيس من
ملفّ PDF الناتج: المركزُ في وسط الورقة، والورقةُ الكاملةُ تُملأ. ويخرج ١ عند أوّل مخالفة.
يلزمه على أوبونتو: gir1.2-webkit2-4.1 python3-gi xvfb poppler-utils
"""
import functools, http.server, os, subprocess, sys, tempfile, threading

WAIT_MS = 13000   # المسبارُ يفتح الطبقةَ بعد ٩ ثوانٍ من التحميل (`app.ts`)
SCREENS = {'iPhone': (402, 874), 'iPad': (834, 1210)}
DOCS = {'إيصال عربيّ': '', 'إيصال إنجليزيّ': '?lang=en', 'فاتورة اشتراك': '?doc=page'}
INK = 245         # ما هو أغمقُ من هذا مطبوع (الإطاراتُ الفاتحةُ جزءٌ من المستند)


def print_one(url, width, height, out):
    """عمليّةٌ لكلّ مستند: حلقةُ GTK واحدةٌ وصفحةٌ واحدة."""
    import gi
    gi.require_version('Gtk', '3.0')
    gi.require_version('WebKit2', '4.1')
    from gi.repository import GLib, Gtk, WebKit2

    window = Gtk.OffscreenWindow()
    view = WebKit2.WebView.new_with_context(WebKit2.WebContext.new_ephemeral())
    view.set_size_request(width, height)
    window.add(view)
    window.show_all()
    seen = {'loaded': False, 'answer': None}

    def stop(answer):
        seen['answer'] = seen['answer'] or answer
        Gtk.main_quit()

    def to_pdf():
        settings = Gtk.PrintSettings.new()
        settings.set_printer('Print to File')
        settings.set(Gtk.PRINT_SETTINGS_OUTPUT_FILE_FORMAT, 'pdf')
        settings.set(Gtk.PRINT_SETTINGS_OUTPUT_URI, 'file://' + out)
        setup = Gtk.PageSetup.new()
        setup.set_paper_size(Gtk.PaperSize.new('iso_a4'))
        for side in ('top', 'bottom', 'left', 'right'):
            getattr(setup, f'set_{side}_margin')(0, Gtk.Unit.MM)
        job = WebKit2.PrintOperation.new(view)
        job.set_print_settings(settings)
        job.set_page_setup(setup)
        job.connect('finished', lambda _: stop('ok'))
        job.connect('failed', lambda _, e: stop('تعذّرت الطباعة: ' + e.message))
        seen['job'] = job
        job.print_()
        return False

    def loaded(_, event):
        if event == WebKit2.LoadEvent.FINISHED and not seen['loaded']:
            seen['loaded'] = True
            GLib.timeout_add(WAIT_MS, to_pdf)

    view.connect('load-changed', loaded)
    GLib.timeout_add(WAIT_MS + 30000, lambda: stop('انتهت المهلة'))
    view.load_uri(url)
    Gtk.main()
    if seen['answer'] != 'ok':
        sys.exit(seen['answer'])


def measure(pdf):
    """(أوّلُ عمودٍ مطبوع · آخرُه) نسبةً إلى عرض الورقة."""
    base = pdf[:-4]
    subprocess.run(['pdftoppm', '-r', '72', '-gray', '-f', '1', '-l', '1', '-singlefile', pdf, base], check=True)
    with open(base + '.pgm', 'rb') as f:
        _, size, _, pixels = f.read().split(b'\n', 3)
    w, h = map(int, size.split())
    inked = [x for x in range(w) if any(pixels[y * w + x] < INK for y in range(h))]
    return (inked[0] / w, inked[-1] / w) if inked else None


class Site(http.server.SimpleHTTPRequestHandler):
    """الموقعُ المبنيُّ كما هو، إلّا أمرَ الترقية إلى https: WebKit يُطبّقه على 127.0.0.1 أيضاً فلا يُحمَّل شيء."""

    def do_GET(self):
        if self.path.split('?')[0] not in ('/', '/index.html'):
            return super().do_GET()
        with open(os.path.join(self.directory, 'index.html'), encoding='utf-8') as f:
            body = f.read().replace('upgrade-insecure-requests', '').encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def main(site):
    if not os.path.isdir(os.path.join(site, 'print-probe')):
        sys.exit(f'{site}: لا مسبارَ فيه — شغّل inject.js أوّلاً')
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Site, directory=os.path.abspath(site)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {k: v for k, v in os.environ.items() if k.lower() not in ('http_proxy', 'https_proxy', 'all_proxy')}
    env['WEBKIT_DISABLE_COMPOSITING_MODE'] = '1'
    runs, bad = [], 0
    with tempfile.TemporaryDirectory() as tmp:
        for screen, (w, h) in SCREENS.items():
            for doc, query in DOCS.items():
                pdf = os.path.join(tmp, f'{len(runs)}.pdf')
                url = f'http://127.0.0.1:{server.server_port}/{query}'
                runs.append((screen, doc, pdf, subprocess.Popen(
                    ['xvfb-run', '-a', sys.executable, __file__, '--one', url, str(w), str(h), pdf],
                    env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)))
        for screen, doc, pdf, child in runs:
            _, err = child.communicate(timeout=120)
            span = measure(pdf) if child.returncode == 0 and os.path.exists(pdf) else None
            if not span:
                bad += 1
                print(f'  ✗ {screen} · {doc}: لا ورقةَ خرجت — {err.strip().splitlines()[-1:] or "بلا رسالة"}')
                continue
            centre, width = sum(span) / 2, span[1] - span[0]
            ok = abs(centre - 0.5) < 0.02 and (width > 0.7 if doc == 'فاتورة اشتراك' else 0.3 < width < 0.5)
            bad += not ok
            print(f'  {"✓" if ok else "✗"} {screen} · {doc}: المركزُ {centre:.3f} والعرضُ {width:.3f} من الورقة')
    print(f'\n{"❌" if bad else "✅"} {len(runs) - bad} في وسط الورقة · {bad} ليس كذلك\n')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    if len(sys.argv) == 6 and sys.argv[1] == '--one':
        print_one(sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5])
    elif len(sys.argv) == 2:
        main(sys.argv[1])
    else:
        sys.exit(__doc__)
