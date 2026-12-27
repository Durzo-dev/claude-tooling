// The regulator: one per home folder, outside every conversation's job. It
// puts each conversation's processes in a job, caps and shares the CPU,
// pauses GPU-heavy processes, and writes what it did to status.json.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Web.Script.Serialization;

public sealed class Regulator
{
    const int TickMs = 500;
    const int GpuEveryMs = 1000;

    sealed class Session
    {
        public string Id;
        public int Pid;
        public long Born;
        public int Score;
        public IntPtr Job;
        public IntPtr Root;            // waits on the conversation's own process
        public long LastCpu;
        public DateTime LastSample;
        public DateTime LastActive = DateTime.MinValue;
        public bool Active;
        public int Cap = -1;           // -1: never set
        public uint Priority;
        public readonly Dictionary<int, uint> PriorityBefore = new Dictionary<int, uint>();
        public readonly Dictionary<int, DateTime> GpuHeavySince = new Dictionary<int, DateTime>();
        public readonly HashSet<int> Paused = new HashSet<int>();
        public double CpuPercent;
        public DateTime MissingSince = DateTime.MaxValue;
    }

    readonly Store store;
    readonly TimeSpan linger;
    readonly Dictionary<string, Session> sessions = new Dictionary<string, Session>();
    readonly HashSet<string> toldInvalid = new HashSet<string>();
    readonly Pauser pauser = new Pauser();
    readonly int cores = Environment.ProcessorCount;
    readonly int selfPid = Process.GetCurrentProcess().Id;
    Dictionary<int, long> lastGpu = new Dictionary<int, long>();
    DateTime lastGpuAt = DateTime.MinValue;
    int guardPid;
    volatile bool stopping;

    // GPU counters, read on their own thread: the first read takes over a second.
    readonly object gpuGate = new object();
    Dictionary<int, long> gpuSample;
    DateTime gpuSampleAt = DateTime.MinValue;

    void ReadGpu()
    {
        while (!stopping)
        {
            try
            {
                Dictionary<int, long> sample = Native.GpuTimeByProcess();
                lock (gpuGate) { gpuSample = sample; gpuSampleAt = DateTime.UtcNow; }
            }
            catch (Exception e) { store.Log("GPU counters unreadable: " + e.Message); }
            Thread.Sleep(GpuEveryMs);
        }
    }

    public Regulator(Store store, TimeSpan linger)
    {
        this.store = store;
        this.linger = linger;
    }

    public void Run(string exePath)
    {
        // A few milliseconds of work per round, never behind the loads it brakes.
        Process.GetCurrentProcess().PriorityClass = ProcessPriorityClass.AboveNormal;
        guardPid = StartGuard(exePath);
        store.Log("regulator " + selfPid + " started, guard " + guardPid);
        DateTime lastBusy = DateTime.UtcNow;
        // A new score is applied at once, not at the next round.
        AutoResetEvent wake = new AutoResetEvent(false);
        FileSystemWatcher watcher = new FileSystemWatcher(store.SessionsDir, "*.json");
        watcher.Changed += (o, e) => wake.Set();
        watcher.Created += (o, e) => wake.Set();
        watcher.Deleted += (o, e) => wake.Set();
        watcher.Renamed += (o, e) => wake.Set();
        watcher.EnableRaisingEvents = true;
        Thread gpuReader = new Thread(ReadGpu) { IsBackground = true, Name = "gpu reader" };
        gpuReader.Start();
        try
        {
            while (true)
            {
                Sync();
                Measure();
                Apply();
                PauseGpuHeavy();
                WriteStatus();
                if (sessions.Count > 0) lastBusy = DateTime.UtcNow;
                else if (DateTime.UtcNow - lastBusy > linger) break;
                wake.WaitOne(TickMs);
            }
        }
        finally
        {
            watcher.Dispose();
            stopping = true;
            pauser.Stop();
            WritePausedIfChanged(new Dictionary<int, long>());
            foreach (Session s in sessions.Values.ToList()) Detach(s, "regulator stopping");
            WriteStatus();
            store.Log("regulator " + selfPid + " stopped");
        }
    }

    int StartGuard(string exePath)
    {
        ProcessStartInfo info = new ProcessStartInfo(exePath, "guard " + selfPid + " --home \"" + store.Home + "\"");
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        return Process.Start(info).Id;
    }

