"""Exercise only the packaged app started by CI, via its loopback test port."""

import base64
import json
import pathlib
import subprocess
import sys
import time
import urllib.request

import websocket

android = sys.platform != "win32"


def adb(*args):
    return subprocess.check_output(["adb", *args], text=True).strip()


if android:
    adb("install", "android/app/build/outputs/apk/debug/app-debug.apk")
    adb("shell", "svc", "wifi", "disable")
    adb("shell", "svc", "data", "disable")
    adb("shell", "am", "start", "-W", "-n", "cn.findstore/.MainActivity")
    pid = adb("shell", "pidof", "cn.findstore")
    adb("forward", "tcp:9222", "localabstract:webview_devtools_remote_" + pid)

for _ in range(60):
    try:
        pages = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json/list", timeout=2))
        target = next(
            p
            for p in pages
            if p["url"].startswith(
                ("https://appassets.androidplatform.net/", "https://app.findstore.invalid/")
            )
        )
        break
    except (OSError, StopIteration):
        time.sleep(1)
else:
    raise RuntimeError("Packaged page did not open")
ws = websocket.create_connection(target["webSocketDebuggerUrl"], suppress_origin=True, timeout=15)


def call(method, **params):
    ws.send(json.dumps(dict(id=1, method=method, params=params)))
    while True:
        r = json.loads(ws.recv())
        if r.get("id") == 1:
            return r["result"]


def js(expr):
    result = call("Runtime.evaluate", expression=expr, returnByValue=True)
    if result.get("exceptionDetails"):
        raise RuntimeError(result["exceptionDetails"])
    return result["result"].get("value")


def check(expr):
    for _ in range(60):
        if js(expr):
            return
        time.sleep(0.5)
    shot("failure")
    raise RuntimeError([expr, js("document.body.innerText.slice(0,500)"), js("window.testErrors")])


def shot(name):
    time.sleep(0.5)
    pathlib.Path(name + ".png").write_bytes(
        base64.b64decode(call("Page.captureScreenshot", format="png")["data"])
    )


check("document.querySelectorAll('.card').length===9")
shot("home")
js("window.testErrors=[];addEventListener('error', e=>testErrors.push(e.message));")
js("location.hash='search?q='+encodeURIComponent('手机电脑互传文件')")
check(
    "!!document.querySelector('.refine') && !!document.querySelector('.card .why') && document.querySelector('.cardmain')?.innerText.includes('LocalSend')"
)
shot("search")
js("document.querySelector('.cardmain').click()")
check("document.querySelector('dialog')?.innerText.includes('LocalSend')")
shot("detail")
js("document.querySelector('dialog').dispatchEvent(new Event('cancel'))")
js("location.hash='cats'")
check("document.querySelectorAll('.allcats button').length===22")
if android:
    pathlib.Path("system-bars.png").write_bytes(
        subprocess.check_output(["adb", "exec-out", "screencap", "-p"])
    )
js("document.querySelector('.user').click()")
check("!!document.querySelector('.settingsPage .checkUpdate')")
shot("settings")
print("Native app passed", target["url"])
ws.close()
