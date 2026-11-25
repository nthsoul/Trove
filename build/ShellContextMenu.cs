using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Program
{
    private const string BaiduFolderHandler = "{6D85624F-305A-491d-8848-C1927AA0D790}";
    private const string TempBlockMarker = "Trove.TempBaiduBlock";
    private const string BlockedHandlersKey =
        @"Software\Microsoft\Windows\CurrentVersion\Shell Extensions\Blocked";
    private const uint BeyondCompareSingleId = 0x8100;
    private const uint BeyondCompareMultiId = 0x8101;

    private static string FindBeyondCompare()
    {
        try
        {
            using (var key = Registry.CurrentUser.OpenSubKey(
                @"Software\Scooter Software\Beyond Compare 5"
            ))
            {
                string path = key == null ? null : key.GetValue("ExePath") as string;
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
            }
        }
        catch
        {
            // Beyond Compare is optional.
        }
        return null;
    }

    private static string QuoteArgument(string value)
    {
        return "\"" + value.Replace("\"", "\\\"") + "\"";
    }

    private static void LaunchBeyondCompare(string executable, string[] paths, bool leftOnly)
    {
        var arguments = new System.Text.StringBuilder();
        if (leftOnly) arguments.Append("/left ");
        for (int index = 0; index < paths.Length; index += 1)
        {
            if (index > 0) arguments.Append(' ');
            arguments.Append(QuoteArgument(paths[index]));
        }
        var startInfo = new ProcessStartInfo(executable, arguments.ToString());
        startInfo.UseShellExecute = true;
        Process.Start(startInfo);
    }

    private static void AddBeyondCompareItems(IntPtr hMenu, string[] paths, string executable)
    {
        if (string.IsNullOrEmpty(executable)) return;

        // Explorer places Beyond Compare immediately after "Pin to Quick access".
        int insertAt = Math.Min(3, GetMenuItemCount(hMenu));
        if (paths.Length == 1)
        {
            string label = Directory.Exists(paths[0])
                ? "选择左边文件夹进行比较"
                : "用 Beyond Compare 打开";
            InsertMenu(
                hMenu,
                (uint)insertAt,
                0x00000400, // MF_BYPOSITION
                new UIntPtr(BeyondCompareSingleId),
                label
            );
        }
        else
        {
            InsertMenu(
                hMenu,
                (uint)insertAt,
                0x00000400, // MF_BYPOSITION
                new UIntPtr(BeyondCompareMultiId),
                "用 Beyond Compare 比较"
            );
        }
    }

    private static bool BlockBaiduFolderHandler()
    {
        try
        {
            using (var key = Registry.CurrentUser.CreateSubKey(BlockedHandlersKey))
            {
                if (key == null) return false;
                if (key.GetValue(TempBlockMarker) != null)
                {
                    // Recover from a previous helper that was killed before cleanup.
                    key.DeleteValue(BaiduFolderHandler, false);
                    key.DeleteValue(TempBlockMarker, false);
                }
                if (key.GetValue(BaiduFolderHandler) != null) return false;
                key.SetValue(BaiduFolderHandler, string.Empty, RegistryValueKind.String);
                key.SetValue(TempBlockMarker, "1", RegistryValueKind.String);
                return true;
            }
        }
        catch
        {
            return false;
        }
    }

    private static void UnblockBaiduFolderHandler(bool added)
    {
        if (!added) return;
        try
        {
            using (var key = Registry.CurrentUser.OpenSubKey(BlockedHandlersKey, true))
            {
                if (key != null)
                {
                    key.DeleteValue(BaiduFolderHandler, false);
                    key.DeleteValue(TempBlockMarker, false);
                }
            }
        }
        catch
        {
            // Best-effort cleanup; the block is only a compatibility workaround.
        }
    }
    [STAThread]
    private static void Main(string[] args)
    {
        if (args.Length < 1) return;
        string[] paths = args;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        using (var owner = new Form())
        {
            owner.ShowInTaskbar = false;
            owner.FormBorderStyle = FormBorderStyle.None;
            owner.StartPosition = FormStartPosition.Manual;
            owner.Location = new Point(-32000, -32000);
            owner.Size = new Size(1, 1);
            owner.Opacity = 0.01;
            owner.TopMost = true;
            owner.Shown += delegate
            {
                owner.BeginInvoke(new Action(delegate
                {
                    try
                    {
                        SetWindowPos(
                            owner.Handle,
                            new IntPtr(-1), // HWND_TOPMOST
                            0,
                            0,
                            0,
                            0,
                            0x0001 | 0x0002 // SWP_NOSIZE | SWP_NOMOVE
                        );
                        SetForegroundWindow(owner.Handle);
                        SetActiveWindow(owner.Handle);
                        BringWindowToTop(owner.Handle);
                        ShowShellMenu(owner.Handle, paths);
                    }
                    catch (Exception error)
                    {
                        System.Diagnostics.Debug.WriteLine(error.Message);
                        // The shell can refuse a menu for inaccessible or virtual items.
                    }
                    finally
                    {
                        owner.Close();
                    }
                }));
            };
            Application.Run(owner);
        }
    }

    private static void ShowShellMenu(IntPtr owner, string[] paths)
    {
        if (paths == null || paths.Length == 0) return;

        var pidls = new List<IntPtr>();
        IShellFolder parent = null;
        IntPtr contextMenuPtr = IntPtr.Zero;
        IContextMenu contextMenu = null;
        IntPtr hMenu = IntPtr.Zero;
        bool baiduBlocked = false;

        try
        {
            Guid shellFolderId = typeof(IShellFolder).GUID;
            var childPidls = new IntPtr[paths.Length];
            for (int index = 0; index < paths.Length; index += 1)
            {
                IntPtr pidl;
                uint attributes;
                int parseHr = SHParseDisplayName(
                    paths[index],
                    IntPtr.Zero,
                    out pidl,
                    0,
                    out attributes
                );
                if (parseHr != 0 || pidl == IntPtr.Zero) return;
                pidls.Add(pidl);

                IShellFolder itemParent;
                IntPtr childPidl;
                int bindHr = SHBindToParent(
                    pidl,
                    ref shellFolderId,
                    out itemParent,
                    out childPidl
                );
                if (bindHr != 0 || itemParent == null || childPidl == IntPtr.Zero)
                {
                    if (itemParent != null) Marshal.ReleaseComObject(itemParent);
                    return;
                }
                if (index == 0)
                {
                    parent = itemParent;
                }
                else
                {
                    Marshal.ReleaseComObject(itemParent);
                }
                childPidls[index] = childPidl;
            }
            if (parent == null) return;

            Guid contextMenuId = typeof(IContextMenu).GUID;
            int menuHr = parent.GetUIObjectOf(
                owner,
                (uint)childPidls.Length,
                childPidls,
                ref contextMenuId,
                IntPtr.Zero,
                out contextMenuPtr
            );
            if (menuHr != 0 || contextMenuPtr == IntPtr.Zero) return;

            contextMenu = (IContextMenu)Marshal.GetObjectForIUnknown(contextMenuPtr);

            bool hasDirectory = false;
            for (int index = 0; index < paths.Length; index += 1)
            {
                if (Directory.Exists(paths[index]))
                {
                    hasDirectory = true;
                    break;
                }
            }
            // Baidu Netdisk's folder handler blocks QueryContextMenu indefinitely
            // on some machines. Block it only while this native menu is open.
            if (hasDirectory) baiduBlocked = BlockBaiduFolderHandler();

            hMenu = CreatePopupMenu();
            uint flags = 0; // Classic shell menu: much faster than the full Win11 extended menu.
            int query = contextMenu.QueryContextMenu(hMenu, 0, 1, 0x7FFF, flags);
            if (query < 0) return;

            string beyondCompare = FindBeyondCompare();
            try
            {
                AddBeyondCompareItems(hMenu, paths, beyondCompare);
            }
            catch
            {
                // A broken optional integration must not prevent the native menu.
            }

            POINT point;
            GetCursorPos(out point);
            SetForegroundWindow(owner);
            uint trackFlags = 0x0100 | 0x0002; // TPM_RETURNCMD | TPM_RIGHTBUTTON
            int selected = TrackPopupMenuEx(hMenu, trackFlags, point.X, point.Y, owner, IntPtr.Zero);
            if (selected <= 0) return;

            if (selected == (int)BeyondCompareSingleId)
            {
                LaunchBeyondCompare(
                    beyondCompare,
                    paths,
                    paths.Length == 1 && Directory.Exists(paths[0])
                );
                return;
            }
            if (selected == (int)BeyondCompareMultiId)
            {
                LaunchBeyondCompare(beyondCompare, paths, false);
                return;
            }

            var invoke = new CMINVOKECOMMANDINFOEX();
            invoke.cbSize = Marshal.SizeOf(typeof(CMINVOKECOMMANDINFOEX));
            invoke.fMask = 0;
            invoke.hwnd = owner;
            invoke.lpVerb = (IntPtr)(selected - 1);
            invoke.lpDirectory = null;
            invoke.nShow = 1;
            contextMenu.InvokeCommand(ref invoke);
        }
        finally
        {
            UnblockBaiduFolderHandler(baiduBlocked);
            if (hMenu != IntPtr.Zero) DestroyMenu(hMenu);
            if (contextMenu != null) Marshal.ReleaseComObject(contextMenu);
            if (contextMenuPtr != IntPtr.Zero) Marshal.Release(contextMenuPtr);
            if (parent != null) Marshal.ReleaseComObject(parent);
            for (int index = 0; index < pidls.Count; index += 1)
            {
                Marshal.FreeCoTaskMem(pidls[index]);
            }
        }
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHParseDisplayName(
        string pszName,
        IntPtr pbc,
        out IntPtr ppidl,
        uint sfgaoIn,
        out uint psfgaoOut
    );

    [DllImport("shell32.dll")]
    private static extern int SHBindToParent(
        IntPtr pidl,
        ref Guid riid,
        out IShellFolder ppv,
        out IntPtr ppidlLast
    );

    [DllImport("user32.dll")]
    private static extern IntPtr CreatePopupMenu();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool InsertMenu(
        IntPtr hMenu,
        uint uPosition,
        uint uFlags,
        UIntPtr uIDNewItem,
        string lpNewItem
    );

    [DllImport("user32.dll")]
    private static extern int GetMenuItemCount(IntPtr hMenu);

    [DllImport("user32.dll")]
    private static extern bool DestroyMenu(IntPtr hMenu);

    [DllImport("user32.dll")]
    private static extern int TrackPopupMenuEx(
        IntPtr hMenu,
        uint uFlags,
        int x,
        int y,
        IntPtr hwnd,
        IntPtr lptpm
    );

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(
        IntPtr hWnd,
        IntPtr hWndInsertAfter,
        int x,
        int y,
        int cx,
        int cy,
        uint flags
    );

    [DllImport("user32.dll")]
    private static extern IntPtr SetActiveWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool BringWindowToTop(IntPtr hWnd);

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CMINVOKECOMMANDINFOEX
    {
        public int cbSize;
        public int fMask;
        public IntPtr hwnd;
        public IntPtr lpVerb;
        [MarshalAs(UnmanagedType.LPStr)]
        public string lpParameters;
        [MarshalAs(UnmanagedType.LPStr)]
        public string lpDirectory;
        public int nShow;
        public int dwHotKey;
        public IntPtr hIcon;
        [MarshalAs(UnmanagedType.LPStr)]
        public string lpTitle;
        public IntPtr lpVerbW;
        public IntPtr lpParametersW;
        public IntPtr lpDirectoryW;
        public IntPtr lpTitleW;
        public int ptInvokeX;
        public int ptInvokeY;
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("000214E6-0000-0000-C000-000000000046")]
    private interface IShellFolder
    {
        [PreserveSig]
        int ParseDisplayName(
            IntPtr hwnd,
            IntPtr pbc,
            [MarshalAs(UnmanagedType.LPWStr)] string pszDisplayName,
            out uint pchEaten,
            out IntPtr ppidl,
            ref uint pdwAttributes
        );

        [PreserveSig]
        int EnumObjects(IntPtr hwnd, int grfFlags, out IntPtr ppenumIDList);

        [PreserveSig]
        int BindToObject(IntPtr pidl, IntPtr pbc, ref Guid riid, out IntPtr ppv);

        [PreserveSig]
        int BindToStorage(IntPtr pidl, IntPtr pbc, ref Guid riid, out IntPtr ppv);

        [PreserveSig]
        int CompareIDs(IntPtr lParam, IntPtr pidl1, IntPtr pidl2);

        [PreserveSig]
        int CreateViewObject(IntPtr hwndOwner, ref Guid riid, out IntPtr ppv);

        [PreserveSig]
        int GetAttributesOf(
            uint cidl,
            [MarshalAs(UnmanagedType.LPArray)] IntPtr[] apidl,
            ref uint rgfInOut
        );

        [PreserveSig]
        int GetUIObjectOf(
            IntPtr hwndOwner,
            uint cidl,
            [MarshalAs(UnmanagedType.LPArray)] IntPtr[] apidl,
            ref Guid riid,
            IntPtr rgfReserved,
            out IntPtr ppv
        );

        [PreserveSig]
        int GetDisplayNameOf(IntPtr pidl, uint uFlags, IntPtr pName);

        [PreserveSig]
        int SetNameOf(IntPtr hwnd, IntPtr pidl, IntPtr pszName, uint uFlags, out IntPtr ppidlOut);
    }

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("000214E4-0000-0000-C000-000000000046")]
    private interface IContextMenu
    {
        [PreserveSig]
        int QueryContextMenu(
            IntPtr hmenu,
            uint indexMenu,
            uint idCmdFirst,
            uint idCmdLast,
            uint uFlags
        );

        [PreserveSig]
        int InvokeCommand(ref CMINVOKECOMMANDINFOEX pici);

        [PreserveSig]
        int GetCommandString(
            IntPtr idCmd,
            uint uFlags,
            IntPtr pReserved,
            IntPtr pszName,
            uint cchMax
        );
    }
}
