# Long-lived helper: reads one command per line on standard input.
#   fg                     -> prints the handle of the foreground window
#   paste <handle> <0|1>   -> focuses the window, presses Ctrl+V, then Enter when the flag is 1
#   focus <handle>         -> gives the keyboard focus back to a window
#   enter <handle>         -> focuses the window and presses Enter
#   pastefiles <handle> <base64> -> puts files on the clipboard (UTF-8 paths, one per line) and presses Ctrl+V
#   claude                 -> prints the state of the Claude desktop window:
#                             none | hidden | minimized | window <handle> <left> <top> <right> <bottom> <foreground 0|1> <dpi>
#   rect <handle>          -> prints <left> <top> <right> <bottom> of a window
#   place <handle> <x> <y> -> moves a window without resizing or activating it
# Coordinates are physical pixels: Windows places the window itself, so screens of different scales cannot skew them.
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class DictationWindows {
    public delegate bool EnumProc(IntPtr handle, IntPtr parameter);
    public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr handle);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr handle, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr handle);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr handle);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr parameter);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr handle, out uint processId);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr handle, out Rect rect);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr handle);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr handle, StringBuilder name, int size);

    const int MinimumWidth = 400;
    const int MinimumHeight = 300;
    static HashSet<uint> claudeProcesses = new HashSet<uint>();
    static DateTime refreshedAt = DateTime.MinValue;

    // The desktop application is the Claude.exe under an "app" folder; the command line tool has no window.
    static void RefreshProcesses() {
        if ((DateTime.UtcNow - refreshedAt).TotalSeconds < 5) return;
        refreshedAt = DateTime.UtcNow;
        claudeProcesses = new HashSet<uint>();
        foreach (Process process in Process.GetProcessesByName("claude")) {
            claudeProcesses.Add((uint)process.Id);
            process.Dispose();
        }
    }

    public static string Claude() {
        RefreshProcesses();
        if (claudeProcesses.Count == 0) return "none";
        IntPtr foreground = GetForegroundWindow();
        IntPtr best = IntPtr.Zero;
        Rect bestRect = new Rect();
        long bestArea = 0;
        bool minimized = false;
        bool isForeground = false;
        EnumWindows(delegate (IntPtr handle, IntPtr parameter) {
            uint processId;
            GetWindowThreadProcessId(handle, out processId);
            if (!claudeProcesses.Contains(processId) || !IsWindowVisible(handle) || GetWindowTextLength(handle) == 0) return true;
            StringBuilder className = new StringBuilder(64);
            GetClassName(handle, className, className.Capacity);
            if (className.ToString() != "Chrome_WidgetWin_1") return true;
            if (IsIconic(handle)) { minimized = true; return true; }
            Rect rect;
            GetWindowRect(handle, out rect);
            int width = rect.Right - rect.Left;
            int height = rect.Bottom - rect.Top;
            if (width < MinimumWidth || height < MinimumHeight) return true;
            long area = (long)width * height;
            bool front = handle == foreground;
            if (front || (!isForeground && area > bestArea)) {
                best = handle; bestRect = rect; bestArea = area;
                if (front) isForeground = true;
            }
            return true;
        }, IntPtr.Zero);
        if (best == IntPtr.Zero) return minimized ? "minimized" : "hidden";
        return "window " + best.ToInt64() + " " + bestRect.Left + " " + bestRect.Top + " " + bestRect.Right + " " + bestRect.Bottom + " " + (isForeground ? 1 : 0) + " " + GetDpiForWindow(best);
    }

    // Windows refuses SetForegroundWindow from a background process. Sharing the input queue
    // of the current foreground window for the time of the call lifts that refusal.
    public static void Focus(IntPtr handle) {
        uint processId;
        uint foregroundThread = GetWindowThreadProcessId(GetForegroundWindow(), out processId);
        uint thisThread = GetCurrentThreadId();
        bool attached = foregroundThread != 0 && foregroundThread != thisThread && AttachThreadInput(thisThread, foregroundThread, true);
        BringWindowToTop(handle);
        SetForegroundWindow(handle);
        if (attached) AttachThreadInput(thisThread, foregroundThread, false);
    }

    public static string RectOf(IntPtr handle) {
        Rect rect;
        if (!GetWindowRect(handle, out rect)) return "error window-gone";
        return rect.Left + " " + rect.Top + " " + rect.Right + " " + rect.Bottom;
    }

    // SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE
    public static string Place(IntPtr handle, int x, int y) {
        return SetWindowPos(handle, IntPtr.Zero, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010) ? "ok" : "error window-gone";
    }
}
"@
# Per-monitor awareness (-4): true pixels on every screen.
[DictationWindows]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
# Brings the target window to the front; returns $false when Windows would not.
function Set-TargetFocus([IntPtr]$target) {
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        if ([DictationWindows]::GetForegroundWindow() -eq $target) { return $true }
        [DictationWindows]::Focus($target)
        Start-Sleep -Milliseconds 60
    }
    return $false
}

