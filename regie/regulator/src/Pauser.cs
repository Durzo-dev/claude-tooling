// Cyclic pauses, the only live brake on the GPU: in every slice, each target
// runs for its run share, then stays frozen to the end of the slice.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading;

public sealed class Pauser
{
    sealed class Target { public IntPtr Handle; public int RunShare; }

    readonly object gate = new object();
    readonly Dictionary<int, Target> targets = new Dictionary<int, Target>();
    // Let go, but maybe still in the running slice: closed at the next one.
    readonly List<Target> retired = new List<Target>();
    readonly Thread thread;
    volatile bool stopping;

    public Pauser()
    {
        Native.timeBeginPeriod(1);
        thread = new Thread(Run) { IsBackground = true, Name = "pauser", Priority = ThreadPriority.Highest };
        thread.Start();
    }

    // pid -> run share in percent (below 100). Processes left out run freely
    // from the end of the current slice. Never waits for the slice.
    public void SetTargets(Dictionary<int, int> wanted)
    {
        lock (gate)
        {
            foreach (int pid in targets.Keys.Where(p => !wanted.ContainsKey(p)).ToList())
            {
                retired.Add(targets[pid]);
                targets.Remove(pid);
            }
            foreach (KeyValuePair<int, int> w in wanted)
            {
                Target t;
                if (!targets.TryGetValue(w.Key, out t))
                {
                    IntPtr h = Native.OpenForPause(w.Key);
                    if (h == IntPtr.Zero) continue;
                    targets[w.Key] = t = new Target { Handle = h };
                }
                t.RunShare = Math.Max(1, Math.Min(99, w.Value));
            }
        }
    }

    public int Count { get { lock (gate) return targets.Count; } }

    // Ends the current slice (every target resumed), then lets all go.
    public void Stop()
    {
        stopping = true;
        thread.Join(Policy.PauseSliceMs * 2);
        SetTargets(new Dictionary<int, int>());
        lock (gate) CloseRetired();
    }

    void CloseRetired()
    {
        foreach (Target t in retired) Native.CloseHandle(t.Handle);
        retired.Clear();
    }

    void Run()
    {
        Stopwatch clock = new Stopwatch();
        while (!stopping)
        {
            List<Target> slice;
            lock (gate)
            {
                CloseRetired();   // the previous slice is over: no handle in use
                slice = targets.Values.OrderBy(t => t.RunShare).Select(t => new Target { Handle = t.Handle, RunShare = t.RunShare }).ToList();
            }
            clock.Restart();
            if (slice.Count == 0) { Thread.Sleep(50); continue; }
            int frozen = 0;
            try
            {
                foreach (Target t in slice)
                {
                    int runMs = Policy.PauseSliceMs * t.RunShare / 100;
                    while (clock.ElapsedMilliseconds < runMs) Thread.Sleep(1);
                    Native.Suspend(t.Handle);
                    frozen++;
                }
                while (clock.ElapsedMilliseconds < Policy.PauseSliceMs && !stopping) Thread.Sleep(1);
            }
            finally
            {
                for (int i = 0; i < frozen; i++) Native.Resume(slice[i].Handle);
            }
        }
    }
}
