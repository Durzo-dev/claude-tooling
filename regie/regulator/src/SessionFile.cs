// What a conversation asks of the regulator: one small JSON file per
// conversation, written by the `set` command and read by the regulator.
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

public sealed class SessionFile
{
    static readonly Regex IdPattern = new Regex("^[A-Za-z0-9_-]{1,64}$");

    public readonly string Id;
    public readonly int Pid;
    public readonly int Score;
    // Creation time of the process (FILETIME): a process id reused by another
    // program after the conversation ended is never taken for it.
    public readonly long Born;

    // Refuses an invalid id, process id, score or birth: nothing invalid is ever written.
    public SessionFile(string id, int pid, int score, long born)
    {
        if (id == null || !IdPattern.IsMatch(id)) throw new ArgumentException("session id must be 1 to 64 letters, digits, - or _, got '" + id + "'");
        if (pid <= 0) throw new ArgumentException("process id must be positive, got " + pid);
        if (!Policy.IsValidScore(score)) throw new ArgumentException("score must be 1 to 10, got " + score);
        if (born <= 0) throw new ArgumentException("process creation time must be positive, got " + born);
        Id = id; Pid = pid; Score = score; Born = born;
    }

    public static bool IsValidId(string id)
    {
        return id != null && IdPattern.IsMatch(id);
    }

    public string ToJson()
    {
        Dictionary<string, object> map = new Dictionary<string, object>();
        map["pid"] = Pid;
        map["score"] = Score;
        map["born"] = Born;
        return new JavaScriptSerializer().Serialize(map);
    }

    public static SessionFile Parse(string id, string json)
    {
        Dictionary<string, object> map;
        try { map = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json); }
        catch (Exception e) { throw new ArgumentException("not JSON: " + e.Message); }
        if (map == null || !map.ContainsKey("pid") || !map.ContainsKey("score") || !map.ContainsKey("born"))
            throw new ArgumentException("pid, score and born are required");
        if (!(map["pid"] is int) || !(map["score"] is int)) throw new ArgumentException("pid and score must be integers");
        long born;
        if (map["born"] is long) born = (long)map["born"];
        else if (map["born"] is int) born = (int)map["born"];
        else throw new ArgumentException("born must be an integer");
        return new SessionFile(id, (int)map["pid"], (int)map["score"], born);
    }
}
