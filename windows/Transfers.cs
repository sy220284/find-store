using System.Diagnostics;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace FindStore;

sealed partial class Store
{
    sealed class Job(string url, string key, string directory)
    {
        public readonly string Url = url;
        public readonly string Key = key;
        public readonly string Part = Path.Combine(directory, key + ".part");
        public readonly string Target = Path.Combine(directory, key + Path.GetExtension(new Uri(url).AbsolutePath));
        public long Expected;
        public string State = "排队中";
        public CancellationTokenSource? Stop;
        public bool Remove;
    }

    readonly Dictionary<string,Job> transfers = new();
    readonly SemaphoreSlim slots = new(2);
    static readonly HttpClient downloads = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        { Timeout = Timeout.InfiniteTimeSpan };

    static Version? UpdateZipVersion(string url)
    {
        var match = Regex.Match(url, @"\Ahttps://github\.com/sy220284/find-store/releases/download/v([1-9]\d{0,5}\.\d)/FindStore-\1-Windows-x64\.zip\z");
        return match.Success && Version.TryParse(match.Groups[1].Value, out var version) ? version : null;
    }

    static bool UpdateZip(string url)
    {
        var version = UpdateZipVersion(url);
        return version != null && version > typeof(Store).Assembly.GetName().Version
            && System.Runtime.InteropServices.RuntimeInformation.OSArchitecture == System.Runtime.InteropServices.Architecture.X64;
    }

    void RestoreTransfers()
    {
        foreach (var path in Directory.EnumerateFiles(folder,"*.transfer"))
        {
            try
            {
                var key = Path.GetFileNameWithoutExtension(path);
                if (!Regex.IsMatch(key, @"\A[a-f0-9]{64}\z") || transfers.ContainsKey(key) ||
                    new FileInfo(path).Length > 4096) continue;
                var lines = File.ReadAllLines(path);
                if (lines.Length == 0) continue;
                var url = lines[0];
                long expected = 0;
                if (lines.Length > 1) long.TryParse(lines[1],out expected);
                if (!Allowed(url) && UpdateZipVersion(url) == null) continue;
                var item = new Job(url, key, folder) { Expected = expected >= 0 ? expected : 0 };
                item.State = UpdateZipVersion(url) != null && !UpdateZip(url) ? "旧更新包 · 可清理" : (File.Exists(item.Target) ? (UpdateZip(url) ? "待安装" : "安装程序已保存 · 结果待确认") : "已暂停");
                transfers.Add(key,item);
            }
            catch (IOException) { /* Busy or interrupted metadata file. */ }
        }
    }

    void Remove(Job item)
    {
        File.Delete(item.Part);
        File.Delete(item.Target);
        File.Delete(Path.Combine(folder,item.Key+".transfer"));
        item.State = "已取消";
    }

    void Publish()
    {
        if (!IsDisposed && view.CoreWebView2 is { } core && Owns(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new {
                transfers = transfers.ToDictionary(pair => pair.Key, pair => pair.Value.State)
            }));
    }

    static bool Allowed(string url) =>
        Regex.IsMatch(url, @"\Ahttps://github\.com/[\w.-]+/[\w.-]+/releases/download/[\w%+.-]+/[\w%+.-]+\.(exe|msi)\z", RegexOptions.IgnoreCase)
        && Uri.TryCreate(url, UriKind.Absolute, out var parsed)
        && parsed.AbsolutePath.Split('/').Length == 7
        && !Regex.IsMatch(url, "%(2f|5c|2e)", RegexOptions.IgnoreCase);

