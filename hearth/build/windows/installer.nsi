; Hearth for Windows: a per-user installer, so it never asks for an administrator.
; makensis -DVERSION=1.1.0 -DAPP=<unpacked app> -DOUT=<Setup.exe> -DART=<164x314 bmp> -DICON=<ico> installer.nsi
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Hearth"

Name "Hearth"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Hearth"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
BrandingText " "
ManifestDPIAware true
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Hearth"
VIAddVersionKey CompanyName "Hearth"
VIAddVersionKey FileDescription "Hearth Setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Hearth"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${ART}"
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH FitControl
!define MUI_WELCOMEPAGE_TITLE "Install Hearth"
!define MUI_WELCOMEPAGE_TEXT "Your reading room by the fire.$\r$\n$\r$\nHearth is added to your Start menu and your desktop. It takes about 350 MB and needs no internet connection.$\r$\n$\r$\nClick Install to begin."
!define MUI_FINISHPAGE_TITLE "Hearth is installed"
!define MUI_FINISHPAGE_TEXT "To keep it on your taskbar: open Hearth, right-click its icon at the bottom of the screen, and choose Pin to taskbar."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Hearth.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Hearth now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Asks a running Hearth to close, then waits until its program file can be replaced.
!macro CLOSE_APP UN
Function ${UN}CloseApp
  IfFileExists "$INSTDIR\Hearth.exe" 0 done
  StrCpy $0 0
  try:
    ClearErrors
    FileOpen $1 "$INSTDIR\Hearth.exe" a
    IfErrors 0 free
    IntCmp $0 0 0 wait wait
    nsExec::Exec '"$SYSDIR\taskkill.exe" /IM Hearth.exe'
    Pop $2
  wait:
    Sleep 500
    IntOp $0 $0 + 1
    IntCmp $0 12 0 try 0
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Hearth is still open. Close it, then click Retry." /SD IDCANCEL IDRETRY again
    Abort
  again:
    StrCpy $0 0
    Goto try
  free:
    FileClose $1
  done:
FunctionEnd
!macroend
!insertmacro CLOSE_APP ""
!insertmacro CLOSE_APP "un."

Section
  ; The folder is fixed, never chosen, so clearing an older version can only touch Hearth's own files.
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Hearth"
  Call CloseApp
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${APP}/*.*"
  WriteUninstaller "$INSTDIR\Uninstall Hearth.exe"
  CreateShortCut "$SMPROGRAMS\Hearth.lnk" "$INSTDIR\Hearth.exe" "" "$INSTDIR\Hearth.exe" 0 SW_SHOWNORMAL "" "A fireside reading room for your PDFs"
  CreateShortCut "$DESKTOP\Hearth.lnk" "$INSTDIR\Hearth.exe" "" "$INSTDIR\Hearth.exe" 0 SW_SHOWNORMAL "" "A fireside reading room for your PDFs"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Hearth"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "Hearth"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Hearth.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall Hearth.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall Hearth.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  IfFileExists "$INSTDIR\Hearth.exe" +2
    Abort
  Call un.CloseApp
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\Hearth.lnk"
  Delete "$DESKTOP\Hearth.lnk"
  DeleteRegKey HKCU "${KEY}"
  ; Books and bookmarks stay in %APPDATA%\Hearth, so installing again brings the shelf back.
SectionEnd
