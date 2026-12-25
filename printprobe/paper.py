#!/usr/bin/env python3
"""أين يقع المستندُ على الورقة؟ يُطبع من WebKit الحقيقيّ (محرّكِ آيفون) ويُقاس — v17.41.

🔴 العيبُ الذي وُلد له: `body{max-width:100vw}` في أنماط الموقع. و`vw` في WebKit تبقى عرضَ **الشاشة** أثناء
الطباعة، فخرج الإيصالُ من آيفون عند حافّة الورقة وحُشرت فاتورةُ الاشتراك في نصفها. وكروميوم يحسبها من الورقة،
فلا يراه `page.pdf()` أبداً — وآيباد أعرضُ من الورقة فلا يراه كذلك.

    python3 printprobe/paper.py <مجلّدُ الموقع المبنيّ بعد inject.js>

يخدم المجلّدَ محلّيّاً، ويفتحه بعرض آيفون وآيباد، بالعربيّة والإنجليزيّة، ولكلٍّ ورقتاه (`PrintPaper`)، ثمّ يقيس من
ملفّ PDF الناتج: المستندُ هو الذي على الورقة، ومركزُه في وسطها، والورقةُ الكاملةُ تُملأ. ويخرج ١ عند أوّل مخالفة.
🪤 ولا يُطبع بعد عدد ثوانٍ: خادمٌ بطيءٌ طبع الموقعَ نفسَه قبل أن تُفتح الطبقة (v17.41)، ومرّت فاتورةُ الاشتراك وهي ليست
هي. ⇒ تُسأل الصفحةُ حتى يصير المستندُ فيها، وتُقرأ من الورقة كلمةٌ لا توجد إلّا فيه.
يلزمه على أوبونتو: gir1.2-webkit2-4.1 python3-gi xvfb poppler-utils
"""
import functools, http.server, os, subprocess, sys, tempfile, threading

PATIENCE_MS = 90000   # المسبارُ يفتح الطبقةَ بعد ٩ ثوانٍ من التحميل (`app.ts`)، والخادمُ البطيءُ بعدها بكثير
PAINTED = "(document.getElementById('taki-print-root')?.textContent || '').trim().length > 80"
SCREENS = {'iPhone': (402, 874), 'iPad': (834, 1210)}
# المستند: عنوانُه · نصٌّ فيه وحده · أضيقُ عرضٍ مقبولٍ وأوسعُه (نسبةً إلى الورقة)
DOCS = {
    'إيصال عربيّ': ('', '6281234567890', 0.3, 0.5),
    'إيصال إنجليزيّ': ('?lang=en', '6281234567890', 0.3, 0.5),
    'فاتورة اشتراك': ('?doc=page', '115.00', 0.7, 0.9),
}
STALLS = 2        # محرّكاتٌ تتعثّر معاً على خادمٍ مزدحم: ما زاد عيبٌ في الصفحة لا تعثّر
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
    seen = {'loaded': False, 'painted': False, 'answer': None}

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

    def ask():
        view.evaluate_javascript(PAINTED, -1, None, None, None, told)
        return False

    def told(_, result):
        try:
            ready = view.evaluate_javascript_finish(result).to_boolean()
        except GLib.Error:
            ready = False
        seen['painted'] = seen['painted'] or ready
        # نصفُ ثانيةٍ بعد ظهور المستند: خطوطُه تصل بعد نصّه.
        GLib.timeout_add(500 if ready else 250, to_pdf if ready else ask)

    def loaded(_, event):
        if event == WebKit2.LoadEvent.FINISHED and not seen['loaded']:
            seen['loaded'] = True
            ask()

    def late():
        stop('لم تنتهِ الطباعة' if seen['painted'] else 'لم تُفتح طبقةُ الفاتورة' if seen['loaded'] else 'لم يكتمل تحميلُ الصفحة')

    view.connect('load-changed', loaded)
    # محرّكُ الصفحة عمليّةٌ أخرى: إن ماتت لم يُجب سؤالٌ بعدها، فكان يُقال عنها بعد المهلة كلِّها «لم تُفتح الطبقة».
    view.connect('web-process-terminated', lambda *_: stop('مات محرّكُ الصفحة'))
    GLib.timeout_add(PATIENCE_MS, late)
    view.load_uri(url)
    Gtk.main()
    if seen['answer'] != 'ok':
        sys.exit(seen['answer'])


def measure(pdf):
    """(أوّلُ عمودٍ مطبوع · آخرُه) نسبةً إلى عرض الورقة، ومعهما نصُّها."""
    base = pdf[:-4]
    subprocess.run(['pdftoppm', '-r', '72', '-gray', '-f', '1', '-l', '1', '-singlefile', pdf, base], check=True)
    text = subprocess.run(['pdftotext', '-f', '1', '-l', '1', pdf, '-'], check=True, capture_output=True, text=True).stdout
    with open(base + '.pgm', 'rb') as f:
        _, size, _, pixels = f.read().split(b'\n', 3)
    w, h = map(int, size.split())
    inked = [x for x in range(w) if any(pixels[y * w + x] < INK for y in range(h))]
    return (inked[0] / w, inked[-1] / w, text) if inked else None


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

    def start(screen, doc, pdf):
        url = f'http://127.0.0.1:{server.server_port}/{DOCS[doc][0]}'
        return subprocess.Popen(['xvfb-run', '-a', sys.executable, __file__, '--one', url, *map(str, SCREENS[screen]), pdf],
                                env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)   # xvfb-run يدمج المخرجَين

    def finish(child, pdf):
        said, _ = child.communicate(timeout=PATIENCE_MS / 1000 + 60)
        sheet = measure(pdf) if child.returncode == 0 and os.path.exists(pdf) else None
        return sheet, (said.strip() or 'بلا رسالة').splitlines()[-1]

    bad = 0
    with tempfile.TemporaryDirectory() as tmp:
        runs = [(screen, doc, os.path.join(tmp, f'{i}.pdf')) for i, (screen, doc) in enumerate((s, d) for s in SCREENS for d in DOCS)]
        children = [start(*run) for run in runs]
        results = [finish(child, pdf) for child, (_, _, pdf) in zip(children, runs)]
        stalled = [i for i, (sheet, _) in enumerate(results) if not sheet]
        # ستّةُ محرّكاتٍ معاً قد يتعثّر أحدُها ⇒ يُعاد وحده مرّةً ويُقال. وعيبُ الصفحة يعود في الثانية؛ وأكثرُ من اثنين ليس تعثّراً.
        for i in stalled if len(stalled) <= STALLS else []:
            screen, doc, pdf = runs[i]
            print(f'  … {screen} · {doc}: {results[i][1]} — يُعاد وحده')
            results[i] = finish(start(screen, doc, pdf), pdf)
        for (screen, doc, _), (sheet, said) in zip(runs, results):
            if not sheet:
                bad += 1
                print(f'  ✗ {screen} · {doc}: لا ورقةَ خرجت — {said}')
                continue
            first, last, text = sheet
            _, mark, narrow, wide = DOCS[doc]
            if mark not in text:
                bad += 1
                print(f'  ✗ {screen} · {doc}: على الورقة شيءٌ غيرُ المستند')
                continue
            centre, width = (first + last) / 2, last - first
            ok = abs(centre - 0.5) < 0.02 and narrow < width < wide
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
