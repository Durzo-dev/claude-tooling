// Where the regulator keeps its files, and the names it gives to shared
// Windows objects. One home folder per regulator: tests use their own.
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;

public sealed class Store
{
    const long MaxLogBytes = 256 * 1024;

    public readonly string Home;
    public readonly string SessionsDir;
    public readonly string StatusPath;
    public readonly string LogPath;
    // The processes the regulator may freeze, written before it freezes them:
    // the guard resumes them all, in the job or not.
    public readonly string PausedPath;
    readonly string tag;

    public Store(string home)
    {
        Home = Path.GetFullPath(home);
        SessionsDir = Path.Combine(Home, "sessions");
        StatusPath = Path.Combine(Home, "status.json");
        LogPath = Path.Combine(Home, "regie.log");
        PausedPath = Path.Combine(Home, "paused.json");
        Directory.CreateDirectory(SessionsDir);
        using (SHA1 sha = SHA1.Create())
        {
            byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(Home.ToLowerInvariant()));
            tag = BitConverter.ToString(hash, 0, 4).Replace("-", "");
        }
    }

    // The repository's data folder (bin\..\..\data), not %LOCALAPPDATA%: the
    // Claude app is a packaged Windows app, and Windows redirects what its
    // processes (the mod, Claude's commands) write in AppData to a private
    // copy that the regulator, started outside the app, never sees.
    public static string DefaultHome()
    {
        string bin = Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location);
        return Path.GetFullPath(Path.Combine(bin, "..", "..", "data"));
    }

    public string MutexName { get { return "Local\\Regie-" + tag; } }
    public string JobName(string sessionId) { return "Local\\Regie-" + tag + "-" + sessionId; }

    public string SessionPath(string id) { return Path.Combine(SessionsDir, id + ".json"); }

    // Written beside, then moved over: a reader never sees half a file.
    public static void WriteAtomic(string path, string text)
    {
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        File.WriteAllText(temp, text, new UTF8Encoding(false));
        if (File.Exists(path)) File.Replace(temp, path, null);
        else File.Move(temp, path);
    }

    // Reads a file another process replaces now and then: the replacement
    // holds it for an instant, so a few tries. Null when it does not exist.
    public static string ReadWhileReplaced(string path)
    {
        for (int attempt = 0; ; attempt++)
        {
            try
            {
                using (FileStream s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (StreamReader r = new StreamReader(s))
                    return r.ReadToEnd();
            }
            catch (FileNotFoundException) { return null; }
            catch (IOException)
            {
                if (attempt >= 20) throw;
                System.Threading.Thread.Sleep(10);
            }
        }
    }

    // Valid session files; a broken or invalid one is told once through onInvalid.
    public List<SessionFile> ReadSessions(Action<string, string> onInvalid)
    {
        List<SessionFile> result = new List<SessionFile>();
        foreach (string path in Directory.GetFiles(SessionsDir, "*.json"))
        {
            string id = Path.GetFileNameWithoutExtension(path);
            try { result.Add(SessionFile.Parse(id, File.ReadAllText(path))); }
            catch (IOException) { }   // being replaced: read it next time
            catch (ArgumentException e) { onInvalid(id, e.Message); }
        }
        return result;
    }

    // process id -> creation time.
    public void WritePaused(Dictionary<int, long> processes)
    {
        List<object> list = new List<object>();
        foreach (KeyValuePair<int, long> p in processes)
        {
            Dictionary<string, object> one = new Dictionary<string, object>();
            one["pid"] = p.Key;
            one["born"] = p.Value;
            list.Add(one);
        }
        WriteAtomic(PausedPath, new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(list));
    }

    public Dictionary<int, long> ReadPaused()
    {
        Dictionary<int, long> result = new Dictionary<int, long>();
        string text = ReadWhileReplaced(PausedPath);
        if (text == null) return result;
        object[] list = new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<object[]>(text);
        foreach (object o in list ?? new object[0])
        {
            Dictionary<string, object> one = o as Dictionary<string, object>;
            if (one == null || !(one["pid"] is int)) continue;
            object born = one["born"];
            result[(int)one["pid"]] = born is long ? (long)born : born is int ? (int)born : 0;
        }
        return result;
    }

    public void Log(string line)
    {
        try
        {
            FileInfo info = new FileInfo(LogPath);
            if (info.Exists && info.Length > MaxLogBytes) File.Delete(LogPath);
            File.AppendAllText(LogPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " " + line + Environment.NewLine);
        }
        catch (IOException) { }
    }
}
