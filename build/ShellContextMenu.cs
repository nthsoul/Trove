using System;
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
        string path = args[0];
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
                        ShowShellMenu(owner.Handle, path);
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

    private static void ShowShellMenu(IntPtr owner, string path)
    {
        IntPtr pidl;
        uint attributes;
        int hr = SHParseDisplayName(path, IntPtr.Zero, out pidl, 0, out attributes);
        if (hr != 0 || pidl == IntPtr.Zero) return;

        try
        {
            Guid shellFolderId = typeof(IShellFolder).GUID;
            IShellFolder parent;
            IntPtr childPidl;
            hr = SHBindToParent(pidl, ref shellFolderId, out parent, out childPidl);
            if (hr != 0 || parent == null) return;

            IntPtr contextMenuPtr;
            Guid contextMenuId = typeof(IContextMenu).GUID;
            hr = parent.GetUIObjectOf(
                owner,
                1,
                new[] { childPidl },
                ref contextMenuId,
                IntPtr.Zero,
                out contextMenuPtr
            );
            if (hr != 0 || contextMenuPtr == IntPtr.Zero) return;

            IContextMenu contextMenu = null;
            IntPtr hMenu = IntPtr.Zero;
            bool baiduBlocked = false;
            try
            {
                contextMenu = (IContextMenu)Marshal.GetObjectForIUnknown(contextMenuPtr);
                // Baidu Netdisk's folder handler blocks QueryContextMenu indefinitely
                // on some machines. Block it only while this native menu is open.
                if (Directory.Exists(path)) baiduBlocked = BlockBaiduFolderHandler();
                hMenu = CreatePopupMenu();
                uint flags = 0x0100; // CMF_EXTENDEDVERBS: the full Windows 11 menu.
                int query = contextMenu.QueryContextMenu(hMenu, 0, 1, 0x7FFF, flags);
                if (query < 0) return;

                POINT point;
                GetCursorPos(out point);
                SetForegroundWindow(owner);
                uint trackFlags = 0x0100 | 0x0002; // TPM_RETURNCMD | TPM_RIGHTBUTTON
                int selected = TrackPopupMenuEx(hMenu, trackFlags, point.X, point.Y, owner, IntPtr.Zero);
                if (selected <= 0) return;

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
                Marshal.ReleaseComObject(parent);
                Marshal.Release(contextMenuPtr);
            }
        }
        finally
        {
            Marshal.FreeCoTaskMem(pidl);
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