    // Session files -> attached conversations.
    void Sync()
    {
        List<SessionFile> files = store.ReadSessions((id, why) =>
        {
            if (toldInvalid.Add(id)) store.Log("ignored session file " + id + ": " + why);
        });
        HashSet<string> seen = new HashSet<string>();
        foreach (SessionFile f in files)
        {
            seen.Add(f.Id);
            toldInvalid.Remove(f.Id);
            Session s;
            if (sessions.TryGetValue(f.Id, out s) && (s.Pid != f.Pid || s.Born != f.Born)) { Detach(s, "process changed"); s = null; }
            if (s == null && !sessions.ContainsKey(f.Id)) s = Attach(f);
            if (s != null && s.Score != f.Score)
            {
                store.Log("session " + f.Id + " score " + s.Score + " -> " + f.Score);
                s.Score = f.Score;
            }
        }
        foreach (Session s in sessions.Values.ToList())
        {
            // A file being replaced is missing for an instant: only a file missing
            // for a while means the conversation was let go.
            if (Native.HasExited(s.Root))
            {
                Detach(s, "conversation ended");
                try { File.Delete(store.SessionPath(s.Id)); } catch (IOException) { }
            }
            else if (seen.Contains(s.Id)) s.MissingSince = DateTime.MaxValue;
            else if (s.MissingSince == DateTime.MaxValue) s.MissingSince = DateTime.UtcNow;
            else if ((DateTime.UtcNow - s.MissingSince).TotalSeconds >= 1) Detach(s, "session file removed");
        }
    }

    Session Attach(SessionFile f)
    {
        // Gone, or its id now names another program: the conversation ended
        // while no regulator ran. Its file goes.
        IntPtr root = Native.OpenForWait(f.Pid);
        if (root == IntPtr.Zero || Native.CreationTime(f.Pid) != f.Born)
        {
            if (root != IntPtr.Zero) Native.CloseHandle(root);
            store.Log("session " + f.Id + ": process " + f.Pid + " ended, file removed");
            try { File.Delete(store.SessionPath(f.Id)); } catch (IOException) { }
            return null;
        }
        Session s = new Session { Id = f.Id, Pid = f.Pid, Born = f.Born, Score = f.Score, Root = root };
        try
        {
            s.Job = Native.CreateJob(store.JobName(f.Id));
            Native.Assign(s.Job, f.Pid);
        }
        catch (Exception e)
        {
            store.Log("session " + f.Id + ": cannot put process " + f.Pid + " in a job: " + e.Message);
            if (s.Job != IntPtr.Zero) Native.CloseHandle(s.Job);
            Native.CloseHandle(root);
            toldInvalid.Add(f.Id);
            return null;
        }
        // Processes started before the attach do not follow their parent into the job.
        int moved = 0;
        foreach (int pid in Native.Descendants(f.Pid))
        {
            if (pid == selfPid || pid == guardPid) continue;
            try
            {
                Process p = Process.GetProcessById(pid);
                s.PriorityBefore[pid] = (uint)p.PriorityClass;
                Native.Assign(s.Job, pid);
                moved++;
            }
            catch (Exception e) { store.Log("session " + f.Id + ": process " + pid + " stays out: " + e.Message); }
        }
        s.LastCpu = Native.JobCpuTime(s.Job);
        s.LastSample = DateTime.UtcNow;
        sessions[f.Id] = s;
        store.Log("session " + f.Id + " attached: process " + f.Pid + " and " + moved + " running descendants, score " + f.Score);
        return s;
    }

    // Leaves no setting behind: no pause, no cap, no forced priority, and the
    // priority each process had before (normal for those started since).
    void Detach(Session s, string why)
    {
        sessions.Remove(s.Id);
        ApplyPauses();
        try
        {
            Native.SetHardCap(s.Job, 0);
            Native.SetJobPriority(s.Job, 0);
            foreach (int pid in Native.JobProcessIds(s.Job))
            {
                uint before;
                if (!s.PriorityBefore.TryGetValue(pid, out before)) before = Policy.PriorityNormal;
                Native.SetProcessPriority(pid, before);
            }
        }
        catch (Exception e) { store.Log("session " + s.Id + ": cleanup incomplete: " + e.Message); }
        Native.CloseHandle(s.Job);
        Native.CloseHandle(s.Root);
        store.Log("session " + s.Id + " detached: " + why);
    }

    void Measure()
    {
        DateTime now = DateTime.UtcNow;
        foreach (Session s in sessions.Values)
        {
            long cpu = Native.JobCpuTime(s.Job);
            double wall = (now - s.LastSample).TotalMilliseconds * 10000.0 * cores;
            s.CpuPercent = wall > 0 ? 100.0 * (cpu - s.LastCpu) / wall : 0;
            s.LastCpu = cpu;
            s.LastSample = now;
            if (s.CpuPercent >= Policy.ActiveCpuPercent) s.LastActive = now;
            s.Active = Policy.StillOn((now - s.LastActive).TotalSeconds);
        }
    }

