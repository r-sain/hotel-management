Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
serverFolder = fso.GetParentFolderName(WScript.ScriptFullName)
launcher = serverFolder & "\start-pdf-server.bat"
shell.Run chr(34) & launcher & chr(34), 0, False
