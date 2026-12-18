"""apptooltest: html_app_check proves a workspace HTML app runs.
Run: python3 apptooltest.py"""
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tools_registry

PASS = 0


def check(cond, label, detail=""):
    global PASS
    if not cond:
        print(f"FAIL: {label} {detail}")
        sys.exit(1)
    PASS += 1
    print(f"ok {PASS}: {label}")


tmp = tempfile.mkdtemp()
try:
    reg = tools_registry.default_registry()
    tools_registry.register_app_tools(reg, tmp)
    tools = {t["name"]: t for t in reg.as_tools()}
    check("html_app_check" in tools, "html_app_check registered")
    check(reg.get("html_app_check")["mutating"] is False
          and reg.get("html_app_check")["needs_allow"] is False,
          "html_app_check is read-only, no Allow")

    ok, res = tools["html_app_check"]["run"]({"path": "index.html"})
    check(ok is False and "does not exist" in res,
          "missing file fails honestly", res)

    with open(os.path.join(tmp, "index.html"), "w") as f:
        f.write("<!doctype html><html><body>"
                "<form id='expense-form'></form>"
                "<div id='expense-list'></div>"
                "<script>window.ExpenseApp = {addExpense: function(){}};"
                "</script></body></html>")
    ok, res = tools["html_app_check"]["run"](
        {"path": "index.html",
         "required_ids": ["expense-form", "expense-list"],
         "required_globals": ["ExpenseApp"]})
    check(ok is True and "PASS" in res, "working app passes", res)

    ok, res = tools["html_app_check"]["run"](
        {"path": "index.html", "required_ids": ["grand-total"]})
    check(ok is False and "grand-total" in res,
          "missing id fails by name", res)

    with open(os.path.join(tmp, "broken.html"), "w") as f:
        f.write("<html><body><script>throw new Error('boom');"
                "</script></body></html>")
    ok, res = tools["html_app_check"]["run"]({"path": "broken.html"})
    check(ok is False and "boom" in res,
          "script error fails with the real error", res)

    with open(os.path.join(tmp, "syntax.html"), "w") as f:
        f.write("<html><body><script>var x = ;\n</script></body></html>")
    ok, res = tools["html_app_check"]["run"]({"path": "syntax.html"})
    check(ok is False and "line 1" in res and "var x" in res
          and "edit_file" in res,
          "syntax error reports location, excerpt and fix step", res)

    with open(os.path.join(tmp, "oneline.html"), "w") as f:
        f.write("<html><body><script>var a=1;el.textContent=₹${a};var b=2;"
                "</script></body></html>")
    ok, res = tools["html_app_check"]["run"]({"path": "oneline.html"})
    check(ok is False and "broken code" in res and "textContent" in res,
          "one-line script break is located by segment", res)

    with open(os.path.join(tmp, "commentid.html"), "w") as f:
        f.write("<html><body><!-- id='grand-total' -->"
                "<script>var s=\"id='grand-total'\";"
                "window.ExpenseApp={};</script></body></html>")
    ok, res = tools["html_app_check"]["run"](
        {"path": "commentid.html", "required_ids": ["grand-total"]})
    check(ok is False and "grand-total" in res,
          "id only in comment/JS string is not an element", res)

    ok, res = tools["html_app_check"]["run"]({"path": "../escape.html"})
    check(ok is False and "escapes" in res,
          "path escape refused", res)
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print(f"\nALL {PASS} CHECKS PASS")
