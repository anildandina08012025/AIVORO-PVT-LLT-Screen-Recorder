Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
currentDir = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = currentDir
If Not fso.FolderExists(currentDir & "\\node_modules") Then
  WshShell.Run "cmd /c npm install", 1, True
End If
WshShell.Run "cmd /c npm start", 0, False
