#!/usr/bin/env python3
"""Render bold targets in "highlighted word/part" questions as a visible highlight.

The exported question HTML already wraps the target in <strong>/<b>/<u>, but the
page CSS renders that as ordinary bold. This adds a small style + script before
</body> that marks those elements (skipping the instruction line itself).
Idempotent: files already carrying the marker are left untouched.
"""

import glob
import re
import sys

MARKER = b'id="zz-hl-style"'

SNIPPET = b"""<style id="zz-hl-style">
.q-title .zz-hl{background:#fde68a;color:#111827;padding:0 2px;border-radius:3px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
</style>
<script id="zz-hl-script">
(function(){function zzHL(){document.querySelectorAll('.q-title').forEach(function(t){if(!/highlighted|in bold/i.test(t.textContent||''))return;t.querySelectorAll('strong,b,u').forEach(function(e){if(/highlighted/i.test(e.textContent||''))return;if(!(e.textContent||'').trim())return;e.classList.add('zz-hl');});});}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',zzHL);else zzHL();})();
</script>
"""


def main() -> int:
    changed = 0
    skipped = 0
    for path in glob.glob("**/*.html", recursive=True):
        with open(path, "rb") as fh:
            data = fh.read()
        if b"q-title" not in data or not re.search(rb"highlighted|in bold", data, re.I):
            continue
        if MARKER in data:
            skipped += 1
            continue
        if data.count(b"</body>") != 1:
            print(f"SKIP (no single </body>): {path}", file=sys.stderr)
            continue
        data = data.replace(b"</body>", SNIPPET + b"</body>", 1)
        with open(path, "wb") as fh:
            fh.write(data)
        changed += 1
    print(f"patched {changed} file(s); already patched {skipped}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
