"""Serve packaged files with no application server. Deny external traffic in the offline tests."""

import functools
import gzip
import hashlib
import http.server
import json
import os
import pathlib
import threading

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).parents[1]
PACK = ROOT / "web/standalone"


class Static(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def scenarios(browser, url):
    page = browser.new_page()
    page.route("https://**/*", lambda route: route.abort())
    page.on("pageerror", lambda error: print("Page error", error))
    page.goto(url)
    expect(page.locator(".card")).to_have_count(9)
    module = next((PACK / "assets").glob("api-*.js")).name
    page.evaluate(
        """async path=>{
        window.run=(await import(path)).localApi;
    }""",
        "/assets/" + module,
    )
    page.goto(url + "/#search")
    page.get_by_label("目录来源").select_option("自托管")
    expect(page.locator(".card").first).to_be_visible()
    first = page.evaluate("async()=> (await run('search?origin=自托管')).items[0]")
    expect(page.locator(".card").first).to_contain_text(first["name"])
    page.locator(".cardmain").first.click()
    expect(page.locator("dialog")).to_contain_text("自托管")
    expect(page.locator("dialog[open]")).to_be_visible()
    page.keyboard.press("Escape")
    page.get_by_label("目录来源").select_option("Obsidian")
    expect(page.locator(".card").first).to_contain_text("Obsidian")
    page.locator(".cardmain").first.click()
    expect(page.locator("dialog")).to_contain_text("查看插件介绍")
    expect(page.locator("dialog .file")).to_have_count(0)
    expect(page.locator("dialog[open]")).to_be_visible()
    page.keyboard.press("Escape")
    page.get_by_label("目录来源").select_option("")
    cases = []
    for row in (ROOT / "tests/queries.tsv").read_text(encoding="utf8").splitlines():
        target, *terms = row.split("|")
        cases.extend([[target, q] for q in terms])
    miss = page.evaluate(
        """async cases=>{
        const miss=[];
        for(const [target,q] of cases){
            const res=await run('search?limit=3&q='+encodeURIComponent(q));
            if(!res.items.some(x=>x.name===target))miss.push([q,res.items.map(x=>x.name)]);
        }
        return miss
    }""",
        cases,
    )
    for q, facet in [("安卓记账不想注册","记账"),("安卓手机清理重复照片","照片查重"),
                     ("电脑上找大文件","寻找大文件"),("几张图片拼成长图","拼图长图")]:
        result=page.evaluate("q=>run('search?q='+encodeURIComponent(q))",q)
        print(q,result["total"],[d["name"] for d in result["items"][:3]])
        assert result["items"] and facet in result["intents"]
        assert all(facet in item.get("facets",[]) for item in result["items"])
    assert page.evaluate("async()=> (await run('search?order=new')).total === (await run('search')).total && (await run('search')).total>0")
    constrained=page.evaluate("async()=> (await run('search?strict=guide,web')).items")
    assert constrained and all(x["guide"] and x["level"]==0 for x in constrained)
    holdout=[line.split("|") for line in (ROOT / "tests/holdout.tsv").read_text().splitlines()]
    assert not set(q for _,q in holdout).intersection(q for _,q in cases)
    def measure(rows):
        return page.evaluate("""async rows=>{
      const times=[],miss=[];
      for(const [names,q] of rows){
        const start=performance.now();
        const result=await run("search?limit=3&q="+encodeURIComponent(q));
        times.push(performance.now()-start);
        if(!result.items.some(x=>names.split(",").includes(x.name))) miss.push(q);
      }
      return {p95:times.sort((a,b)=>a-b)[Math.ceil(times.length*.95)-1],miss}
    }""",rows)
    metrics = measure(holdout)
    print("Additional search sample",len(holdout),metrics)
    assert len(metrics["miss"])<=len(holdout)*0.1
    assert metrics["p95"]<=300
    if os.environ.get("FULL_SEARCH"):
        tasks = [line.split("|") for line in (ROOT / "tests/discovery.tsv").read_text(encoding="utf8").splitlines()]
        sample = [(names, query) for names,*queries in tasks for query in queries]
        result = measure(sample)
        print("Expanded search Top3",len(sample)-len(result["miss"]),len(sample),"P95",result["p95"])
    for line in (ROOT / "tests/intent.tsv").read_text(encoding="utf8").splitlines():
        facet,query,names=line.split("|")
        hits=page.evaluate("async q=>(await run('search?limit=3&q='+encodeURIComponent(q))).items",query)
        assert hits and all(facet in row.get("facets",[]) for row in hits),query
        assert not names or any(row["name"] in names.split(",") for row in hits),query
    print("offline search", len(cases), "misses", miss)
    assert not miss
    hits = page.evaluate(
        "async()=> (await run('search?q=传文件&strict=web&exclude=LocalSend&order=quality')).items"
    )
    assert hits[0]["name"] == "PairDrop" and all(d["level"] == 0 for d in hits)
    page.get_by_role("button", name="识图搜索").click()
    shot = browser.new_page(viewport={"width": 760, "height": 210})
    shot.set_content('<h1 style="font:600 65px DejaVu Sans,Arial,sans-serif">LocalSend</h1>')
    assert shot.locator("h1").bounding_box()["height"] > 0
    page.locator("input[type=file]").set_input_files(
        {"name": "test.png", "mimeType": "image/png", "buffer": shot.screenshot()}
    )
    expect(page.locator(".search input")).to_have_value("LocalSend", timeout=20000)
    print("offline OCR passed")
    shot.close()
    page.close()


def integrations(browser, url):
    page = browser.new_page()
    page.set_default_timeout(10000)
    forbidden = []
    page.on(
        "request", lambda r: forbidden.append(r.url) if r.url.startswith(url + "/api/") else None
    )
    page.route("https://**/*", lambda route: route.abort())
    page.add_init_script("localStorage.setItem('catalogCheck',Date.now())")
    page.goto(url)
    module = "/assets/" + next((PACK / "assets").glob("api-*.js")).name

    def load():
        expect(page.locator(".card")).to_have_count(9)
        page.evaluate("async path=>{window.run=(await import(path)).localApi}", module)

    load()
    public_calls=[]
    page.on("request", lambda r: public_calls.append(r.url) if r.url.startswith("https://api.github.com/") else None)
    versions=page.evaluate("()=>run('versions',['localsend/localsend','unknown/project'])")
    assert versions.get("localsend/localsend") and not versions.get("unknown/project")
    assert not public_calls
    headers = {"Access-Control-Allow-Origin": "*"}
    page.locator(".user").click()
    check = page.get_by_role("button", name="检查更新", exact=True)
    check.click()
    expect(page.locator(".settingGroup")).not_to_have_count(0)
    expect(page.get_by_text("未能获取", exact=False)).to_be_visible()
    version = json.loads((ROOT / "web/version.json").read_text())["version"]
    page.route(
        "https://api.github.com/repos/sy220284/find-store/releases/latest",
        lambda r: r.fulfill(
            json={
                "tag_name": "v" + version,
                "assets": [
                    {"name": name, "size": 123}
                    for name in [
                        f"FindStore-{version}-Android.apk",
                        f"FindStore-{version}-Windows-x64.zip",
                        "SHA256SUMS.txt",
                    ]
                ],
            },
            headers=headers,
        ),
    )
    check.click()
    expect(page.get_by_text("当前已是最新版本")).to_be_visible()
    version = str(int(version.split(".")[0]) + 1) + ".0"
    check.click()
    expect(page.get_by_text("查看安装包")).to_have_attribute(
        "href", "https://github.com/sy220284/find-store/releases/tag/v" + version
    )
    page.get_by_role("switch", name="自动检查目录更新").click()
    assert page.evaluate("localStorage.autoCatalog==='false'")
    page.get_by_label("返回", exact=True).click()
    expect(page.locator(".card")).to_have_count(9)
    repo = "demo/Example"

    def gh(route):
        if "/releases/" in route.request.url:
            prefix = "https://github.com/demo/Example/releases/download/v1/"
            files = [
                ("demo-arm64.apk", prefix),
                ("demo-x64.apk", prefix),
                ("demo-universal.apk", "https://other.invalid/"),
                ("unsigned-arm64.apk", prefix),
                ("demo-rc1-arm64.apk", prefix),
            ]
            data = {
                "tag_name": "v1",
                "assets": [
                    dict(
                        name=name,
                        state="uploaded",
                        size=400,
                        browser_download_url=root + name,
                        digest="sha256:" + "b" * 64,
                    )
                    for name, root in files
                ],
            }
        else:
            data = dict(
                full_name=repo, name="Example", description="desktop tool", stargazers_count=4
            )
            if "/starred?" in route.request.url:
                data = [data]
        route.fulfill(json=data, headers=headers)

    page.route("https://api.github.com/**", gh)
    assert page.evaluate("async()=> (await run('import?id=demo/Example',{})).name") == "Example"
    assert page.evaluate("async()=> (await run('stars/demo?page=1')).ids") == [repo]
    release = page.evaluate("()=>run('releases?id=demo/Example&platform=A&cpu=arm64')")
    assert [(a["name"], a["compatible"]) for a in release["assets"]] == [
        ("demo-arm64.apk", True),
        ("demo-x64.apk", False),
    ]
    page.evaluate("location.hash='app/demo/Example'")
    page.get_by_label("目标系统",exact=True).select_option("A")
    page.get_by_label("处理器",exact=True).select_option("arm64")
    page.get_by_role("button",name="查询正式版与安装包").click()
    guide=page.locator(".packageGuide")
    guide.locator("summary").click()
    expect(guide).to_contain_text("demo-arm64.apk")
    expect(guide).to_contain_text("APK")
    page.get_by_label("处理器",exact=True).select_option("x64")
    expect(guide).to_contain_text("demo-x64.apk")
    page.get_by_label("处理器",exact=True).select_option("")
    expect(guide).to_have_count(0)
    page.locator('dialog [aria-label="关闭"]').first.click()
    page.evaluate("()=>run('reviews',{id:'demo/Example',score:4,comment:'本机'})")
    page.evaluate(
        "()=>run('model',{url:'https://model.invalid/v1',name:'test',key:'transient-only'})"
    )
    assert page.evaluate("async()=> (await run('config')).ai")
    assert "transient-only" not in page.evaluate("()=>JSON.stringify(localStorage)")
    manifest = json.loads((PACK / "catalog/manifest.json").read_bytes())
    shard = json.loads(gzip.decompress((PACK / "catalog/0.bin").read_bytes()))
    shard[0]["title"] = "本机增量验证"
    payload = gzip.compress(json.dumps(shard).encode())
    manifest["hashes"]["0.bin"] = hashlib.sha256(payload).hexdigest()
    fetched = []

    def sync(route):
        file = route.request.url.split("?")[0].split("/")[-1]
        if file == "manifest.json":
            route.fulfill(json=manifest, headers=headers)
        else:
            fetched.append(file)
            route.fulfill(body=payload, headers=headers)

    page.route("https://raw.githubusercontent.com/**", sync)
    assert page.evaluate("()=>run('catalog')") == {"changed": 1}
    assert fetched == ["0.bin"]
    page.reload()
    load()
    assert page.evaluate("async()=>!(await run('config')).ai")
    assert page.evaluate("async()=> (await run('detail?id=demo/Example')).reviews[0].score") == 4

    def updated():
        return (
            page.evaluate("async id=> (await run('batch',[id]))[0].title", shard[0]["id"])
            == "本机增量验证"
        )

    assert updated()
    # A parseable cached shard with stale hashes must not silently survive restart.
    page.evaluate("""async(OLD)=>{const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('find-store',1); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);});
      const tx=db.transaction('data','readwrite'), store=tx.objectStore('data');
      const pack=await new Promise(resolve=>{const r=store.get('pack');r.onsuccess=()=>resolve(r.result)});
      pack.files['0.bin']=new Uint8Array(OLD).buffer; store.put(pack,'pack');
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;}); db.close();}""", list((PACK / "catalog/0.bin").read_bytes()))
    page.reload()
    load()
    assert not updated()
    assert page.evaluate("""async()=>{const d=await new Promise(r=>{const x=indexedDB.open('find-store',1);x.onsuccess=()=>r(x.result)});return new Promise(r=>{const x=d.transaction('data').objectStore('data').get('pack');x.onsuccess=()=>{r(x.result==null);d.close();}})}""")
    # Recover the valid remote snapshot before testing a rejected new update.
    assert page.evaluate("()=>run('catalog')") == {"changed": 1}
    page.reload()
    load()
    assert updated()
    manifest["hashes"]["0.bin"] = "0" * 64
    assert page.evaluate("()=>run('catalog').then(()=>false,e=>e.message.includes('校验失败'))")
    page.reload()
    load()
    assert updated()
    assert not forbidden, forbidden
    hits=[]
    def token_api(route):
        url=route.request.url
        hits.append(url)
        if route.request.headers.get("authorization") == "Bearer invalid_token_for_tests":
            return route.fulfill(status=401,json={},headers=headers)
        assert route.request.headers.get("authorization") == "Bearer dummy_token_for_tests"
        if url.endswith("/user"):
            route.fulfill(json={"login":"demo"},headers=headers)
        elif url.endswith("/rate_limit"):
            route.fulfill(json={"resources":{"core":{"remaining":4199,"limit":5000,"reset":2000000000}}},headers=headers)
        else:
            route.fulfill(json={"items":[]},headers=headers)
    page.route("https://api.github.com/**",token_api)
    page.locator(".user").click()
    page.locator("summary").filter(has_text="个人 Token").click()
    page.locator('[name="unlock"]').fill("local-only-passphrase")
    page.locator('[name="pat"]').fill("dummy_token_for_tests")
    page.get_by_text("测试并连接",exact=True).click()
    expect(page.get_by_text("4199",exact=False)).to_be_visible()
    assert "dummy_token_for_tests" not in page.evaluate("()=>JSON.stringify(localStorage)")
    page.reload()
    expect(page.locator("summary").filter(has_text="个人 Token")).to_contain_text("已锁定")
    page.evaluate("async path=>{window.run=(await import(path)).localApi}", module)
    page.locator("summary").filter(has_text="个人 Token").click()
    page.locator('[name="unlock"]').fill("bad-password")
    page.get_by_text("测试并连接",exact=True).click()
    expect(page.get_by_text("无法解锁",exact=False)).to_be_visible()
    page.locator('[name="unlock"]').fill("local-only-passphrase")
    page.get_by_text("测试并连接",exact=True).click()
    expect(page.get_by_text("4199",exact=False)).to_be_visible()
    page.locator('[name="pat"]').fill("invalid_token_for_tests")
    page.get_by_text("测试并连接",exact=True).click()
    expect(page.get_by_text("Token 无效或已过期",exact=False)).to_be_visible()
    expect(page.locator("summary").filter(has_text="个人 Token")).to_contain_text("demo")
    page.evaluate("()=>Promise.all([run('remote?q=hello'),run('remote?q=hello')])")
    assert len([u for u in hits if "/search/" in u])==1
    page.get_by_text("移除授权",exact=True).click()
    expect(page.locator("summary").filter(has_text="个人 Token")).to_contain_text("未配置")
    page.locator("summary").filter(has_text="备份与恢复").click()
    page.get_by_text("导出备份",exact=True).click()
    backup=page.get_by_label("备份内容").input_value()
    assert json.loads(backup)["format"]=="find-store/1" and "dummy_token" not in backup
    assert "local-only-passphrase" not in backup
    page.reload()
    expect(page.locator("summary").filter(has_text="个人 Token")).to_contain_text("未配置")
    print("GitHub adapters, local notes, session key, delta and rollback passed")
    page.close()


def overview(browser, url):
    import base64
    page = browser.new_page(viewport={"width": 320, "height": 675})
    page.add_init_script("localStorage.setItem('catalogCheck',Date.now())")
    calls = []
    def intercept(route):
        calls.append(route.request.url)
        if calls[-1].endswith("/readme"):
            md = "## 功能\n- 在同一局域网内传送照片和文件。\n~~~\n这段测试代码不应出现。\n~~~\n<img src='https://other.invalid/a'>"
            payload = dict(content=base64.b64encode(md.encode()).decode(), encoding="base64")
        else:
            payload = dict(private=False, node_id="R_kgDOIoAhgw", created_at="2022-12-16",
                           pushed_at="2026-01-02T12:00:00Z", updated_at="2026-01-03")
        route.fulfill(json=payload, headers={"Access-Control-Allow-Origin": "*"})
    page.route("https://**/*", lambda r:r.abort())
    page.route("https://api.github.com/**", intercept)
    page.goto(url + "/#app/localsend/localsend")
    expect(page.locator(".projectDates")).to_contain_text("2022-12-16", timeout=20000)
    assert not calls, calls
    page.get_by_text("联网核对",exact=True).click()
    expect(page.locator(".projectDates")).to_contain_text("2026-01-02")
    expect(page.locator(".timelineFoot")).to_contain_text("2026-01-03")
    page.get_by_text("读取 GitHub 说明",exact=True).click()
    expect(page.locator(".readmeExcerpts li")).to_have_count(1)
    page.reload()
    expect(page.locator(".projectDates")).to_contain_text("2026-01-02",timeout=20000)
    expect(page.locator(".readmeExcerpts")).to_contain_text("传送照片和文件")
    assert len(calls)==2, calls
    page.close()
    print("Project timeline and README offline cache passed")


def store_update(browser):
    from urllib.parse import urlparse
    for android in (True, False):
        origin = "https://appassets.androidplatform.net" if android else "https://app.findstore.invalid"
        agent = "Android FindAndroid/2 arm64-v8a" if android else "Win64 FindWindows/1 X64"
        page = browser.new_page(user_agent=agent, viewport={"width": 360, "height": 800})
        page.add_init_script("""
            window.calls=[]; window.jobs={};
            localStorage.autoCatalog="false";
            function enqueue(msg) {
                calls.push(msg);
                jobs[msg.digest.slice(7)]="下载中 45%";
            }
            window.prompt=(op,data)=>{
                if(op==="FindStore:theme"){window.barTheme=data;return "ok"}
                if(op==="FindStore:tasks")return JSON.stringify(jobs);
                if(op==="FindStore:update"){enqueue(JSON.parse(data));return "ok"}
                return "";
            };
            if(navigator.userAgent.includes("FindWindows")){
                Object.defineProperty(navigator,"platform",{value:"Win32"});
                window.chrome ??= {};
                const bridge=window.chrome.webview=new EventTarget();
                bridge.postMessage=msg=>{
                    if(msg.selfUpdate)enqueue(msg);
                    if(msg.transfer==="pause") jobs[msg.key]="已暂停";
                    const data=msg.vault?{id:msg.id,value:""}:{transfers:{...jobs}};
                    bridge.dispatchEvent(new MessageEvent("message",{data}));
                }
            }
        """)
        page.route("**/*", lambda r: r.abort())
        page.route(origin + "/**", lambda r: r.fulfill(path=PACK / (urlparse(r.request.url).path.lstrip("/") or "index.html")))
        name = "FindStore-999.0-" + ("Android.apk" if android else "Windows-x64.zip")
        url = "https://github.com/sy220284/find-store/releases/download/v999.0/" + name
        asset = dict(name=name, browser_download_url=url, size=123, state="uploaded")
        page.route("https://api.github.com/repos/sy220284/find-store/releases/latest",
                   lambda r: r.fulfill(json={"tag_name":"v999.0","assets":[asset]},
                                       headers={"Access-Control-Allow-Origin":"*"}))
        page.goto(origin + "/")
        if android:
            expect(page.locator(".discoverHeader .mobBrand")).to_be_visible()
            expect(page.locator(".card").first).to_be_visible(timeout=15000)
            page.emulate_media(color_scheme="dark")
            page.wait_for_function("window.barTheme === 'dark'")
            assert page.locator(".tasks").evaluate("n=>n.scrollWidth<=n.clientWidth")
            # Both surfaces must reach the dark palette after the theme transition.
            page.wait_for_function("""() => ['.tasks button', '.card'].every(selector =>
                getComputedStyle(document.querySelector(selector)).backgroundColor === 'rgb(28, 36, 53)'
            )""", timeout=5000)
            page.locator(".moreNeeds").click()
            expect(page.locator(".fastLanes")).to_be_visible()
            page.locator(".cardmain").first.click()
            expect(page.locator('.detailBar [aria-label="分享"] svg')).to_be_visible()
            page.locator('dialog [aria-label="关闭"]').click()
            page.emulate_media(color_scheme="light")
            page.wait_for_function("window.barTheme === 'light'")
        page.locator(".user").click()
        check = page.get_by_role("button", name="检查更新", exact=True)
        check.click()
        expect(page.get_by_text("无法核实安装包",exact=False)).to_be_visible()
        assert not page.evaluate("calls")
        asset["digest"]="sha256:"+"a"*64
        asset["browser_download_url"] = url.replace("sy220284", "other")
        check.click()
        expect(check).to_be_enabled()
        assert not page.evaluate("calls")
        asset["browser_download_url"] = url
        check.click()
        expect(page.get_by_text("下载中 45%",exact=True)).to_be_visible()
        check.click()
        expect(check).to_be_enabled()
        assert page.evaluate("calls") == [dict(selfUpdate=True,url=url,digest=asset["digest"],size=123)]
        if not android:
            page.locator(".transfer").get_by_text("暂停").click()
            expect(page.get_by_text("已暂停",exact=True)).to_be_visible()
        page.evaluate("jobs['a'.repeat(64)]='待安装';location.hash='downloads'")
        expect(page.get_by_text("按本机目录批量比对", exact=False)).to_be_visible()
        if not android:
            page.evaluate("chrome.webview.postMessage({transfer:'list'})")
        expect(page.locator(".transfer").get_by_text("安装" if android else "显示更新包",exact=True)).to_be_visible()
        page.close()


def run(test):
    import subprocess,sys
    subprocess.run([sys.executable,"-m","scripts.coverage"],cwd=ROOT,check=True)
    http.server.ThreadingHTTPServer.request_queue_size = 128
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Static, directory=str(PACK))
    )
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
            for width in [1400, 1024, 768, 430, 390, 360, 320]:
                test(width, b, url)
            scenarios(b, url)
            overview(b, url)
            integrations(b, url)
            store_update(b)
            b.close()
    finally:
        server.shutdown()
        server.server_close()
