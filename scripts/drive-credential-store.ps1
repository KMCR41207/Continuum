$ErrorActionPreference = 'Stop'
try {
  $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
  if ($request.account -notmatch '^[a-zA-Z0-9_-]{1,100}$') { throw 'Invalid account' }
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ContinuumCredentials {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct CREDENTIAL {
    public UInt32 Flags, Type;
    public string TargetName, Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public UInt32 CredentialBlobSize;
    public IntPtr CredentialBlob;
    public UInt32 Persist, AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias, UserName;
  }
  [DllImport("advapi32.dll",EntryPoint="CredWriteW",CharSet=CharSet.Unicode,SetLastError=true)]
  public static extern bool Write(ref CREDENTIAL credential, UInt32 flags);
  [DllImport("advapi32.dll",EntryPoint="CredReadW",CharSet=CharSet.Unicode,SetLastError=true)]
  public static extern bool Read(string target, UInt32 type, UInt32 flags, out IntPtr pointer);
  [DllImport("advapi32.dll",EntryPoint="CredDeleteW",CharSet=CharSet.Unicode,SetLastError=true)]
  public static extern bool Delete(string target, UInt32 type, UInt32 flags);
  [DllImport("advapi32.dll")] public static extern void CredFree(IntPtr pointer);
}
'@
  $target = 'Continuum/Drive/' + $request.account
  switch ($request.operation) {
    'set' {
      $bytes = [Text.Encoding]::UTF8.GetBytes([string]$request.value)
      if ($bytes.Length -gt 5000) { throw 'Credential too large' }
      $pointer = [Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length)
      try {
        [Runtime.InteropServices.Marshal]::Copy($bytes, 0, $pointer, $bytes.Length)
        $credential = New-Object ContinuumCredentials+CREDENTIAL
        $credential.Type = 1; $credential.TargetName = $target
        $credential.UserName = 'Continuum Drive'; $credential.Persist = 2
        $credential.CredentialBlobSize = $bytes.Length; $credential.CredentialBlob = $pointer
        if (-not [ContinuumCredentials]::Write([ref]$credential, 0)) { throw 'Credential write failed' }
      } finally {
        for ($i=0; $i -lt $bytes.Length; $i++) { [Runtime.InteropServices.Marshal]::WriteByte($pointer,$i,0) }
        [Array]::Clear($bytes,0,$bytes.Length)
        [Runtime.InteropServices.Marshal]::FreeHGlobal($pointer)
      }
    }
    'get' {
      $pointer = [IntPtr]::Zero
      if (-not [ContinuumCredentials]::Read($target, 1, 0, [ref]$pointer)) {
        if ([Runtime.InteropServices.Marshal]::GetLastWin32Error() -eq 1168) { exit 0 }
        throw 'Credential read failed'
      }
      try {
        $credential = [Runtime.InteropServices.Marshal]::PtrToStructure($pointer,[type][ContinuumCredentials+CREDENTIAL])
        $bytes = New-Object byte[] $credential.CredentialBlobSize
        [Runtime.InteropServices.Marshal]::Copy($credential.CredentialBlob,$bytes,0,$bytes.Length)
        [Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))
        [Array]::Clear($bytes,0,$bytes.Length)
      } finally { [ContinuumCredentials]::CredFree($pointer) }
    }
    'delete' {
      if (-not [ContinuumCredentials]::Delete($target,1,0)) {
        if ([Runtime.InteropServices.Marshal]::GetLastWin32Error() -ne 1168) { throw 'Credential delete failed' }
      }
    }
    default { throw 'Unsupported credential operation' }
  }
} catch { [Console]::Error.WriteLine('Secure credential storage unavailable'); exit 1 }