    async Task TransferMessage(JsonElement msg)
    {
        if (msg.TryGetProperty("transfer", out var op))
        {
            var action = op.GetString();
            if (action == "list") { RestoreTransfers(); Publish(); return; }
            if (!transfers.TryGetValue(msg.GetProperty("key").GetString() ?? "", out var item)) return;
            if (action == "resume" && item.Stop == null && item.State is "已暂停" or "下载失败" or "校验失败" or "已取消")
                await Fetch(item);
            else if (action == "pause" && item.Stop != null) item.Stop.Cancel();
            else if (action == "cancel")
            {
                item.Remove = true;
                if (item.Stop != null) item.Stop.Cancel();
                else { Remove(item); Publish(); }
            }
            else if (action == "install" && item.Stop == null && item.State is "待安装" or "安装已取消" or "安装失败")
                await Install(item);
            return;
        }
        var url = msg.GetProperty("url").GetString() ?? "";
        var digest = msg.GetProperty("digest").GetString() ?? "";
        var update = msg.TryGetProperty("selfUpdate", out var flag) && flag.ValueKind == JsonValueKind.True;
        var expected = update ? msg.GetProperty("size").GetInt64() : 0;
        if ((update ? !UpdateZip(url) || expected <= 0 || expected > 1500000000 : !Allowed(url)) || !Regex.IsMatch(digest, @"\Asha256:[a-f0-9]{64}\z"))
            throw new InvalidDataException("无效的下载地址或校验值");
        var key = digest[7..];
        if (update) RestoreTransfers();
        if (transfers.TryGetValue(key, out var old) && (update || old.Stop != null)) { Publish(); return; }
        if (!update && MessageBox.Show(url, "请确认 GitHub 发布者和下载文件", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        if (!Owns(view.CoreWebView2.Source)) return;
        var job = new Job(url,key,folder) { Expected = expected };
        transfers[key] = job;
        if (!update) await view.CoreWebView2.ExecuteScriptAsync("dispatchEvent(new CustomEvent('downloadAccepted',{detail:'"+key+"'}))");
        await Fetch(job);
    }

    async Task Fetch(Job job)
    {
        using var stop = new CancellationTokenSource();
        File.WriteAllText(Path.Combine(folder,job.Key+".transfer"),job.Url+"\n"+job.Expected.ToString(System.Globalization.CultureInfo.InvariantCulture));
        job.Stop = stop;
        job.Remove = false;
        job.State = "排队中";
        Publish();
        bool occupied = false;
        try
        {
            await slots.WaitAsync(stop.Token);
            occupied = true;
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stop.Token);
            timeout.CancelAfter(TimeSpan.FromMinutes(30));
            await CopyAsset(job, timeout.Token);
            job.State = "正在校验";
            Publish();
            if (!await Verified(job,timeout.Token))
            {
                File.Delete(job.Part);
                job.State = "校验失败";
            }
            else
            {
                if (UpdateZip(job.Url))
                {
                    File.Move(job.Part,job.Target,true);
                    File.WriteAllText(job.Target + ":Zone.Identifier", "[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=" + job.Url);
                }
                job.State = "待安装";
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested) { job.State = "已暂停"; }
        catch (Exception) { job.State = "下载失败"; }
        finally
        {
            if (occupied) slots.Release();
            job.Stop = null;
            if (job.Remove) Remove(job);
            Publish();
        }
    }

    async Task CopyAsset(Job job, CancellationToken ct)
    {
        var uri = new Uri(job.Url);
        long offset = File.Exists(job.Part) ? new FileInfo(job.Part).Length : 0;
        for (int step = 0; step < 6; step++)
        {
            if (uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo != "" ||
                uri.Host is not ("github.com" or "release-assets.githubusercontent.com" or "objects.githubusercontent.com"))
                throw new InvalidDataException("下载来源不匹配");
            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            request.Headers.UserAgent.ParseAdd("FindStore/1.0");
            if (offset > 0) request.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(offset,null);
            using var response = await downloads.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,ct);
            if ((int)response.StatusCode is >= 300 and < 400 && response.Headers.Location != null)
            {
                uri = new Uri(uri,response.Headers.Location);
                continue;
            }
            if (response.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable && offset > 0)
            {
                if (await Verified(job,ct)) return;
                offset = 0;
                uri = new Uri(job.Url);
                continue;
            }
            response.EnsureSuccessStatusCode();
            bool append = response.StatusCode == HttpStatusCode.PartialContent;
            var headers = response.Content.Headers;
            if (append && headers.ContentRange?.From != offset) throw new InvalidDataException();
            if (!append) offset = 0;
            long? total = append ? headers.ContentRange?.Length : headers.ContentLength;
            if (total > 2147483648L || (job.Expected > 0 && total.HasValue && total != job.Expected)) throw new InvalidDataException();
            await using var input = await response.Content.ReadAsStreamAsync(ct);
            await using var output = new FileStream(job.Part,append ? FileMode.Append : FileMode.Create,FileAccess.Write,FileShare.None);
            var buffer = new byte[131072];
            var timer = Stopwatch.StartNew();
            var last = -500L;
            int n;
            while ((n = await input.ReadAsync(buffer,ct)) > 0)
            {
                if (output.Position+n > 2147483648L || (job.Expected > 0 && output.Position+n > job.Expected)) throw new InvalidDataException();
                await output.WriteAsync(buffer.AsMemory(0,n),ct);
                if (timer.ElapsedMilliseconds-last<500) continue;
                last = timer.ElapsedMilliseconds;
                var speed = (output.Position-offset)/Math.Max(0.1,timer.Elapsed.TotalSeconds);
                var remain = total.HasValue && speed>0 ? $" · 约 {Math.Max(0,(int)((total.Value-output.Position)/speed))} 秒" : "";
                job.State = $"下载中 {output.Position/1048576.0:F1} MB · {speed/1048576.0:F1} MB/s" + remain;
                Publish();
            }
            if (total.HasValue && total.Value != output.Position) throw new IOException();
            return;
        }
        throw new InvalidDataException("重定向过多");
    }

    static async Task<bool> Verified(Job job,CancellationToken ct, bool saved = false)
    {
        await using var file = File.OpenRead(saved ? job.Target : job.Part);
        if (job.Expected > 0 && file.Length != job.Expected) return false;
        return Convert.ToHexString(await SHA256.HashDataAsync(file,ct)).Equals(job.Key,StringComparison.OrdinalIgnoreCase);
    }

    async Task Install(Job job)
    {
        using var stop = new CancellationTokenSource();
        job.Stop = stop;
        try
        {
            if (UpdateZip(job.Url))
            {
                job.State = "正在校验";
                Publish();
                if (!File.Exists(job.Target) || !await Verified(job,stop.Token,true))
                {
                    File.Delete(job.Target);
                    job.State = "校验失败";
                    return;
                }
                stop.Token.ThrowIfCancellationRequested();
                Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{job.Target}\""));
                job.State = "待安装";
                return;
            }
            if (MessageBox.Show("请在系统中核对发布者签名。\n"+job.Url, "打开安装程序？", MessageBoxButtons.YesNo) != DialogResult.Yes)
            { job.State = "安装已取消"; return; }
            job.State = "正在校验";
            Publish();
            if (!await Verified(job,stop.Token)) { File.Delete(job.Part); job.State="校验失败"; return; }
            stop.Token.ThrowIfCancellationRequested();
            File.Move(job.Part,job.Target,true);
            File.WriteAllText(job.Target + ":Zone.Identifier", "[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=" + job.Url);
            if(Process.Start(new ProcessStartInfo(job.Target) { UseShellExecute = true })==null) throw new IOException();
            job.State = "已打开安装程序 · 结果待确认";
        }
        catch (Exception)
        {
            if (UpdateZip(job.Url)) { job.State = File.Exists(job.Target) ? "安装失败" : "下载失败"; return; }
            if (File.Exists(job.Target) && !File.Exists(job.Part)) File.Move(job.Target,job.Part);
            job.State = File.Exists(job.Part) ? "安装失败" : "下载失败";
        }
        finally
        {
            job.Stop = null;
            if (job.Remove) Remove(job);
            Publish();
        }
    }
}
