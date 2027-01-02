using System.Linq;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace FindStore;

static class Program
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        // Live instances share the LocalAppData transfer files; only one can own them.
        var smoke = Environment.GetEnvironmentVariable("FIND_STORE_CI") == "1";
        using var mutex = new System.Threading.Mutex(true,
            @"Local\FindStore-TransferOwner-" + (smoke ? "smoke" : "live"), out var acquired);
        if (!acquired) {
            MessageBox.Show("Find Store 已经在运行。");
            return;
        }
        try { Application.Run(new Store()); }
        finally { mutex.ReleaseMutex(); }
    }
}

sealed partial class Store : Form
{
    readonly WebView2 view = new() { Dock = DockStyle.Fill };
    readonly string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FindStore");
    readonly Uri origin = new("https://app.findstore.invalid/");

    readonly bool smoke = Environment.GetEnvironmentVariable("FIND_STORE_CI") == "1";
    public Store()
    {
        if (smoke) folder = Directory.CreateTempSubdirectory("FindStoreSmoke-").FullName;
        Text = "Find Store";
        ClientSize = new Size(1280, 860);
        Controls.Add(view);
        Shown += async (_, _) =>
        {
            try
            {
                Directory.CreateDirectory(folder);
                var assets = Path.Combine(AppContext.BaseDirectory, "store");
                if (!File.Exists(Path.Combine(assets, "index.html")))
                    throw new InvalidOperationException("请完整解压 Find Store 后再运行。");
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(folder, "web"));
                await view.EnsureCoreWebView2Async(env);
                var core = view.CoreWebView2;
                core.SetVirtualHostNameToFolderMapping(origin.Host, assets, CoreWebView2HostResourceAccessKind.Deny);
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.UserAgent += " FindWindows/1 " + RuntimeInformation.OSArchitecture;
                core.NavigationStarting += (_, e) =>
                {
                    if (Owns(e.Uri)) return;
                    e.Cancel = true;
                    if (e.IsUserInitiated) External(e.Uri);
                };
                core.NewWindowRequested += (_, e) =>
                {
                    e.Handled = true;
                    if (e.IsUserInitiated) External(e.Uri);
                };
                core.WebMessageReceived += async (_, e) =>
                {
                    if (!Owns(e.Source)) return;
                    using var envelope = JsonDocument.Parse(e.WebMessageAsJson);
                    var msg = envelope.RootElement;
                    if (msg.ValueKind != JsonValueKind.Object) return;
                    if(msg.TryGetProperty("api",out var requestFlag) && msg.TryGetProperty("id",out var requestId)){
                        try {
                            var payload=await SendGitHub(msg,requestId);
                            if(Owns(core.Source)) core.PostWebMessageAsJson(payload);
                        }catch(Exception){ if(Owns(core.Source)) core.PostWebMessageAsJson(JsonSerializer.Serialize(new {id=requestId})); }
                        return;
                    }
                    if (msg.TryGetProperty("vault", out var vault) && msg.TryGetProperty("id", out var id))
                    {
                        string? value = null;
                        try
                        {
                            var file = Path.Combine(folder, "github.bin");
                            var scope = DataProtectionScope.CurrentUser;
                            if (msg.TryGetProperty("value", out var field))
                            {
                                var key = field.GetString()!;
                                if (key.Length == 0) File.Delete(file);
                                else if (key.Length <= 256) {
                                    File.WriteAllBytes(file+".tmp", ProtectedData.Protect(System.Text.Encoding.UTF8.GetBytes(key),null,scope));
                                    File.Move(file+".tmp",file,true);
                                }
                                value = "";
                            }
                            else value = File.Exists(file) ? "@device" : "";
                        }
                        catch (Exception) { value = null; }
                        core.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, value }));
                        return;
                    }
                    try { await TransferMessage(msg); }
                    catch (Exception ex) { MessageBox.Show("任务未完成：" + ex.Message); }
                };
                view.Source = new Uri(origin, "index.html");
                if (smoke)
                {
                    await Verify(core, "document.querySelectorAll('.card').length===9", "home");
                    await core.ExecuteScriptAsync("location.hash='search?q='+encodeURIComponent('手机电脑互传文件')");
                    await Verify(core, "!!document.querySelector('.refine') && !!document.querySelector('.card .why') && document.querySelector('.cardmain')?.innerText.includes('LocalSend')", "search");
                    await core.ExecuteScriptAsync("document.querySelector('.cardmain').click()");
                    await Verify(core, "document.querySelector('dialog')?.innerText.includes('LocalSend')", "detail");
                    await core.ExecuteScriptAsync("document.querySelector('dialog').dispatchEvent(new Event('cancel')); location.hash='settings'");
                    const string label = "document.querySelector('input[name=pat]')?.closest('details').querySelector('summary').textContent";
                    await Verify(core, label + "?.includes('未配置')", "settings");
                    await core.ExecuteScriptAsync("""
                        (() => {
                          const previous = window.fetch;
                          window.fetch = async (url, opts) => {
                            if (!String(url).startsWith('https://api.github.com/')) return previous(url, opts);
                            if (opts.headers.Authorization !== 'Bearer synthetic_fixture_only') throw Error('fixture mismatch');
                            return new Response(JSON.stringify({login:'fixture', resources:{}}), {status:200});
                          };
                          const input = document.querySelector('input[name=pat]');
                          input.closest('details').open = true;
                          input.value = 'synthetic_fixture_only';
                          input.form.requestSubmit();
                        })()
                        """);
                    await Verify(core, label + "?.includes('fixture')", "connected");
                    var credential = Path.Combine(folder, "github.bin");
                    if (!File.Exists(credential)) throw new InvalidOperationException("未保存凭据");
                    core.Reload();
                    await Verify(core, label + "?.includes('待验证')", "restored");
                    await core.ExecuteScriptAsync("document.querySelector('input[name=pat]').form.querySelector('button[type=button]').click()");
                    await Verify(core, label + "?.includes('未配置')", "removed");
                    if (File.Exists(credential)) throw new InvalidOperationException("未移除凭据");
                    Close();
                }
            }
            catch (Exception ex)
            {
                if (smoke) { File.WriteAllText("smoke-error.txt", ex.ToString()); Environment.ExitCode = 1; }
                else MessageBox.Show(ex.Message);
                Close();
            }
        };
    }
    static async Task Verify(CoreWebView2 core, string condition, string name)
    {
        for (int i = 0; i < 80; i++)
        {
            await Task.Delay(500);
            if (await core.ExecuteScriptAsync(condition) != "true") continue;
            await Task.Delay(500);
            await using var screenshot = File.Create(name + ".png");
            await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, screenshot);
            return;
        }
        throw new TimeoutException(name + " " + await core.ExecuteScriptAsync("document.body.innerText.slice(0,400)"));
    }

    bool Owns(string s) => Uri.TryCreate(s, UriKind.Absolute, out var u) && u.GetLeftPart(UriPartial.Authority) == origin?.GetLeftPart(UriPartial.Authority);
    async Task<string> SendGitHub(JsonElement msg, JsonElement id)
    {
        var path=msg.GetProperty("path").GetString()!;
        if(path.Length>4096 || !Regex.IsMatch(path,@"\A/(?:user|rate_limit|repos/[\w.-]+/[\w.-]+(?:/(?:readme|releases/latest|issues))?|search/repositories|users/[\w-]+/starred)(?:\?[^#\s\\]*)?\z")
            || path.Split('?')[0].Split('/').Any(p=>p is "." or "..")) throw new InvalidDataException();
        var bytes=ProtectedData.Unprotect(File.ReadAllBytes(Path.Combine(folder,"github.bin")),null,DataProtectionScope.CurrentUser);
        using var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){
            Timeout=TimeSpan.FromSeconds(20),MaxResponseContentBufferSize=5000000};
        http.DefaultRequestHeaders.Add("Authorization","Bearer "+System.Text.Encoding.UTF8.GetString(bytes));
        http.DefaultRequestHeaders.Add("User-Agent","FindStore-Windows");
        http.DefaultRequestHeaders.Add("Accept","application/vnd.github+json");
        var validators=msg.GetProperty("headers");
        foreach(var name in new[]{"If-Modified-Since","If-None-Match"})
            if(validators.TryGetProperty(name,out var header)) http.DefaultRequestHeaders.Add(name,header.GetString());
        using var response=await http.GetAsync("https://api.github.com"+path);
        var headers=new Dictionary<string,string>();
        foreach(var name in new[]{"ETag","Last-Modified","Retry-After","X-RateLimit-Reset","X-RateLimit-Limit","X-RateLimit-Remaining"})
            if(response.Headers.TryGetValues(name,out var values)||response.Content.Headers.TryGetValues(name,out values))
                headers[name]=values.First();
        var status=(int)response.StatusCode;
        var body=status==200 ? await response.Content.ReadAsStringAsync() : "";
        return JsonSerializer.Serialize(new {id,status,headers,body});
    }
    static void External(string s)
    {
        if (Uri.TryCreate(s, UriKind.Absolute, out var url) && url.Scheme == "https")
            Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
    }
}