[Console]::Out.WriteLine("ready")
while ($null -ne ($line = [Console]::In.ReadLine())) {
    $parts = $line.Trim().Split(' ')
    try {
        if ($parts[0] -eq 'fg') {
            [Console]::Out.WriteLine([DictationWindows]::GetForegroundWindow().ToInt64())
        } elseif ($parts[0] -eq 'claude') {
            [Console]::Out.WriteLine([DictationWindows]::Claude())
        } elseif ($parts[0] -eq 'rect') {
            [Console]::Out.WriteLine([DictationWindows]::RectOf([IntPtr][long]$parts[1]))
        } elseif ($parts[0] -eq 'place') {
            [Console]::Out.WriteLine([DictationWindows]::Place([IntPtr][long]$parts[1], [int]$parts[2], [int]$parts[3]))
        } elseif ($parts[0] -eq 'focus') {
            $target = [IntPtr][long]$parts[1]
            if (-not [DictationWindows]::IsWindow($target)) { [Console]::Out.WriteLine("error window-gone"); continue }
            if (Set-TargetFocus $target) { [Console]::Out.WriteLine("ok") } else { [Console]::Out.WriteLine("error not-focused") }
        } elseif ($parts[0] -eq 'enter') {
            $target = [IntPtr][long]$parts[1]
            if (-not [DictationWindows]::IsWindow($target)) { [Console]::Out.WriteLine("error window-gone"); continue }
            if (-not (Set-TargetFocus $target)) { [Console]::Out.WriteLine("error not-focused"); continue }
            [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
            [Console]::Out.WriteLine("ok")
        } elseif ($parts[0] -eq 'pastefiles') {
            $target = [IntPtr][long]$parts[1]
            if (-not [DictationWindows]::IsWindow($target)) { [Console]::Out.WriteLine("error window-gone"); continue }
            $files = New-Object System.Collections.Specialized.StringCollection
            foreach ($path in [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[2])).Split("`n")) {
                if ($path -and (Test-Path -LiteralPath $path)) { [void]$files.Add($path) }
            }
            if ($files.Count -eq 0) { [Console]::Out.WriteLine("error no-file"); continue }
            [System.Windows.Forms.Clipboard]::SetFileDropList($files)
            if (-not (Set-TargetFocus $target)) { [Console]::Out.WriteLine("error not-focused"); continue }
            Start-Sleep -Milliseconds 80
            [System.Windows.Forms.SendKeys]::SendWait("^v")
            [Console]::Out.WriteLine("ok")
        } elseif ($parts[0] -eq 'paste') {
            $target = [IntPtr][long]$parts[1]
            if (-not [DictationWindows]::IsWindow($target)) { [Console]::Out.WriteLine("error window-gone"); continue }
            if (-not (Set-TargetFocus $target)) { [Console]::Out.WriteLine("error not-focused"); continue }
            Start-Sleep -Milliseconds 80
            [System.Windows.Forms.SendKeys]::SendWait("^v")
            if ($parts[2] -eq '1') {
                Start-Sleep -Milliseconds 200
                [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
            }
            [Console]::Out.WriteLine("ok")
        } else {
            [Console]::Out.WriteLine("error unknown-command")
        }
    } catch {
        [Console]::Out.WriteLine("error " + $_.Exception.Message.Replace("`n", " "))
    }
}
