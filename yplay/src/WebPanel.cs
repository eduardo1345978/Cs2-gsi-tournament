// ============================================================================
//  WebPanel.cs — MALÝ WEBOVÝ SERVER V PLUGINE
//
//  Prehliadač sa pripojí cez TCP a pošle textovú požiadavku, napr.:
//      GET /api/state HTTP/1.1
//      X-Fun-Key: heslo
//  My ju prečítame, rozhodneme podľa cesty (/, /api/state, /api/akcia)
//  a pošleme späť odpoveď (HTML stránku alebo JSON). Presne takto
//  funguje každý web — len my si to píšeme sami, bez knižníc.
// ============================================================================
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Text.Json;

namespace FunServer;

public class WebPanel
{
    private readonly int _port;
    private readonly string _password;
    private readonly FunServerPlugin _plugin;
    private TcpListener? _listener;
    private CancellationTokenSource? _cts;
    private readonly byte[] _indexHtml;
    private readonly string _joinHtml;

    public WebPanel(int port, string password, FunServerPlugin plugin)
    {
        _port = port;
        _password = password;
        _plugin = plugin;
        _indexHtml = LoadResource("index.html");
        _joinHtml = System.Text.Encoding.UTF8.GetString(LoadResource("join.html"));
    }

    /// index.html je "zabalený" priamo v DLL (EmbeddedResource v .csproj).
    private static byte[] LoadResource(string file)
    {
        var asm = Assembly.GetExecutingAssembly();
        var name = asm.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith(file));
        if (name == null) return Encoding.UTF8.GetBytes($"<h1>Chýba {file}</h1>");
        using var s = asm.GetManifestResourceStream(name)!;
        using var ms = new MemoryStream();
        s.CopyTo(ms);
        return ms.ToArray();
    }

    public void Start()
    {
        _cts = new CancellationTokenSource();
        try
        {
            _listener = new TcpListener(IPAddress.Any, _port);
            _listener.Start();
        }
        catch (Exception e)
        {
            Console.WriteLine($"[Yplay] Panel sa nepodarilo spustiť na porte {_port}: {e.Message}");
            return;
        }
        _ = Task.Run(() => AcceptLoop(_cts.Token));
    }

    public void Stop()
    {
        _cts?.Cancel();
        try { _listener?.Stop(); } catch { }
    }

    private async Task AcceptLoop(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await _listener!.AcceptTcpClientAsync(ct); }
            catch { break; }
            _ = Task.Run(() => HandleClient(client), ct);
        }
    }

    private async Task HandleClient(TcpClient client)
    {
        using var _ = client;
        client.ReceiveTimeout = 5000;
        try
        {
            var stream = client.GetStream();
            var (method, path, headers, body) = await ReadRequest(stream);
            if (method == null) return;

            // statická stránka (bez hesla — heslo sa zadáva v nej)
            if (method == "GET" && (path == "/" || path == "/index.html"))
            {
                await Send(stream, 200, "text/html; charset=utf-8", _indexHtml);
                return;
            }
            // stránka lobby pre kamarátov (bez hesla panela, bez fun nastavení)
            if (method == "GET" && path == "/join")
            {
                await Send(stream, 200, "text/html; charset=utf-8", Encoding.UTF8.GetBytes(_joinHtml));
                return;
            }
            if (method == "GET" && path == "/public")
            {
                await SendJson(stream, 200, _plugin.PublicJson);
                return;
            }
            if (!path.StartsWith("/api/"))
            {
                await Send(stream, 404, "text/plain", "nie je tu nič"u8.ToArray());
                return;
            }

            // všetko pod /api/ vyžaduje heslo
            if (headers.GetValueOrDefault("x-fun-key") != _password)
            {
                await Task.Delay(400); // spomalí hádanie hesla
                await SendJson(stream, 401, "{\"error\":\"zlé heslo\"}");
                return;
            }

            if (method == "GET" && path == "/api/state")
            {
                await SendJson(stream, 200, _plugin.StateJson);
                return;
            }
            if (method == "POST")
            {
                var action = path["/api/".Length..];
                using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                var el = doc.RootElement.Clone();
                var work = _plugin.RunOnMain(() => _plugin.HandleApi(action, el));
                // ak hra práve nebeží (napr. mení mapu), nečakáme donekonečna
                var done = await Task.WhenAny(work, Task.Delay(3000));
                await SendJson(stream, 200, done == work ? work.Result : "{\"error\":\"server neodpovedá\"}");
                return;
            }
            await SendJson(stream, 405, "{\"error\":\"nepodporované\"}");
        }
        catch (Exception e)
        {
            Console.WriteLine($"[Yplay] chyba panela: {e.Message}");
        }
    }

    private static string Html(string s) => System.Net.WebUtility.HtmlEncode(s);

    // ---------------------------------------------------- čítanie požiadavky
    private static async Task<(string? method, string path, Dictionary<string, string> headers, string body)>
        ReadRequest(NetworkStream stream)
    {
        var buffer = new List<byte>();
        var tmp = new byte[4096];
        int headerEnd = -1;
        while (headerEnd < 0)
        {
            int n = await stream.ReadAsync(tmp);
            if (n <= 0) return (null, "", new(), "");
            buffer.AddRange(tmp.AsSpan(0, n).ToArray());
            headerEnd = IndexOf(buffer, "\r\n\r\n"u8.ToArray());
            if (buffer.Count > 64 * 1024) return (null, "", new(), "");
        }

        var headText = Encoding.UTF8.GetString(buffer.GetRange(0, headerEnd).ToArray());
        var lines = headText.Split("\r\n");
        var first = lines[0].Split(' ');
        if (first.Length < 2) return (null, "", new(), "");
        var headers = new Dictionary<string, string>();
        foreach (var line in lines.Skip(1))
        {
            int i = line.IndexOf(':');
            if (i > 0) headers[line[..i].Trim().ToLowerInvariant()] = line[(i + 1)..].Trim();
        }

        int len = int.TryParse(headers.GetValueOrDefault("content-length"), out var l) ? Math.Min(l, 256 * 1024) : 0;
        var bodyBytes = buffer.Skip(headerEnd + 4).ToList();
        while (bodyBytes.Count < len)
        {
            int n = await stream.ReadAsync(tmp);
            if (n <= 0) break;
            bodyBytes.AddRange(tmp.AsSpan(0, n).ToArray());
        }
        var path = first[1].Split('?')[0];
        return (first[0], path, headers, Encoding.UTF8.GetString(bodyBytes.Take(len).ToArray()));
    }

    private static int IndexOf(List<byte> data, byte[] pattern)
    {
        for (int i = 0; i <= data.Count - pattern.Length; i++)
        {
            bool ok = true;
            for (int j = 0; j < pattern.Length && ok; j++) ok = data[i + j] == pattern[j];
            if (ok) return i;
        }
        return -1;
    }

    // ------------------------------------------------------ posielanie odpovede
    private static Task SendJson(NetworkStream s, int code, string json) =>
        Send(s, code, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));

    private static async Task Send(NetworkStream s, int code, string type, byte[] body)
    {
        var status = code switch { 200 => "OK", 401 => "Unauthorized", 404 => "Not Found", _ => "Error" };
        var head = $"HTTP/1.1 {code} {status}\r\nContent-Type: {type}\r\nContent-Length: {body.Length}\r\n" +
                   "Cache-Control: no-store\r\nConnection: close\r\n\r\n";
        await s.WriteAsync(Encoding.UTF8.GetBytes(head));
        await s.WriteAsync(body);
    }
}
