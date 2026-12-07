// Windows calls: job objects, process tree, suspend and resume, GPU time.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

public static class Native
{
    const uint JOB_OBJECT_ALL_ACCESS = 0x1F001F;
    const uint PROCESS_ASSIGN = 0x0001 | 0x0100 | 0x0400 | 0x1000; // terminate, set quota, query, query limited
    const uint PROCESS_SUSPEND_RESUME = 0x0800;
    const uint PROCESS_SET_INFORMATION = 0x0200;
    const uint PROCESS_QUERY_LIMITED = 0x1000;
    const uint SYNCHRONIZE = 0x00100000;
    const int ClassBasicAccounting = 1;
    const int ClassBasicLimit = 2;
    const int ClassProcessIdList = 3;
    const int ClassCpuRateControl = 15;
    const uint LIMIT_PRIORITY_CLASS = 0x20;
    const uint RATE_ENABLE = 0x1;
    const uint RATE_HARD_CAP = 0x4;
    const int ERROR_INVALID_PARAMETER = 87;
    const int ERROR_MORE_DATA = 234;

    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimit
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct BasicAccounting
    {
        public long TotalUserTime;
        public long TotalKernelTime;
        public long ThisPeriodTotalUserTime;
        public long ThisPeriodTotalKernelTime;
        public uint TotalPageFaultCount;
        public uint TotalProcesses;
        public uint ActiveProcesses;
        public uint TotalTerminatedProcesses;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct CpuRate
    {
        public uint ControlFlags;
        public uint Value;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct ProcessEntry
    {
        public uint dwSize;
        public uint cntUsage;
        public uint th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID;
        public uint cntThreads;
        public uint th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szExeFile;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr OpenJobObject(uint access, bool inherit, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int cls, ref CpuRate info, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int cls, ref BasicLimit info, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool QueryInformationJobObject(IntPtr job, int cls, out BasicAccounting info, int size, IntPtr ret);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool QueryInformationJobObject(IntPtr job, int cls, IntPtr buffer, int size, IntPtr ret);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetPriorityClass(IntPtr process, uint priorityClass);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetProcessTimes(IntPtr process, out long creation, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll")]
    static extern uint WaitForSingleObject(IntPtr handle, uint ms);
    [DllImport("kernel32.dll")]
    public static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool Process32FirstW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool Process32NextW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("ntdll.dll")]
    static extern int NtSuspendProcess(IntPtr process);
    [DllImport("ntdll.dll")]
    static extern int NtResumeProcess(IntPtr process);
    [DllImport("winmm.dll")]
    public static extern uint timeBeginPeriod(uint ms);

    static void Check(bool ok, string what)
    {
        if (!ok) { int code = Marshal.GetLastWin32Error(); throw new Win32Exception(code, what + " (Windows error " + code + ")"); }
    }

    // ---- Jobs ----

    public static IntPtr CreateJob(string name)
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, name);
        Check(job != IntPtr.Zero, "CreateJobObject " + name);
        return job;
    }

    // IntPtr.Zero when no job of that name exists.
    public static IntPtr OpenJob(string name)
    {
        return OpenJobObject(JOB_OBJECT_ALL_ACCESS, false, name);
    }

    public static void Assign(IntPtr job, int pid)
    {
        IntPtr h = OpenProcess(PROCESS_ASSIGN, false, pid);
        Check(h != IntPtr.Zero, "OpenProcess " + pid);
        try { Check(AssignProcessToJobObject(job, h), "AssignProcessToJobObject " + pid); }
        finally { CloseHandle(h); }
    }

    // percent of the whole machine, 1..100; 0 lifts the cap. Lifting a cap
    // never set fails with ERROR_INVALID_PARAMETER, which means nothing to lift.
    public static void SetHardCap(IntPtr job, int percent)
    {
        CpuRate info = new CpuRate();
        if (percent > 0) { info.ControlFlags = RATE_ENABLE | RATE_HARD_CAP; info.Value = (uint)(percent * 100); }
        if (SetInformationJobObject(job, ClassCpuRateControl, ref info, Marshal.SizeOf(info))) return;
        int error = Marshal.GetLastWin32Error();
        if (percent == 0 && error == ERROR_INVALID_PARAMETER) return;
        throw new Win32Exception(error, "SetHardCap " + percent);
    }

    // Priority class forced on every process of the job; 0 lifts it.
    public static void SetJobPriority(IntPtr job, uint priorityClass)
    {
        BasicLimit info = new BasicLimit();
        if (priorityClass != 0) { info.LimitFlags = LIMIT_PRIORITY_CLASS; info.PriorityClass = priorityClass; }
        Check(SetInformationJobObject(job, ClassBasicLimit, ref info, Marshal.SizeOf(info)), "SetJobPriority");
    }

    // User + kernel time of every process the job ever held, in 100 ns units.
    public static long JobCpuTime(IntPtr job)
    {
        BasicAccounting info;
        Check(QueryInformationJobObject(job, ClassBasicAccounting, out info, Marshal.SizeOf(typeof(BasicAccounting)), IntPtr.Zero), "QueryAccounting");
        return info.TotalUserTime + info.TotalKernelTime;
    }

    public static int[] JobProcessIds(IntPtr job)
    {
        for (int capacity = 256; ; capacity *= 4)
        {
            int size = 2 * sizeof(int) + capacity * IntPtr.Size;
            IntPtr buffer = Marshal.AllocHGlobal(size);
            try
            {
                if (!QueryInformationJobObject(job, ClassProcessIdList, buffer, size, IntPtr.Zero))
                {
                    int error = Marshal.GetLastWin32Error();
                    if (error == ERROR_MORE_DATA && capacity < 65536) continue;
                    throw new Win32Exception(error, "QueryProcessIds");
                }
                int count = Marshal.ReadInt32(buffer, 4);
                int[] ids = new int[count];
                for (int i = 0; i < count; i++) ids[i] = (int)Marshal.ReadIntPtr(buffer, 8 + i * IntPtr.Size);
                return ids;
            }
            finally { Marshal.FreeHGlobal(buffer); }
        }
    }

    // ---- Processes ----

    // Descendants of a process, oldest first; a child must be younger than its
    // parent, so a reused process id is never taken for a child.
    public static List<int> Descendants(int root)
    {
        Dictionary<int, List<int>> children = new Dictionary<int, List<int>>();
        IntPtr snapshot = CreateToolhelp32Snapshot(0x2, 0);
        Check(snapshot != new IntPtr(-1), "CreateToolhelp32Snapshot");
        try
        {
            ProcessEntry e = new ProcessEntry();
            e.dwSize = (uint)Marshal.SizeOf(typeof(ProcessEntry));
            for (bool more = Process32FirstW(snapshot, ref e); more; more = Process32NextW(snapshot, ref e))
            {
                int parent = (int)e.th32ParentProcessID, pid = (int)e.th32ProcessID;
                if (pid == parent) continue;
                List<int> list;
                if (!children.TryGetValue(parent, out list)) children[parent] = list = new List<int>();
                list.Add(pid);
            }
        }
        finally { CloseHandle(snapshot); }

        List<int> result = new List<int>();
        Queue<int> queue = new Queue<int>();
        queue.Enqueue(root);
        while (queue.Count > 0)
        {
            int parent = queue.Dequeue();
            List<int> list;
            if (!children.TryGetValue(parent, out list)) continue;
            long born = CreationTime(parent);
            foreach (int child in list)
            {
                if (result.Contains(child) || child == root) continue;
                long childBorn = CreationTime(child);
                if (born == 0 || childBorn == 0 || childBorn < born) continue;
                result.Add(child);
                queue.Enqueue(child);
            }
        }
        return result;
    }

    public static long CreationTime(int pid)
    {
        IntPtr h = OpenProcess(PROCESS_QUERY_LIMITED, false, pid);
        if (h == IntPtr.Zero) return 0;
        try
        {
            long creation, exit, kernel, user;
            return GetProcessTimes(h, out creation, out exit, out kernel, out user) ? creation : 0;
        }
        finally { CloseHandle(h); }
    }

    // A handle that tells when the process ends; IntPtr.Zero if it is gone.
    public static IntPtr OpenForWait(int pid)
    {
        return OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED, false, pid);
    }

    public static bool HasExited(IntPtr waitHandle)
    {
        return WaitForSingleObject(waitHandle, 0) == 0;
    }

    public static bool SetProcessPriority(int pid, uint priorityClass)
    {
        IntPtr h = OpenProcess(PROCESS_SET_INFORMATION, false, pid);
        if (h == IntPtr.Zero) return false;
        try { return SetPriorityClass(h, priorityClass); }
        finally { CloseHandle(h); }
    }

    public static IntPtr OpenForPause(int pid)
    {
        return OpenProcess(PROCESS_SUSPEND_RESUME | SYNCHRONIZE | PROCESS_QUERY_LIMITED, false, pid);
    }

    public static void Suspend(IntPtr process) { NtSuspendProcess(process); }
    public static void Resume(IntPtr process) { NtResumeProcess(process); }

    public static void ResumePid(int pid)
    {
        IntPtr h = OpenForPause(pid);
        if (h == IntPtr.Zero) return;
        try { NtResumeProcess(h); }
        finally { CloseHandle(h); }
    }

    // ---- GPU ----

    static readonly Regex GpuInstance = new Regex("^pid_(\\d+)_");

    // Running time of every engine of every process, summed per process, in 100 ns units.
    public static Dictionary<int, long> GpuTimeByProcess()
    {
        Dictionary<int, long> result = new Dictionary<int, long>();
        PerformanceCounterCategory category = new PerformanceCounterCategory("GPU Engine");
        InstanceDataCollection running = category.ReadCategory()["running time"];
        if (running == null) return result;
        foreach (InstanceData data in running.Values)
        {
            Match m = GpuInstance.Match(data.InstanceName);
            if (!m.Success) continue;
            int pid = int.Parse(m.Groups[1].Value);
            long sum;
            result.TryGetValue(pid, out sum);
            result[pid] = sum + data.RawValue;
        }
        return result;
    }
}

