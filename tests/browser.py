"""Exercise real frontend and local APIs, with isolated database and no upstream writes."""

import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import expect, sync_playwright


def test(width, browser, url):
    page = browser.new_page(
        viewport={"width": width, "height": 880},
        is_mobile=width < 650,
        has_touch=width < 650,
    )
    page.set_default_timeout(6500)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("https://**/*", lambda r: r.abort())
    forbidden = []
    page.on(
        "request",
        lambda r: forbidden.append(r.url) if os.getenv("STANDALONE") and "/api/" in r.url else None,
    )
    page.goto(url)
    expect(page.locator(".card")).to_have_count(9)
    if os.getenv("SCREENS"):
        page.screenshot(path=f"/tmp/store-{width}.png")
    assert page.evaluate(
        "document.documentElement.scrollWidth<=document.documentElement.clientWidth"
    )
    expect(page.locator(".dots button")).to_have_count(3)
    first_pick=page.locator(".pick").inner_text()
    page.locator(".arrows button:last-child").click() if width >= 850 else page.locator(
        ".dots button"
    ).nth(1).click()
    expect(page.locator(".pick")).not_to_have_text(first_pick)
    selected=page.locator(".pick").inner_text().split("今日精选")[-1].strip()
    assert selected
    page.locator(".heroCopy button").click()
    expect(page.locator("dialog")).to_contain_text(selected)
    page.locator('[aria-label="关闭"]').click()
    field = page.locator(".search input")
    field.fill("手机和电脑互传文件")
    field.press("Enter")
    expect(page.locator(".card").first).to_contain_text("LocalSend")
    page.locator(".card .save").first.click()
    page.locator(".compare").first.click()
    page.locator(".compare").nth(1).click()
    page.locator(".float").click()
    expect(page.locator("dialog table")).to_contain_text("PairDrop")
    rows = page.locator("dialog tbody tr")
    total = rows.count()
    page.locator(".diffSwitch input").check()
    assert 0 < rows.count() < total
    page.locator(".diffSwitch input").uncheck()
    expect(rows).to_have_count(total)
    page.locator('[aria-label="关闭"]').click()
    page.locator(".cardmain").first.click()
    expect(page.locator("dialog")).to_contain_text("LocalSend")
    expect(page.locator(".introLead")).to_contain_text("局域网文件传输工具")
    expect(page.locator(".useCases li")).to_have_count(2)
    expect(page.locator(".projectDates time")).to_have_count(3)
    expect(page.locator(".projectDates")).to_contain_text("2022-12-16")
    expect(page.locator(".detailBar")).to_be_in_viewport()
    assert page.locator("dialog").evaluate("x=>x.scrollWidth<=x.clientWidth+1")
    page.get_by_text("怎么用？", exact=True).click()
    expect(page.locator("dialog .note").last).to_contain_text("Wi-Fi")
    page.locator('[aria-label="关闭"]').click()
    nav = page.locator("aside nav" if width > 850 else "nav.bottom")
    nav.locator("button").nth(4).click()
    expect(page.locator(".card")).to_have_count(1)
    page.reload()
    expect(page.locator(".card")).to_have_count(1)
    expect(page.locator(".card")).to_contain_text("LocalSend")
    page.locator(".card .save").click()
    expect(page.locator(".empty")).to_be_visible()
    field.fill("把视频里的说话声变成字幕")
    field.press("Enter")
    expect(page.locator(".card").first).to_contain_text("VideoLingo")
    page.locator(".filters input").check()
    expect(page.locator(".card").first).to_contain_text("Subtitle Edit")
    nav.locator("button").nth(1).click()
    expect(page.locator(".allcats button")).to_have_count(22)
    page.locator(".allcats button").first.click()
    expect(page.locator(".sectionTitle h1")).to_contain_text("人工智能")
    expect(page.locator(".card").first).to_be_visible()
    assert page.evaluate(
        "document.documentElement.scrollWidth<=document.documentElement.clientWidth"
    )
    field.fill("https://github.com/localsend/localsend")
    field.press("Enter")
    expect(page.locator("dialog")).to_contain_text("手机电脑无线互传")
    expect(page.locator("dialog[open]")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("dialog")).to_have_count(0)
    page.locator(".user").click()
    expect(page.get_by_role("heading", name="设置")).to_be_visible()
    assert page.evaluate(
        "document.documentElement.scrollWidth<=document.documentElement.clientWidth"
    )
    page.get_by_text("清空历史记录", exact=True).click()
    page.get_by_text("取消", exact=True).click()
    page.get_by_role("switch", name="记录浏览和搜索历史", exact=False).click()
    assert page.evaluate("localStorage.keepHistory==='false'")
    page.get_by_label("返回", exact=True).click()
    expect(page.locator(".search")).to_be_visible()
    assert not errors, errors
    assert not forbidden, forbidden
    print("browser pass", width)
    page.close()


if os.getenv("STANDALONE"):
    from standalone import run

    run(test)
    sys.exit(0)

with tempfile.TemporaryDirectory() as td:
    with socket.socket() as sk:
        sk.bind(("127.0.0.1", 0))
        port = sk.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    env = {
        **os.environ,
        "STORE_DB": td + "/db.sqlite",
        "PUBLIC_URL": url,
        "MODEL_URL": "",
        "GITHUB_TOKEN": "",
    }
    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "server.main:api",
            "--port",
            str(port),
            "--no-access-log",
        ],
        env=env,
    )
    try:
        for _ in range(240):
            try:
                with urllib.request.urlopen(url + "/api/config", timeout=2):
                    break
            except OSError:
                time.sleep(0.15)
        with sync_playwright() as pw:
            b = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
            for width in [1400, 1024, 768, 430, 390, 360, 320]:
                test(width, b, url)
            b.close()
    finally:
        proc.terminate()
        proc.wait(timeout=30)
