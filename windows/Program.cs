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
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new Store(args.FirstOrDefault()));
    }
}

sealed class Store : Form
{
    readonly WebView2 view = new() { Dock = DockStyle.Fill };
    readonly string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FindStore");
    Uri? origin;
    bool busy;
    public Store(string? address)
    {
        Text = "Find Store";
        ClientSize = new Size(1280, 860);
        Controls.Add(view);
        Shown += async (_, _) =>
        {
            try
            {
                Directory.CreateDirectory(folder);
                var config = Path.Combine(folder, "origin.txt");
                address ??= File.Exists(config) ? File.ReadAllText(config).Trim() : "";
                if (string.IsNullOrEmpty(address) || (ModifierKeys & Keys.Shift) != 0)
                    address = Microsoft.VisualBasic.Interaction.InputBox("填写自己部署或信任的 Find Store HTTPS 地址", Text, address);
                if (!Uri.TryCreate(address, UriKind.Absolute, out origin) || origin.Scheme != "https" ||
                    origin.UserInfo.Length != 0 || origin.PathAndQuery != "/" || origin.Fragment.Length != 0)
                    throw new InvalidOperationException("请输入有效的 HTTPS 服务根地址。");
                File.WriteAllText(config, origin.AbsoluteUri);
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(folder, "web"));
                await view.EnsureCoreWebView2Async(env);
                var core = view.CoreWebView2;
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
                    if (!Owns(e.Source) || busy) return;
                    try
                    {
                        busy = true;
                        using var data = JsonDocument.Parse(e.WebMessageAsJson);
                        var url = data.RootElement.GetProperty("url").GetString()!;
                        var digest = data.RootElement.GetProperty("digest").GetString()!;
                        await Download(url, digest);
                    }
                    catch (Exception ex) { MessageBox.Show("未启动安装：" + ex.Message); }
                    finally { busy = false; Text = "Find Store"; }
                };
                view.Source = origin;
            }
            catch (Exception ex) { MessageBox.Show(ex.Message); Close(); }
        };
    }
    bool Owns(string s) => Uri.TryCreate(s, UriKind.Absolute, out var u) && u.GetLeftPart(UriPartial.Authority) == origin?.GetLeftPart(UriPartial.Authority);
    static void External(string s)
    {
        if (Uri.TryCreate(s, UriKind.Absolute, out var url) && url.Scheme == "https")
            Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
    }
    async Task Download(string url, string digest)
    {
        if (!Regex.IsMatch(url, @"\Ahttps://github\.com/[\w.-]+/[\w.-]+/releases/download/[\w%+.-]+/[\w%+.-]+\.(exe|msi)\z", RegexOptions.IgnoreCase) ||
            !Regex.IsMatch(digest, @"\Asha256:[a-f0-9]{64}\z"))
            throw new InvalidDataException("无效的下载地址或校验值");
        if (MessageBox.Show(url, "请确认 GitHub 发布者和下载文件", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false });
        http.DefaultRequestHeaders.UserAgent.ParseAdd("FindStore/1.0");
        Uri uri = new(url);
        var target = Path.Combine(folder, Guid.NewGuid().ToString("N") + Path.GetExtension(uri.AbsolutePath));
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(15));
            for (int step = 0; step < 4; step++)
            {
                if (uri.Scheme != "https" || uri.Host is not ("github.com" or "release-assets.githubusercontent.com" or "objects.githubusercontent.com"))
                    throw new InvalidDataException("下载来源不匹配");
                using var response = await http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
                if ((int)response.StatusCode is >= 300 and < 400 && response.Headers.Location != null)
                {
                    uri = new Uri(uri, response.Headers.Location);
                    continue;
                }
                response.EnsureSuccessStatusCode();
                using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                await using var input = await response.Content.ReadAsStreamAsync(timeout.Token);
                await using (var output = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    var buf = new byte[131072];
                    int n;
                    while ((n = await input.ReadAsync(buf, timeout.Token)) > 0)
                    {
                        if (output.Position + n > 2147483648L) throw new InvalidDataException("文件超过 2 GB");
                        hash.AppendData(buf, 0, n);
                        await output.WriteAsync(buf.AsMemory(0, n), timeout.Token);
                        Text = $"正在下载 {output.Position / 1048576} MB · Find Store";
                    }
                }
                if (!Convert.ToHexString(hash.GetHashAndReset()).Equals(digest[7..], StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("SHA-256 不一致");
                File.WriteAllText(target + ":Zone.Identifier", "[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=" + url);
                if (MessageBox.Show("SHA-256 校验通过。请在系统中继续核对发布者签名。\n" + url,
                    "要打开安装程序吗？", MessageBoxButtons.YesNo) == DialogResult.Yes)
                    Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
                else File.Delete(target);
                return;
            }
            throw new InvalidDataException("重定向过多");
        }
        catch { if (File.Exists(target)) File.Delete(target); throw; }
    }
}