    void Apply()
    {
        List<Session> list = sessions.Values.ToList();
        int[] caps = Policy.Allocate(list.Select(s => s.Score).ToArray(), list.Select(s => s.Active).ToArray());
        for (int i = 0; i < list.Count; i++)
        {
            Session s = list[i];
            try
            {
                if (s.Cap != caps[i])
                {
                    Native.SetHardCap(s.Job, caps[i]);
                    s.Cap = caps[i];
                }
                uint priority = Policy.PriorityClass(s.Score);
                if (s.Priority != priority)
                {
                    Native.SetJobPriority(s.Job, priority);
                    s.Priority = priority;
                }
            }
            catch (Exception e) { store.Log("session " + s.Id + ": cannot apply settings: " + e.Message); }
        }
    }

    // GPU-heavy processes of conversations below 8 run only part of the time.
    // The conversation's own process is never paused: it talks to the app.
    void PauseGpuHeavy()
    {
        if (!sessions.Values.Any(s => Policy.GpuRunShare(s.Score) < 100) && pauser.Count == 0) return;
        Dictionary<int, long> gpu;
        DateTime now;
        lock (gpuGate) { gpu = gpuSample; now = gpuSampleAt; }
        if (gpu == null || now == lastGpuAt) return;   // no new sample yet
        double wall = (now - lastGpuAt).TotalMilliseconds * 10000.0;
        bool first = lastGpuAt == DateTime.MinValue;
        foreach (Session s in sessions.Values)
        {
            int share = Policy.GpuRunShare(s.Score);
            // The job, and the tree too: some programs (Electron, Chromium) refuse
            // to have their running children moved into a job at attach time.
            HashSet<int> members = new HashSet<int>(Native.JobProcessIds(s.Job));
            members.UnionWith(Native.Descendants(s.Pid));
            foreach (int pid in members)
            {
                if (pid == s.Pid || first) continue;
                long before, after;
                if (!gpu.TryGetValue(pid, out after) || !lastGpu.TryGetValue(pid, out before)) continue;
                double measured = 100.0 * (after - before) / wall;
                double free = Policy.FreeGpuPercent(measured, s.Paused.Contains(pid) ? share : 100);
                if (free >= Policy.GpuHeavyPercent) s.GpuHeavySince[pid] = now;
            }
            s.Paused.Clear();
            foreach (KeyValuePair<int, DateTime> h in s.GpuHeavySince.ToList())
            {
                bool stillHeavy = members.Contains(h.Key) && Policy.StillOn((now - h.Value).TotalSeconds);
                if (!stillHeavy) s.GpuHeavySince.Remove(h.Key);
                else if (share < 100) s.Paused.Add(h.Key);
            }
        }
        lastGpu = gpu;
        lastGpuAt = now;
        ApplyPauses();
    }

    void ApplyPauses()
    {
        Dictionary<int, int> wanted = new Dictionary<int, int>();
        foreach (Session s in sessions.Values)
            foreach (int pid in s.Paused)
                if (pid != selfPid && pid != guardPid) wanted[pid] = Policy.GpuRunShare(s.Score);
        // The list grows before a process is frozen and shrinks only after it is
        // let go: a brutal stop in between leaves the guard a list too long, never too short.
        Dictionary<int, long> listed = new Dictionary<int, long>(pausedListed);
        foreach (int pid in wanted.Keys) if (!listed.ContainsKey(pid)) listed[pid] = Native.CreationTime(pid);
        WritePausedIfChanged(listed);
        pauser.SetTargets(wanted);
        WritePausedIfChanged(wanted.Keys.ToDictionary(pid => pid, pid => listed[pid]));
    }

    Dictionary<int, long> pausedListed = new Dictionary<int, long>();

    void WritePausedIfChanged(Dictionary<int, long> list)
    {
        if (list.Count == pausedListed.Count && list.Keys.All(pausedListed.ContainsKey)) return;
        try { store.WritePaused(list); pausedListed = list; }
        catch (Exception e) { store.Log("paused list not written: " + e.Message); }
    }

    void WriteStatus()
    {
        Dictionary<string, object> list = new Dictionary<string, object>();
        foreach (Session s in sessions.Values)
        {
            Dictionary<string, object> one = new Dictionary<string, object>();
            one["score"] = s.Score;
            one["cap"] = s.Cap < 0 ? 0 : s.Cap;
            one["ownCap"] = Policy.OwnCap(s.Score);
            one["active"] = s.Active;
            one["cpu"] = Math.Round(s.CpuPercent, 1);
            one["gpuPaused"] = s.Paused.Count;
            list[s.Id] = one;
        }
        Dictionary<string, object> status = new Dictionary<string, object>();
        status["regulator"] = selfPid;
        status["updated"] = DateTime.UtcNow.ToString("o");
        status["sessions"] = list;
        try { Store.WriteAtomic(store.StatusPath, new JavaScriptSerializer().Serialize(status)); }
        catch (Exception e) { store.Log("status not written: " + e.Message); }
    }
}

