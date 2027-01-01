using System;
namespace Tizen.Security.SecureRepository
{
    internal sealed class Policy { internal Policy(string password, bool extractable) {} }
    internal static class Manager { internal static void RemoveAlias(string alias) { DataManager.Bytes = null; } }
    internal static class DataManager
    {
        internal static byte[] Bytes;
        internal static bool Disabled = false;
        internal static byte[] Get(string alias, string password) { return Bytes; }
        internal static void Save(string alias, byte[] bytes, Policy policy)
        {
            if (Disabled) throw new NotSupportedException();
            Bytes = bytes;
        }
    }
}
